/**
 * Cloudflare Worker для парсинга и ИИ-анализа.
 * ТАЙМАУТ 30 секунд для стабильной работы Vision-моделей.
 *
 * /parse: generic HTML (meta + JSON-LD), Wildberries через официальный API,
 * Ozon через composer-API с секретом OZON_COOKIE и HTML-фолбэком.
 * /ai: Gemini vision - доп. поля characteristics и description.
 */

import {
  CAPTURE_STORAGE_KEY,
  CAPTURE_QUEUE_LIMIT,
  CAPTURE_TTL_MS,
  isValidCapture,
  normalizeCaptureQueue,
  enqueueCaptureToList,
} from './capture-queue.mjs';
import { handleInvoiceFile } from './invoice-file.mjs';
import { handleCrmCatalog } from './crm-catalog.mjs';
import { handleBackup, runScheduledBackup } from './backup.mjs';
import { verifyBitrixCaller } from './auth.mjs';

const DEFAULT_UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36';
const FETCH_TIMEOUT_MS = 15000;
const MAX_HTML_CHARS = 3 * 1024 * 1024;

var _cachedModel = null;
var _modelIndex = 0;
var MODELS_PRIORITY = ['gemini-2.0-flash', 'gemini-1.5-flash', 'gemini-3.1-flash-lite'];

async function resolveModel(env) {
  if (_cachedModel && _modelIndex < MODELS_PRIORITY.length) {
    return _cachedModel;
  }

  const res = await fetchWithTimeout(
    'https://generativelanguage.googleapis.com/v1/models?pageSize=200',
    { headers: { 'x-goog-api-key': String(env.GEMINI_API_KEY || '') } },
    8000,
  );
  if (!res.ok) throw new Error(`listModels HTTP ${res.status}`);
  const data = await res.json();
  const models = (data.models || []).filter(
    (m) => (m.supportedGenerationMethods || []).includes('generateContent') && /gemini/i.test(m.name || ''),
  );
  const pick =
    models.find((m) => m.name.includes('gemini-2.0-flash')) ||
    models.find((m) => m.name.includes('gemini-1.5-flash')) ||
    models.find((m) => m.name.includes('flash') && !m.name.includes('2.5')) ||
    models.find((m) => m.name.includes('gemini-3.1-flash-lite')) ||
    models[0];
  if (!pick) throw new Error('У аккаунта нет ни одной gemini-модели с generateContent');
  _cachedModel = pick.name.replace(/^models\//, '');
  _modelIndex = Math.max(0, MODELS_PRIORITY.indexOf(_cachedModel));
  return _cachedModel;
}

function switchToNextModel() {
  _modelIndex = (_modelIndex + 1) % MODELS_PRIORITY.length;
  _cachedModel = null;
  console.log('Switching to next model, index=' + _modelIndex);
}

// ---------- общие хелперы ----------

function json(data, status, corsHeaders) {
  return new Response(JSON.stringify(data), {
    status: status || 200,
    headers: { 'Content-Type': 'application/json; charset=utf-8', ...corsHeaders },
  });
}

const HTML_SECURITY_HEADERS = {
  'X-Frame-Options': 'DENY',
  'Content-Security-Policy': "frame-ancestors 'none'",
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'no-referrer',
};

function isBlockedTargetHost(hostname) {
  const h = String(hostname || '').trim().toLowerCase().replace(/^\[|\]$/g, '');
  if (!h) return true;
  if (h === 'localhost' || h.endsWith('.localhost') || h.endsWith('.local') || h.endsWith('.internal')) {
    return true;
  }
  if (/^\d{1,3}(?:\.\d{1,3}){3}$/.test(h)) {
    const p = h.split('.').map(Number);
    if (p.some((n) => !Number.isFinite(n) || n > 255)) return true;
    if (p[0] === 0 || p[0] === 10 || p[0] === 127) return true;
    if (p[0] === 169 && p[1] === 254) return true;
    if (p[0] === 172 && p[1] >= 16 && p[1] <= 31) return true;
    if (p[0] === 192 && p[1] === 168) return true;
    if (p[0] === 100 && p[1] >= 64 && p[1] <= 127) return true;
  }
  if (h.includes(':')) {
    if (h === '::1' || h === '::' || h.startsWith('fc') || h.startsWith('fd') || h.startsWith('fe80') || h.startsWith('::ffff:')) {
      return true;
    }
  }
  return false;
}

function validatePublicHttpUrl(rawUrl) {
  let u;
  try {
    u = new URL(String(rawUrl || '').trim());
  } catch (e) {
    return null;
  }
  if (u.protocol !== 'https:' && u.protocol !== 'http:') return null;
  if (u.username || u.password) return null;
  if (u.port && u.port !== '80' && u.port !== '443') return null;
  if (isBlockedTargetHost(u.hostname)) return null;
  return u;
}

async function readResponseTextWithCap(res, maxChars) {
  const limit = maxChars || MAX_HTML_CHARS;
  if (res && res.body && typeof res.body.getReader === 'function') {
    const reader = res.body.getReader();
    const decoder = new TextDecoder('utf-8', { fatal: false });
    let out = '';
    try {
      while (out.length < limit) {
        const { done, value } = await reader.read();
        if (done) break;
        if (value) out += decoder.decode(value, { stream: true });
      }
      out += decoder.decode();
    } finally {
      try {
        await reader.cancel();
      } catch (e) {}
    }
    return out.slice(0, limit);
  }
  return String((await res.text()) || '').slice(0, limit);
}

async function fetchSafeExternal(urlInput, opts = {}) {
  let current = typeof urlInput === 'string' ? validatePublicHttpUrl(urlInput) : urlInput;
  if (!current) throw new Error('Недопустимый URL');
  const maxRedirects = 3;
  for (let hop = 0; hop <= maxRedirects; hop++) {
    const reqHeaders = { ...(opts.headers || {}) };
    if (opts.cookieHeader && opts.cookieHostRe && current.protocol === 'https:' && opts.cookieHostRe.test(current.hostname)) {
      reqHeaders.Cookie = opts.cookieHeader;
    } else {
      delete reqHeaders.Cookie;
    }
    const res = await fetchWithTimeout(
      current.href,
      { headers: reqHeaders, redirect: 'manual' },
      opts.timeoutMs || FETCH_TIMEOUT_MS,
    );
    if (res.status >= 300 && res.status < 400) {
      const loc = res.headers && typeof res.headers.get === 'function' ? res.headers.get('location') : '';
      if (!loc) return res;
      let next;
      try {
        next = validatePublicHttpUrl(new URL(loc, current.href).href);
      } catch (e) {
        next = null;
      }
      if (!next) throw new Error('Недопустимый редирект');
      current = next;
      continue;
    }
    return res;
  }
  throw new Error('Слишком много редиректов');
}

async function fetchWithTimeout(url, options, timeoutMs) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs || FETCH_TIMEOUT_MS);
  try {
    return await fetch(url, { ...options, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

function firstText() {
  for (var i = 0; i < arguments.length; i++) {
    var value = arguments[i];
    if (typeof value === 'string' && value.trim()) return value.trim();
  }
  return null;
}

function parsePrice(value) {
  if (value === null || value === undefined || value === '') return null;
  if (typeof value === 'number' && isFinite(value)) return value;
  var text = String(value).replace(/[\s\u00a0]/g, '').replace(',', '.');
  var match = text.match(/\d+(?:\.\d+)?/);
  return match ? parseFloat(match[0]) : null;
}

function decodeEntities(value) {
  return String(value || '')
    .replace(/&#x([0-9a-f]+);/gi, (m, hex) => {
      const cp = parseInt(hex, 16);
      return cp >= 0 && cp <= 0x10ffff ? String.fromCodePoint(cp) : m;
    })
    .replace(/&#(\d+);/g, (m, num) => {
      const cp = parseInt(num, 10);
      return cp >= 0 && cp <= 0x10ffff ? String.fromCodePoint(cp) : m;
    })
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&');
}

function stripTags(html) {
  return decodeEntities(
    String(html || '')
      .replace(/<script[\s\S]*?<\/script>/gi, ' ')
      .replace(/<style[\s\S]*?<\/style>/gi, ' ')
      .replace(/<[^>]*>/g, ' '),
  )
    .replace(/\s+/g, ' ')
    .replace(/\s+([.,;:!?%)])/g, '$1')
    .replace(/([(])\s+/g, '$1')
    .trim();
}

function attrValue(tag, name) {
  var match = tag.match(new RegExp('\\b' + name + '\\s*=\\s*["\']([^"\']*)["\']', 'i'));
  return match ? match[1] : '';
}

function extractMeta(html) {
  var map = {};
  var re = /<meta\b[^>]*>/gi;
  var match;
  while ((match = re.exec(html))) {
    var tag = match[0];
    var key = (attrValue(tag, 'property') || attrValue(tag, 'name') || attrValue(tag, 'itemprop')).toLowerCase();
    var content = attrValue(tag, 'content');
    if (key && content && map[key] === undefined) map[key] = decodeEntities(content);
  }
  return map;
}

function walkLdNode(node, nodes, depth = 0) {
  if (!node || depth > 16 || nodes.length >= 256) return;
  if (Array.isArray(node)) {
    for (var i = 0; i < node.length && nodes.length < 256; i++) {
      walkLdNode(node[i], nodes, depth + 1);
    }
    return;
  }
  if (typeof node !== 'object') return;
  nodes.push(node);
  if (node['@graph']) walkLdNode(node['@graph'], nodes, depth + 1);
  if (node.mainEntity) walkLdNode(node.mainEntity, nodes, depth + 1);
  if (node.itemListElement) walkLdNode(node.itemListElement, nodes, depth + 1);
}

function parseJsonLd(html) {
  var nodes = [];
  var re = /<script[^>]+type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi;
  var match;
  while ((match = re.exec(html))) {
    try {
      var data = JSON.parse(match[1].trim());
      walkLdNode(data, nodes);
    } catch (e) {
      // невалидный JSON-LD - пропускаем
    }
  }
  return nodes;
}

function findProductLd(nodes) {
  return nodes.find((node) => {
    var types = [].concat(node['@type'] || []);
    return types.some((t) => /product/i.test(String(t)));
  });
}

/** @type {Array<[RegExp, string]>} */
const MARKETPLACES = [
  [/(^|\.)ozon\.ru$/i, 'Ozon'],
  [/(^|\.)ozone\.ru$/i, 'Ozon'],
  [/(^|\.)wildberries\.ru$/i, 'Wildberries'],
  [/(^|\.)wb\.ru$/i, 'Wildberries'],
  [/(^|\.)market\.yandex\.ru$/i, 'Яндекс Маркет'],
  [/(^|\.)megamarket\.ru$/i, 'Мегамаркет'],
  [/(^|\.)aliexpress\./i, 'AliExpress'],
  [/(^|\.)dns-shop\.ru$/i, 'DNS'],
  [/(^|\.)citilink\.ru$/i, 'Ситилинк'],
  [/(^|\.)mvideo\.ru$/i, 'М.Видео'],
  [/(^|\.)leroymerlin\.ru$/i, 'Леруа Мерлен'],
  [/(^|\.)petrovich\.ru$/i, 'Петрович'],
  [/(^|\.)vseinstrumenti\.ru$/i, 'ВсеИнструменты'],
];

function marketplaceName(hostname) {
  for (var i = 0; i < MARKETPLACES.length; i++) {
    if (MARKETPLACES[i][0].test(hostname)) return MARKETPLACES[i][1];
  }
  return hostname.replace(/^www\./, '');
}

function emptyProduct(marketplace) {
  return {
    marketplace: marketplace,
    article: null,
    name: null,
    price: null,
    priceDiscounted: null,
    supplier: null,
    description: null,
    characteristics: null,
  };
}

function extractEmbeddedCharacteristics(html) {
  var idx = html.indexOf('"characteristics":[');
  if (idx === -1) return null;
  var start = html.indexOf('[', idx);
  var depth = 0;
  var end = -1;
  var limit = Math.min(html.length, start + 300000);
  for (var i = start; i < limit; i++) {
    if (html[i] === '[') depth++;
    else if (html[i] === ']') {
      depth--;
      if (depth === 0) {
        end = i + 1;
        break;
      }
    }
  }
  if (end === -1) return null;
  try {
    var arr = JSON.parse(html.slice(start, end));
    if (!Array.isArray(arr)) return null;
    var out = {};
    arr.forEach(function (item) {
      if (!item || typeof item !== 'object') return;
      var name = null;
      if (typeof item.name === 'string') name = item.name;
      else if (item.title && Array.isArray(item.title.textRs)) {
        name = item.title.textRs
          .map((t) => t && t.content)
          .filter(Boolean)
          .join(' ');
      } else if (typeof item.title === 'string') name = item.title;
      var value = '';
      if (Array.isArray(item.values)) {
        value = item.values
          .map((v) => v && (v.text || v.value))
          .filter(Boolean)
          .join(', ');
      } else if (typeof item.value === 'string') value = item.value;
      if (name && value && Object.keys(out).length < 20) out[name] = value;
    });
    return Object.keys(out).length ? out : null;
  } catch (e) {
    return null;
  }
}

function fillFromHtml(result, html, marketplace) {  var meta = extractMeta(html);
  var ld = findProductLd(parseJsonLd(html));
  var offers = null;
  if (ld && ld.offers) offers = Array.isArray(ld.offers) ? ld.offers[0] : ld.offers;

  if (!result.name) {
    var titleTag = (html.match(/<title[^>]*>([\s\S]*?)<\/title>/i) || [])[1];
    result.name = firstText(
      ld && typeof ld.name === 'string' ? ld.name : null,
      meta['og:title'],
      titleTag ? stripTags(titleTag) : null,
    );
  }
  if (result.price == null) {
    result.price =
      parsePrice(offers && offers.price) ??
      parsePrice(meta['og:price:amount']) ??
      parsePrice(meta['product:price:amount']) ??
      parsePrice(meta['price']);
  }
  if (!result.supplier) {
    var brand = ld && ld.brand;
    result.supplier = firstText(
      typeof brand === 'string' ? brand : brand && brand.name,
      meta['og:brand'],
      meta['product:brand'],
    );
  }
  if (!result.description) {
    var desc =
      (ld && typeof ld.description === 'string' ? ld.description : '') ||
      meta['og:description'] ||
      meta['description'] ||
      '';
    result.description = desc ? stripTags(desc).slice(0, 600) : null;
  }
  if (!result.article) {
    result.article = firstText(
      ld && ld.sku != null ? String(ld.sku) : null,
      meta['product:retailer_item_id'],
      meta['og:sku'],
    );
  }
  if (!result.supplier) result.supplier = marketplace;
  if (!result.characteristics) result.characteristics = extractEmbeddedCharacteristics(html);
  var sellerMatch = html.match(/"sellerName"\s*:\s*"([^"]{1,120})"/);
  if (sellerMatch && result.supplier === marketplace) result.supplier = decodeEntities(sellerMatch[1]);
}

// ---------- Wildberries (официальный публичный API) ----------

async function fetchWildberries(url) {
  var article = '';
  var match = url.pathname.match(/\/catalog\/(\d+)/) || url.search.match(/[?&]nm=(\d+)/);
  if (match) article = match[1];
  if (!article) {
    var any = url.href.match(/(\d{6,})/);
    if (any) article = any[1];
  }
  if (!article) throw new Error('Wildberries: не удалось найти артикул в ссылке');

  var api =
    'https://card.wb.ru/cards/v2/detail?appType=1&curr=rub&dest=-1257786&spp=30&nm=' + encodeURIComponent(article);
  var res = await fetchWithTimeout(api, {
    headers: { 'User-Agent': DEFAULT_UA, Accept: 'application/json' },
  });
  if (!res.ok) throw new Error('Wildberries API HTTP ' + res.status + ' (API недоступно с этого IP)');
  var data = await res.json();
  var list = (data && data.products) || (data && data.data && data.data.products) || [];
  var product = list[0];
  if (!product) throw new Error('Wildberries: товар ' + article + ' не найден');

  var size = (product.sizes || []).find((s) => s && s.price) || {};
  var price = size.price || {};
  // Цены в WB API - в копейках.
  var basic = price.basic != null ? price.basic / 100 : null;
  var sale = price.product != null ? price.product / 100 : null;

  var result = emptyProduct('Wildberries');
  result.article = String(product.id || article);
  result.name = product.name || null;
  result.price = basic != null ? basic : sale;
  result.priceDiscounted = sale != null && basic != null && sale < basic ? sale : null;
  result.supplier = product.brand || null;
  return result;
}

// ---------- Ozon (composer-API с куками + HTML-фолбэк) ----------

function ozonProductId(url) {
  var match = url.pathname.match(/\/product\/(?:[^/]*-)?(\d{5,})\/?/);
  return match ? match[1] : null;
}

function fillFromOzonComposer(result, data) {
  var states = (data && data.widgetStates) || {};
  var characteristics = {};
  Object.keys(states).forEach(function (key) {
    var widget;
    try {
      widget = JSON.parse(states[key]);
    } catch (e) {
      return;
    }
    if (!widget || typeof widget !== 'object') return;
    var kind = key.split('-')[0];

    if (kind === 'webPrice') {
      if (result.price == null) result.price = parsePrice(widget.price);
      if (result.priceDiscounted == null && widget.cardPrice) {
        result.priceDiscounted = parsePrice(widget.cardPrice);
      }
    }
    if ((kind === 'webCurrentSeller' || kind === 'webSeller') && !result.supplier) {
      result.supplier = firstText(widget.sellerName, widget.seller && widget.seller.name);
    }
    if (!result.name && (kind === 'webProductHeading' || kind === 'webProductTitle')) {
      result.name = firstText(widget.title, widget.name);
    }
    if (kind === 'webDescription' && typeof widget.text === 'string') {
      result.description = stripTags(widget.text).slice(0, 600) || null;
    }
    if (
      (kind === 'webShortCharacteristics' || kind === 'webCharacteristics') &&
      Array.isArray(widget.characteristics)
    ) {
      widget.characteristics.forEach(function (item) {
        if (!item || typeof item !== 'object') return;
        var name = firstText(item.name, item.title);
        var value = '';
        if (Array.isArray(item.values)) {
          value = item.values
            .map((v) => v && (v.text || v.value))
            .filter(Boolean)
            .join(', ');
        } else if (typeof item.value === 'string') {
          value = item.value;
        }
        if (name && value) characteristics[name] = value;
      });
    }
  });
  if (Object.keys(characteristics).length) result.characteristics = characteristics;
}

async function fetchOzon(url, env) {
  var result = emptyProduct('Ozon');
  result.article = ozonProductId(url);
  var cookie = String((env && env.OZON_COOKIE) || '').trim();
  var headers = {
    'User-Agent': DEFAULT_UA,
    'Accept-Language': 'ru-RU,ru;q=0.9',
  };

  if (result.article) {
    try {
      var apiUrl =
        'https://api.ozon.ru/composer-api.bx/page/json/v2?url=' +
        encodeURIComponent('/product/' + result.article + '/');
      var apiRes = await fetchSafeExternal(apiUrl, {
        headers: { ...headers, Accept: 'application/json', 'x-o3-language': 'ru' },
        cookieHeader: cookie,
        cookieHostRe: /(^|\.)ozon\.ru$/i,
      });
      if (apiRes.ok) {
        fillFromOzonComposer(result, await apiRes.json());
      } else {
        console.log('Ozon composer HTTP ' + apiRes.status);
      }
    } catch (e) {
      console.log('Ozon composer failed: ' + e.message);
    }
  }

  if (!result.price || !result.name) {
    var html = '';
    try {
      var pageRes = await fetchSafeExternal(url, {
        headers: { ...headers, Accept: 'text/html,application/xhtml+xml' },
        cookieHeader: cookie,
        cookieHostRe: /(^|\.)ozon\.ru$/i,
      });
      if (pageRes.ok) html = await readResponseTextWithCap(pageRes, MAX_HTML_CHARS);
      else console.log('Ozon page HTTP ' + pageRes.status);
    } catch (e) {
      console.log('Ozon page fetch failed: ' + e.message);
    }
    if (html) fillFromHtml(result, html, 'Ozon');
  }

  if (!result.price && !result.name) {
    throw new Error(
      cookie
        ? 'Ozon не вернул данные. Куки OZON_COOKIE могли протухнуть - обновите их или используйте скриншот'
        : 'Ozon блокирует запросы без браузерной сессии. Добавьте секрет OZON_COOKIE (куки ozon.ru из браузера) или загрузите скриншот',
    );
  }
  return result;
}

// ---------- generic HTML ----------

async function fetchGeneric(url) {
  var marketplace = marketplaceName(url.hostname);
  var res = await fetchSafeExternal(url, {
    headers: {
      'User-Agent': DEFAULT_UA,
      Accept: 'text/html,application/xhtml+xml',
      'Accept-Language': 'ru-RU,ru;q=0.9',
    },
  });
  if (!res.ok) throw new Error('HTTP ' + res.status + ': страница недоступна');
  var html = await readResponseTextWithCap(res, MAX_HTML_CHARS);
  var result = emptyProduct(marketplace);
  fillFromHtml(result, html, marketplace);
  return result;
}

export default {
  async fetch(request, env, ctx) {
    const corsHeaders = {
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type, X-Catalog-Token, X-Bitrix-Domain, X-Bitrix-Auth',
      'Access-Control-Max-Age': '86400',
    };
    if (request.method === 'OPTIONS') return new Response(null, { headers: corsHeaders });
    const url = new URL(request.url);
    try {
      if ((url.pathname === '/ping' || url.pathname === '/health') && request.method === 'GET') {
        return new Response('pong', { headers: corsHeaders });
      }
      if (url.pathname === '/collector' && request.method === 'GET') {
        return new Response(collectorPage(url.origin), {
          headers: { 'Content-Type': 'text/html; charset=utf-8', ...HTML_SECURITY_HEADERS },
        });
      }
      if (url.pathname === '/extension' && request.method === 'GET') {
        return new Response(extensionPage(url.origin), {
          headers: { 'Content-Type': 'text/html; charset=utf-8', ...HTML_SECURITY_HEADERS, ...corsHeaders },
        });
      }
      if (url.pathname === '/extension.zip' && request.method === 'GET') {
        return await handleExtensionZip(env, corsHeaders);
      }
      if (url.pathname === '/extension.crx' && request.method === 'GET') {
        return await handleExtensionCrx(env, corsHeaders);
      }
      if (url.pathname === '/extension/update.xml' && request.method === 'GET') {
        return await handleExtensionUpdateXml(env, corsHeaders, request.url);
      }
      if (url.pathname === '/extension/install.ps1' && request.method === 'GET') {
        return await handleExtensionInstallScript(env, corsHeaders);
      }
      if (url.pathname === '/extension/bundle' && request.method === 'GET') {
        return await handleExtensionBundle(env, corsHeaders);
      }
      if (url.pathname === '/bookmarklet' && request.method === 'GET') {
        return json({ ok: true, bookmarklet: buildBookmarklet(url.origin) }, 200, corsHeaders);
      }
      if (url.pathname === '/bridge' && request.method === 'GET') {
        return new Response(bridgePage(), {
          headers: { 'Content-Type': 'text/html; charset=utf-8', ...HTML_SECURITY_HEADERS },
        });
      }
      if (url.pathname === '/parse' && request.method === 'POST') return await handleParse(request, env, corsHeaders);
      if (url.pathname === '/ai' && request.method === 'POST') return await handleAiAnalysis(request, env, corsHeaders);
      if (url.pathname === '/invoice-file' && request.method === 'POST') return await handleInvoiceFile(request, env, corsHeaders);
      if (url.pathname === '/crm/catalog' && request.method === 'POST') return await handleCrmCatalog(request, env, corsHeaders);
      if (url.pathname === '/backup' && request.method === 'POST') return await handleBackup(request, env, corsHeaders);
      if (url.pathname === '/models' && request.method === 'GET') return await handleModels(request, env, corsHeaders);
      if (url.pathname === '/relay/push' && request.method === 'POST') return await handleRelayPush(request, env, corsHeaders);
      if (url.pathname === '/relay/pull' && request.method === 'POST') return await handleRelayPull(request, env, corsHeaders);
      if (url.pathname === '/relay/ack' && request.method === 'POST') return await handleRelayAck(request, env, corsHeaders);
      if (url.pathname === '/relay/clear' && request.method === 'POST') return await handleRelayClear(request, env, corsHeaders);
      if (url.pathname === '/relay/session' && request.method === 'POST') return await handleRelaySession(request, env, corsHeaders);
      if (url.pathname === '/relay/extension' && request.method === 'POST') return await handleRelayExtension(request, env, corsHeaders);
      if (url.pathname === '/relay/sessions' && request.method === 'POST') return await handleRelaySessions(request, env, corsHeaders);
      return new Response('Not Found. Используйте /ping, /parse, /ai или /models', {
        status: 404,
        headers: corsHeaders,
      });
    } catch (error) {
      console.error('WORKER uncaught:', error.message);
      return new Response(JSON.stringify({ error: 'Internal server error' }), {
        status: 500,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }
  },

  async scheduled(event, env, ctx) {
    return await runScheduledBackup(env);
  },
};


const FORBIDDEN_BUNDLE_EXT_RE = /\.(?:ps1|bat|cmd|exe|vbs|vbe|js[ef]|ws[fh]|msi|msp|msc|scr|com|dll|sys|sh)$/i;

function isSafeBundlePath(path) {
  if (typeof path !== 'string' || !path) return false;
  if (path.includes('\\') || path.includes('\0')) return false;
  if (path.startsWith('/')) return false;
  const parts = path.split('/');
  if (parts.some((p) => p === '' || p === '.' || p === '..')) return false;
  if (!/^[A-Za-z0-9._\/-]+$/.test(path)) return false;
  // Disallow shell/binary installers inside the unpacked Chrome extension bundle
  if (FORBIDDEN_BUNDLE_EXT_RE.test(path)) return false;
  return true;
}

async function handleExtensionBundle(env, corsHeaders) {
  try {
    if (!env || !env.CAPTURES || typeof env.CAPTURES.get !== 'function') {
      return json({ error: 'Extension bundle not found' }, 404, corsHeaders);
    }
    const bundle = await env.CAPTURES.get('extension:bundle', 'json');
    if (!bundle || typeof bundle !== 'object') {
      return json({ error: 'Extension bundle not found' }, 404, corsHeaders);
    }
    const version = typeof bundle.version === 'string' ? bundle.version : '';
    const rawFiles = Array.isArray(bundle.files) ? bundle.files : [];
    const files = [];
    for (const f of rawFiles) {
      if (!f || typeof f !== 'object') continue;
      if (!isSafeBundlePath(f.path)) continue;
      if (typeof f.content !== 'string') continue;
      files.push({ path: f.path, content: f.content });
    }
    return json({ ok: true, version, files }, 200, corsHeaders);
  } catch (err) {
    console.error('Extension bundle error');
    return json({ error: 'Extension bundle error' }, 500, corsHeaders);
  }
}

const EXTENSION_ID = 'jcbpccjmecidomgfklfebhfdobekagpk';
const EXTENSION_CRX_URL = 'https://zakupki-proxy.artemgvardin1.workers.dev/extension.crx';

function escapeXmlAttr(value) {
  return String(value || '')
    .replace(/&/g, '&amp;')
    .replace(/'/g, '&apos;')
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function resolveExtensionCrxUrl(requestUrl) {
  try {
    const parsed = new URL(String(requestUrl || ''));
    if (parsed.hostname.toLowerCase() === 'zakupki-proxy.pages.dev') {
      return `${parsed.origin}/extension.crx`;
    }
  } catch (_e) {
    // fallback to default workers.dev url
  }
  return EXTENSION_CRX_URL;
}

async function handleExtensionCrx(env, corsHeaders) {
  try {
    if (!env || !env.CAPTURES || typeof env.CAPTURES.get !== 'function') {
      return new Response('Not found', { status: 404, headers: corsHeaders });
    }
    const crx = await env.CAPTURES.get('extension:crx', 'arrayBuffer');
    if (!crx) return new Response('Not found', { status: 404, headers: corsHeaders });
    return new Response(crx, {
      status: 200,
      headers: {
        ...corsHeaders,
        'Content-Type': 'application/x-chrome-extension',
        'Content-Disposition': 'attachment; filename="zakupki-capture.crx"',
        'Cache-Control': 'no-store',
      },
    });
  } catch (err) {
    console.error('Extension crx error');
    return json({ error: 'Extension crx error' }, 500, corsHeaders);
  }
}

async function handleExtensionUpdateXml(env, corsHeaders, requestUrl) {
  try {
    if (!env || !env.CAPTURES || typeof env.CAPTURES.get !== 'function') {
      return new Response('Not found', { status: 404, headers: corsHeaders });
    }
    const crx = await env.CAPTURES.get('extension:crx', 'arrayBuffer');
    if (!crx) return new Response('Not found', { status: 404, headers: corsHeaders });
    const versionRaw = await env.CAPTURES.get('extension:version');
    const rawTrimmed = typeof versionRaw === 'string' ? versionRaw.trim() : '';
    const version = /^\d+(?:\.\d+){1,3}$/.test(rawTrimmed) ? rawTrimmed : '0.1.0';
    const crxUrl = resolveExtensionCrxUrl(requestUrl);
    const xml = "<?xml version='1.0' encoding='UTF-8'?>\n"
      + "<gupdate xmlns='http://www.google.com/update2/response' protocol='2.0'>\n"
      + `  <app appid='${escapeXmlAttr(EXTENSION_ID)}'>\n`
      + `    <updatecheck codebase='${escapeXmlAttr(crxUrl)}' version='${escapeXmlAttr(version)}' />\n`
      + "  </app>\n"
      + "</gupdate>\n";
    return new Response(xml, {
      status: 200,
      headers: {
        ...corsHeaders,
        'Content-Type': 'application/xml; charset=utf-8',
        'Cache-Control': 'no-store',
      },
    });
  } catch (err) {
    console.error('Extension update xml error');
    return json({ error: 'Extension update xml error' }, 500, corsHeaders);
  }
}

async function handleExtensionInstallScript(env, corsHeaders) {
  try {
    if (!env || !env.CAPTURES || typeof env.CAPTURES.get !== 'function') {
      return new Response('Not found', { status: 404, headers: corsHeaders });
    }
    const script = await env.CAPTURES.get('extension:install-script');
    if (typeof script !== 'string' || !script) {
      return new Response('Not found', { status: 404, headers: corsHeaders });
    }
    return new Response(script, {
      status: 200,
      headers: {
        ...corsHeaders,
        'Content-Type': 'text/plain; charset=utf-8',
        'Content-Disposition': 'attachment; filename="install-capture.ps1"',
        'Cache-Control': 'no-store',
      },
    });
  } catch (err) {
    console.error('Extension install script error');
    return json({ error: 'Extension install script error' }, 500, corsHeaders);
  }
}

async function handleExtensionZip(env, corsHeaders) {
  try {
    if (!env || !env.CAPTURES || typeof env.CAPTURES.get !== 'function') {
      return new Response('Not found', { status: 404, headers: corsHeaders });
    }
    const zip = await env.CAPTURES.get('extension:zip', 'arrayBuffer');
    if (!zip) return new Response('Not found', { status: 404, headers: corsHeaders });
    return new Response(zip, {
      status: 200,
      headers: {
        ...corsHeaders,
        'Content-Type': 'application/zip',
        'Content-Disposition': 'attachment; filename="zakupki-capture-extension.zip"',
        'Cache-Control': 'no-store',
      },
    });
  } catch (err) {
    console.error('Extension zip error');
    return json({ error: 'Extension zip error' }, 500, corsHeaders);
  }
}

function extensionPage(origin) {
  return `<!doctype html>
<html lang="ru">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Установить расширение</title>
<style>
  body{font:15px/1.5 system-ui,Segoe UI,Arial,sans-serif;margin:0;padding:24px;color:#1d2433;background:#f6f7fb}
  h1{font-size:20px;margin:0 0 12px}
  .card{max-width:720px;background:#fff;border:1px solid #e3e6ef;border-radius:12px;padding:20px}
  .muted{color:#6b7280;font-size:13px}
  .code{display:inline-block;padding:6px 10px;border-radius:8px;background:#eef2ff;font:600 16px/1.2 Consolas,monospace;letter-spacing:1px}
  .btn{display:inline-block;padding:10px 18px;background:#2f6fed;color:#fff;border-radius:8px;text-decoration:none;font-weight:600;border:0;cursor:pointer;font:inherit}
  .btn:hover{filter:brightness(0.96)}
  .btn-secondary{background:#eef2ff;color:#2f4ea2;font-weight:600}
  .actions{display:flex;flex-wrap:wrap;gap:10px;margin:12px 0}
  ol{margin:12px 0 0 20px;padding:0}
  li{margin:8px 0}
  .status{margin-top:16px;font-weight:600}
  .status.ok{color:#1f7a3f}
  .status.warn{color:#8a5a00}
  .note{margin-top:16px;padding:12px 14px;background:#f8fafc;border:1px solid #e6e9f2;border-radius:8px}
  code{background:#f3f4f6;padding:1px 5px;border-radius:4px}
  .copy-row{display:flex;flex-wrap:wrap;align-items:center;gap:8px;margin:8px 0}
  .copy-btn{padding:6px 10px;border-radius:8px;border:1px solid #d7dbea;background:#fff;cursor:pointer;font:inherit}
  .copy-btn:hover{background:#f6f7fb}
  .small{font-size:13px}
</style>
</head>
<body>
<div class="card">
  <h1>Установить расширение</h1>
  <div id="code-wrap" hidden>
    <p>Код синхронизации: <span id="code-value" class="code"></span></p>
    <p class="muted">Код сохранится автоматически, когда расширение будет установлено и вы откроете эту страницу.</p>
  </div>
  <p id="no-code" class="muted" hidden>Откройте ссылку из приложения Закупки, чтобы получить код синхронизации.</p>

  <div class="actions">
    <a class="btn" href="/extension.zip">Скачать расширение</a>
    <button id="extension-download-folder" class="btn btn-secondary" type="button">Выбрать папку и скачать файлы</button>
  </div>
  <div id="folder-status" class="status muted small"></div>

  <p class="small"><a href="https://support.google.com/chrome_webstore/answer/2664769?hl=ru" target="_blank" rel="noopener">Официальная инструкция Chrome</a></p>

  <ol>
    <li>Скачайте ZIP и распакуйте папку. Или нажмите «Выбрать папку и скачать файлы» (без архива).</li>
    <li>Откройте страницу расширений и включите <strong>Режим разработчика</strong>.
      <div class="copy-row"><code>chrome://extensions</code><button id="copy-chrome-extensions" class="copy-btn" type="button" data-copy="chrome://extensions">Копировать</button></div>
    </li>
    <li>Нажмите <strong>Загрузить распакованное</strong> и выберите папку с файлами расширения.</li>
    <li>Вернитесь на эту страницу. Если код показан выше, расширение сохранит его автоматически.</li>
  </ol>
  <div class="note">
    <strong>Хоткей:</strong> <code>Ctrl+Shift+L</code> работает по умолчанию. Если нужен другой, откройте popup расширения и нажмите «Настроить хоткей».
    <div class="copy-row"><code>chrome://extensions/shortcuts</code><button id="copy-chrome-shortcuts" class="copy-btn" type="button" data-copy="chrome://extensions/shortcuts">Копировать</button></div>
    <p class="muted small">Chrome не разрешает открывать эти адреса со страницы — скопируй и вставь в адресную строку.</p>
    <div id="copy-status" class="status muted small"></div>
  </div>
    <div class="note">
    <strong>Корпоративная установка (для администратора):</strong>
    <p class="small" style="margin:8px 0 0">Скачай скрипт <a href="/extension/install.ps1">install-capture.ps1</a> (или возьми его из папки <code>extension/scripts</code>) и запусти в PowerShell:</p>
    <div class="copy-row"><code>powershell -ExecutionPolicy Bypass -File .\\install-capture.ps1 -Code &lt;код&gt;</code></div>
    <p class="muted small" style="margin:8px 0 0">Скрипт добавит политику установки расширения для Chrome/Edge через реестр (для текущего пользователя; с флагом <code>-Machine</code> для всех пользователей). После этого перезапусти Chrome/Edge. Код и хоткей политика не задаёт: код сохраняется этой страницей, хоткей настраивается в popup расширения.</p>
    <p class="small" style="margin:8px 0 0"><a href="https://chromeenterprise.google/policies/#ExtensionInstallForcelist" target="_blank" rel="noopener">Справка Chrome Enterprise: политика ExtensionInstallForcelist</a></p>
  </div>
  <div id="ext-status" class="status warn">Расширение не обнаружено</div>
</div>
<script>
(function(){
var RELAY_CODE_RE = /^[A-Z2-9]{8}$/;
function readCode(){
  try {
    var q = new URLSearchParams(location.search || '').get('code') || '';
    if (!q) {
      var h = String(location.hash || '');
      if (h.charAt(0) === '#') h = h.slice(1);
      q = new URLSearchParams(h).get('code') || '';
    }
    var v = String(q).trim().toUpperCase();
    return RELAY_CODE_RE.test(v) ? v : '';
  } catch (e) { return ''; }
}
var code = readCode();
var codeWrap = document.getElementById('code-wrap');
var codeEl = document.getElementById('code-value');
var noCodeEl = document.getElementById('no-code');
var statusEl = document.getElementById('ext-status');
var copyStatusEl = document.getElementById('copy-status');
var folderStatusEl = document.getElementById('folder-status');
var folderBtn = document.getElementById('extension-download-folder');
if (code) {
  if (codeEl) codeEl.textContent = code;
  if (codeWrap) codeWrap.hidden = false;
  if (noCodeEl) noCodeEl.hidden = true;
} else {
  if (codeWrap) codeWrap.hidden = true;
  if (noCodeEl) noCodeEl.hidden = false;
}
function markInstalled(){
  if (statusEl) { statusEl.textContent = 'Расширение установлено'; statusEl.className = 'status ok'; }
}
function markMissing(){
  if (statusEl && statusEl.textContent !== 'Расширение установлено') { statusEl.textContent = 'Расширение не обнаружено'; statusEl.className = 'status warn'; }
}
function check(){
  if (document.documentElement && document.documentElement.dataset && document.documentElement.dataset.zakupkiExtension === 'installed') { markInstalled(); return true; }
  markMissing();
  return false;
}
window.addEventListener('zakupki-extension-ready', function(){ markInstalled(); });
try {
  var obs = new MutationObserver(function(){ check(); });
  obs.observe(document.documentElement, { attributes: true, attributeFilter: ['data-zakupki-extension'] });
} catch (e) {}
check();
setTimeout(check, 0);
setTimeout(check, 500);
setTimeout(check, 1500);
function showCopyStatus(msg, ok){ if (copyStatusEl) { copyStatusEl.textContent = msg; copyStatusEl.className = 'status ' + (ok ? 'ok' : 'warn'); } }
function copyText(text){
  var value = String(text || '');
  if (!value) return Promise.resolve(false);
  if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
    return navigator.clipboard.writeText(value).then(function(){ return true; }).catch(function(){ return fallbackCopy(value); });
  }
  return Promise.resolve(fallbackCopy(value));
}
function fallbackCopy(value){
  try {
    var ta = document.createElement('textarea');
    ta.value = value;
    ta.setAttribute('readonly', '');
    ta.style.position = 'fixed';
    ta.style.left = '-9999px';
    document.body.appendChild(ta);
    ta.select();
    ta.setSelectionRange(0, value.length);
    var ok = false;
    try { ok = document.execCommand('copy'); } catch (e) { ok = false; }
    document.body.removeChild(ta);
    return !!ok;
  } catch (e) { return false; }
}
function bindCopy(btnId, value){
  var btn = document.getElementById(btnId);
  if (!btn) return;
  btn.addEventListener('click', function(){
    copyText(value).then(function(ok){ showCopyStatus(ok ? ('Скопировано: ' + value) : 'Не удалось скопировать. Скопируйте вручную.', !!ok); });
  });
}
bindCopy('copy-chrome-extensions', 'chrome://extensions');
bindCopy('copy-chrome-shortcuts', 'chrome://extensions/shortcuts');
function showFolderStatus(msg, ok){ if (folderStatusEl) { folderStatusEl.textContent = msg; folderStatusEl.className = 'status ' + (ok ? 'ok' : 'warn'); } }
function isSafeBundlePath(path){
  if (typeof path !== 'string' || !path) return false;
  if (path.indexOf('\\\\') !== -1) return false;
  if (path.charAt(0) === '/') return false;
  var parts = path.split('/');
  for (var i = 0; i < parts.length; i++) { if (!parts[i] || parts[i] === '.' || parts[i] === '..') return false; }
  return /^[A-Za-z0-9._\\\\/-]+$/.test(path);
}
async function writeBundleToFolder(){
  if (!window.showDirectoryPicker) {
    showFolderStatus('Этот браузер не поддерживает выбор папки. Используйте ZIP-ссылку выше.', false);
    return;
  }
  var dir;
  try { dir = await window.showDirectoryPicker({ mode: 'readwrite' }); } catch (e) { showFolderStatus('Папка не выбрана. Используйте ZIP-ссылку выше.', false); return; }
  try {
    showFolderStatus('Скачиваю список файлов...', false);
    var res = await fetch('/extension/bundle', { method: 'GET' });
    if (!res.ok) throw new Error('bundle http ' + res.status);
    var data = await res.json();
    if (!data || data.ok !== true || !Array.isArray(data.files)) throw new Error('bad bundle');
    var files = data.files.filter(function(f){ return f && isSafeBundlePath(f.path) && typeof f.content === 'string'; });
    if (!files.length) throw new Error('empty bundle');
    var written = 0;
    for (var i = 0; i < files.length; i++) {
      var file = files[i];
      var parts = file.path.split('/');
      var current = dir;
      for (var j = 0; j < parts.length - 1; j++) { current = await current.getDirectoryHandle(parts[j], { create: true }); }
      var fh = await current.getFileHandle(parts[parts.length - 1], { create: true });
      var w = await fh.createWritable();
      try { await w.write(file.content); await w.close(); } catch (e) { try { await w.abort(); } catch (e2) {} throw e; }
      written++;
      showFolderStatus('Записано файлов: ' + written + ' из ' + files.length + '...', false);
    }
    showFolderStatus('Готово: ' + written + ' файлов. Теперь нажми \"Загрузить распакованное\" и выбери эту папку.', true);
  } catch (e) {
    showFolderStatus('Не удалось скачать файлы в папку. Используйте ZIP-ссылку выше.', false);
  }
}
if (folderBtn) { folderBtn.addEventListener('click', function(){ writeBundleToFolder(); }); }
})();
</script>
</body>
</html>`;
}

async function handleModels(request, env, corsHeaders) {
  const caller = await verifyBitrixCaller(request, env, { allowCatalogToken: true });
  if (!caller.ok) return json({ error: caller.error }, caller.status, corsHeaders);
  if (!env.GEMINI_API_KEY) {
    return new Response(JSON.stringify({ error: 'GEMINI_API_KEY не настроен' }), {
      status: 500,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  }
  const res = await fetchWithTimeout(
    'https://generativelanguage.googleapis.com/v1/models?pageSize=200',
    { headers: { 'x-goog-api-key': String(env.GEMINI_API_KEY) } },
    8000,
  );
  if (!res.ok) {
    return new Response(JSON.stringify({ error: `Gemini HTTP ${res.status}` }), {
      status: 502,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  }
  const data = await res.json();
  const list = (data.models || []).map((m) => ({ name: m.name, methods: m.supportedGenerationMethods }));
  return new Response(JSON.stringify({ resolved: _cachedModel, available: list }, null, 2), {
    headers: { 'Content-Type': 'application/json', ...corsHeaders },
  });
}

const RELAY_CODE_RE = /^[A-Z2-9]{8}$/;

function normalizeRelayCode(value) {
  return String(value || '').trim().toUpperCase();
}

function relayKey(code) {
  return 'relay:' + code;
}

async function readRelayBody(request) {
  try {
    return await request.json();
  } catch (e) {
    return null;
  }
}

function relayStorageError(corsHeaders, err) {
  console.error('Relay storage error');
  return json({ error: 'Relay storage error' }, 500, corsHeaders);
}

async function handleRelayPush(request, env, corsHeaders) {
  const body = await readRelayBody(request);
  if (!body || typeof body !== 'object') return json({ error: 'Invalid JSON' }, 400, corsHeaders);
  const code = normalizeRelayCode(body.code);
  if (!RELAY_CODE_RE.test(code)) return json({ error: 'Invalid code' }, 400, corsHeaders);
  if (!env.CAPTURES) return json({ error: 'Relay storage not configured' }, 500, corsHeaders);
  if (!isValidCapture(body.capture)) return json({ error: 'Invalid capture' }, 400, corsHeaders);
  try {
    const key = relayKey(code);
    const queue = await env.CAPTURES.get(key, 'json');
    const next = enqueueCaptureToList(queue || [], body.capture, Date.now());
    await env.CAPTURES.put(key, JSON.stringify(next), { expirationTtl: 86400 });
    return json({ ok: true, queued: next.length }, 200, corsHeaders);
  } catch (err) {
    return relayStorageError(corsHeaders, err);
  }
}

async function handleRelayPull(request, env, corsHeaders) {
  const body = await readRelayBody(request);
  if (!body || typeof body !== 'object') return json({ error: 'Invalid JSON' }, 400, corsHeaders);
  const code = normalizeRelayCode(body.code);
  if (!RELAY_CODE_RE.test(code)) return json({ error: 'Invalid code' }, 400, corsHeaders);
  if (!env.CAPTURES) return json({ error: 'Relay storage not configured' }, 500, corsHeaders);
  try {
    const queue = await env.CAPTURES.get(relayKey(code), 'json');
    return json({ ok: true, captures: queue || [] }, 200, corsHeaders);
  } catch (err) {
    return relayStorageError(corsHeaders, err);
  }
}

async function handleRelayAck(request, env, corsHeaders) {
  const body = await readRelayBody(request);
  if (!body || typeof body !== 'object') return json({ error: 'Invalid JSON' }, 400, corsHeaders);
  const code = normalizeRelayCode(body.code);
  if (!RELAY_CODE_RE.test(code)) return json({ error: 'Invalid code' }, 400, corsHeaders);
  if (!env.CAPTURES) return json({ error: 'Relay storage not configured' }, 500, corsHeaders);
  const ids = body.ids;
  if (!Array.isArray(ids) || ids.some((id) => typeof id !== 'string')) {
    return json({ error: 'Invalid ids' }, 400, corsHeaders);
  }
  try {
    const key = relayKey(code);
    const queue = await env.CAPTURES.get(key, 'json');
    const list = Array.isArray(queue) ? queue : [];
    const idSet = new Set(ids);
    const remaining = list.filter((item) => !(item && typeof item.id === 'string' && idSet.has(item.id)));
    if (remaining.length === 0) {
      await env.CAPTURES.delete(key);
    } else {
      await env.CAPTURES.put(key, JSON.stringify(remaining), { expirationTtl: 86400 });
    }
    return json({ ok: true, queued: remaining.length }, 200, corsHeaders);
  } catch (err) {
    return relayStorageError(corsHeaders, err);
  }
}

async function handleRelayClear(request, env, corsHeaders) {
  const body = await readRelayBody(request);
  if (!body || typeof body !== 'object') return json({ error: 'Invalid JSON' }, 400, corsHeaders);
  const code = normalizeRelayCode(body.code);
  if (!RELAY_CODE_RE.test(code)) return json({ error: 'Invalid code' }, 400, corsHeaders);
  if (!env.CAPTURES) return json({ error: 'Relay storage not configured' }, 500, corsHeaders);
  try {
    await env.CAPTURES.delete(relayKey(code));
    return json({ ok: true }, 200, corsHeaders);
  } catch (err) {
    return relayStorageError(corsHeaders, err);
  }
}

const SESSION_TTL_SECONDS = 2592000; // 30 days
const SESSION_ACTIVE_MS = 7 * 24 * 60 * 60 * 1000;

function maskRelayCode(code) {
  const s = String(code || '');
  if (s.length < 4) return '••••';
  return '••••••' + s.slice(-2);
}

function shortInstallId(value) {
  const s = String(value || '').trim();
  if (!s) return '';
  return s.length > 8 ? s.slice(0, 8) : s;
}

function readNonEmptyString(value, maxLen) {
  if (typeof value !== 'string' && typeof value !== 'number') return null;
  const s = String(value).trim();
  if (!s) return null;
  if (s.length > maxLen) return s.slice(0, maxLen);
  return s;
}

async function listKeysByPrefix(kv, prefix) {
  const entries = [];
  let cursor = undefined;
  do {
    const page = await kv.list({ prefix, cursor, limit: 1000 });
    const keys = page && Array.isArray(page.keys) ? page.keys : [];
    for (let i = 0; i < keys.length; i++) {
      const item = keys[i];
      if (item && typeof item.name === 'string') {
        entries.push({ name: item.name, metadata: item.metadata || null });
      }
    }
    cursor = page && page.list_complete === false ? page.cursor : undefined;
  } while (cursor);
  return entries;
}

async function handleRelaySession(request, env, corsHeaders) {
  const body = await readRelayBody(request);
  if (!body || typeof body !== 'object') return json({ error: 'Invalid JSON' }, 400, corsHeaders);
  const code = normalizeRelayCode(body.code);
  if (!RELAY_CODE_RE.test(code)) return json({ error: 'Invalid code' }, 400, corsHeaders);
  const userId = readNonEmptyString(body.userId, 120);
  const userName = readNonEmptyString(body.userName, 200);
  const portal = readNonEmptyString(body.portal, 200);
  if (!userId || !userName || !portal) return json({ error: 'Invalid session' }, 400, corsHeaders);
  if (!env.CAPTURES) return json({ error: 'Relay storage not configured' }, 500, corsHeaders);
  try {
    const ts = Date.now();
    const record = {
      code,
      userId,
      userName,
      portal,
      ts,
    };
    if (body.role !== undefined && body.role !== null) {
      const role = readNonEmptyString(body.role, 120);
      if (role) record.role = role;
    }
    await env.CAPTURES.put('session:' + code, JSON.stringify(record), {
      expirationTtl: SESSION_TTL_SECONDS,
      metadata: { userId, userName, portal, ts },
    });
    return json({ ok: true }, 200, corsHeaders);
  } catch (err) {
    return relayStorageError(corsHeaders, err);
  }
}

async function handleRelayExtension(request, env, corsHeaders) {
  const body = await readRelayBody(request);
  if (!body || typeof body !== 'object') return json({ error: 'Invalid JSON' }, 400, corsHeaders);
  const code = normalizeRelayCode(body.code);
  if (!RELAY_CODE_RE.test(code)) return json({ error: 'Invalid code' }, 400, corsHeaders);
  const installId = readNonEmptyString(body.installId, 64);
  const version = readNonEmptyString(body.version, 32);
  if (!installId || installId.length < 8) return json({ error: 'Invalid extension' }, 400, corsHeaders);
  if (!version) return json({ error: 'Invalid extension' }, 400, corsHeaders);
  if (!env.CAPTURES) return json({ error: 'Relay storage not configured' }, 500, corsHeaders);
  try {
    const ts = Date.now();
    const record = {
      code,
      installId,
      version,
      ts,
    };
    await env.CAPTURES.put('ext:' + code, JSON.stringify(record), {
      expirationTtl: SESSION_TTL_SECONDS,
      metadata: { installIdShort: shortInstallId(installId), version, ts },
    });
    return json({ ok: true }, 200, corsHeaders);
  } catch (err) {
    return relayStorageError(corsHeaders, err);
  }
}

async function handleRelaySessions(request, env, corsHeaders) {
  const body = await readRelayBody(request);
  if (!body || typeof body !== 'object') return json({ error: 'Invalid JSON' }, 400, corsHeaders);
  const caller = await verifyBitrixCaller(request, env, {
    requireAdmin: true,
    allowCatalogToken: true,
    body,
  });
  if (!caller.ok) return json({ error: caller.error }, caller.status, corsHeaders);
  if (!env.CAPTURES) return json({ error: 'Relay storage not configured' }, 500, corsHeaders);
  // Returns masked codes only; never returns full codes or captures.
  try {
    const sessionEntries = await listKeysByPrefix(env.CAPTURES, 'session:');
    const extEntries = await listKeysByPrefix(env.CAPTURES, 'ext:');
    const byCode = new Map();

    for (let i = 0; i < sessionEntries.length; i++) {
      const entry = sessionEntries[i];
      const key = entry.name;
      const code = key.slice('session:'.length);
      if (!RELAY_CODE_RE.test(code)) continue;
      const rec =
        entry.metadata && typeof entry.metadata === 'object'
          ? entry.metadata
          : await env.CAPTURES.get(key, 'json');
      if (!rec || typeof rec !== 'object') continue;
      const existing = byCode.get(code) || { code };
      existing.userId = rec.userId != null ? String(rec.userId) : (existing.userId || '');
      existing.userName = typeof rec.userName === 'string' ? rec.userName : (existing.userName || '');
      existing.portal = typeof rec.portal === 'string' ? rec.portal : (existing.portal || '');
      existing.appLastSeen = typeof rec.ts === 'number' ? rec.ts : (existing.appLastSeen ?? null);
      byCode.set(code, existing);
    }

    for (let i = 0; i < extEntries.length; i++) {
      const entry = extEntries[i];
      const key = entry.name;
      const code = key.slice('ext:'.length);
      if (!RELAY_CODE_RE.test(code)) continue;
      const rec =
        entry.metadata && typeof entry.metadata === 'object'
          ? entry.metadata
          : await env.CAPTURES.get(key, 'json');
      if (!rec || typeof rec !== 'object') continue;
      const existing = byCode.get(code) || { code };
      existing.installIdShort =
        typeof rec.installIdShort === 'string' ? rec.installIdShort : shortInstallId(rec.installId);
      existing.extensionVersion = typeof rec.version === 'string' ? rec.version : (existing.extensionVersion || '');
      existing.extensionLastSeen = typeof rec.ts === 'number' ? rec.ts : (existing.extensionLastSeen ?? null);
      byCode.set(code, existing);
    }

    const now = Date.now();
    const sessions = [];
    for (const item of byCode.values()) {
      const appLastSeen = typeof item.appLastSeen === 'number' ? item.appLastSeen : null;
      const extensionLastSeen = typeof item.extensionLastSeen === 'number' ? item.extensionLastSeen : null;
      const latest = Math.max(appLastSeen || 0, extensionLastSeen || 0);
      sessions.push({
        codeMasked: maskRelayCode(item.code),
        userId: item.userId || '',
        userName: item.userName || '',
        portal: item.portal || '',
        appLastSeen,
        installIdShort: item.installIdShort || '',
        extensionVersion: item.extensionVersion || '',
        extensionLastSeen,
        active: latest > 0 && (now - latest) <= SESSION_ACTIVE_MS,
        _latest: latest,
      });
    }

    sessions.sort((a, b) => b._latest - a._latest);
    const capped = sessions.slice(0, 100).map((s) => ({
      codeMasked: s.codeMasked,
      userId: s.userId,
      userName: s.userName,
      portal: s.portal,
      appLastSeen: s.appLastSeen,
      installIdShort: s.installIdShort,
      extensionVersion: s.extensionVersion,
      extensionLastSeen: s.extensionLastSeen,
      active: s.active,
    }));

    return json({ ok: true, sessions: capped }, 200, corsHeaders);
  } catch (err) {
    return relayStorageError(corsHeaders, err);
  }
}

async function handleParse(request, env, corsHeaders) {
  const caller = await verifyBitrixCaller(request, env, { allowCatalogToken: true });
  if (!caller.ok) return json({ error: caller.error }, caller.status, corsHeaders);
  let body;
  try {
    body = await request.json();
  } catch (e) {
    return json({ error: 'Invalid JSON' }, 400, corsHeaders);
  }
  const rawUrl = body && body.url;
  if (!rawUrl) return json({ error: 'URL is required' }, 400, corsHeaders);

  const target = validatePublicHttpUrl(rawUrl);
  if (!target) {
    return json({ error: 'Некорректный или запрещённый URL' }, 400, corsHeaders);
  }

  // Захват из браузера: HTML уже получен пользовательской сессией.
  const providedHtml = body && typeof body.html === 'string' ? body.html : '';
  if (providedHtml) {
    const marketplace = marketplaceName(target.hostname);
    const captured = emptyProduct(marketplace);
    fillFromHtml(captured, providedHtml.slice(0, MAX_HTML_CHARS), marketplace);
    return json({ success: true, product: captured }, 200, corsHeaders);
  }

  try {
    let product;
    if (/(^|\.)ozon\.ru$/i.test(target.hostname) || /(^|\.)ozone\.ru$/i.test(target.hostname)) {
      product = await fetchOzon(target, env);
    } else if (/(^|\.)wildberries\.ru$/i.test(target.hostname) || /(^|\.)wb\.ru$/i.test(target.hostname)) {
      product = await fetchWildberries(target);
    } else {
      product = await fetchGeneric(target);
    }
    return json({ success: true, product }, 200, corsHeaders);
  } catch (error) {
    return json(
      { error: 'Ошибка парсинга: ' + error.message + '. Используйте загрузку скриншота.' },
      400,
      corsHeaders,
    );
  }
}

function buildBookmarklet(origin) {
  // Bookmarklet: opens capture window, scrolls page to load lazy blocks, sends outerHTML back.
  return (
    'javascript:(function(){' +
    "var w=window.open('" + origin + "/collector?capture=1','_blank','width=560,height=680');" +
    "if(!w){alert('Разрешите всплывающие окна для этой страницы');return}" +
    "window.addEventListener('message',function h(e){" +
    "if(e.source!==w||!e.data||e.data.type!=='get-html')return;" +
    "window.removeEventListener('message',h);" +
    "var y=window.scrollY,pos=0,n=0,step=Math.max(400,Math.round(window.innerHeight*0.8)),done=false;" +
    "function finish(){if(done)return;done=true;window.scrollTo(0,y);" +
    "w.postMessage({type:'html',html:document.documentElement.outerHTML,url:location.href},'*')}" +
    "function tick(){window.scrollTo(0,pos);pos+=step;n++;" +
    "var max=Math.max(0,document.documentElement.scrollHeight-window.innerHeight);" +
    "if(pos<max&&n<40){setTimeout(tick,250)}else{setTimeout(finish,800)}}" +
    "w.postMessage({type:'scrolling'},'*');tick()" +
    "})})()"
  );
}

function collectorPage(origin) {
  const bookmarklet = buildBookmarklet(origin);
  const parserSource = [
    decodeEntities,
    attrValue,
    extractMeta,
    stripTags,
    walkLdNode,
    parseJsonLd,
    findProductLd,
    firstText,
    parsePrice,
    marketplaceName,
    extractEmbeddedCharacteristics,
    emptyProduct,
    fillFromHtml,
  ]
    .map((fn) => fn.toString())
    .join('\n\n');

  const marketplacesSource =
    'const MARKETPLACES = ' +
    JSON.stringify(MARKETPLACES.map(([re, name]) => [re.source, re.flags, name])) +
    '.map(([source, flags, name]) => [new RegExp(source, flags), name]);';

  const captureQueueSource = [
    isValidCapture,
    normalizeCaptureQueue,
    enqueueCaptureToList,
  ]
    .map((fn) => fn.toString())
    .join('\n\n');

  const client =
    '(function(){' +
    'var BOOKMARKLET = ' + JSON.stringify(bookmarklet) + ';\n' +
    marketplacesSource + '\n' +
    'var parseHtml = (function(){\n' + parserSource + '\n' +
    'return function(html, url){\n' +
    "  var hostname = '';\n" +
    '  try { hostname = new URL(url).hostname; } catch (e) {}\n' +
    '  var marketplace = marketplaceName(hostname);\n' +
    '  var result = emptyProduct(marketplace);\n' +
    '  fillFromHtml(result, html, marketplace);\n' +
    '  return result;\n' +
    '};\n' +
    '})();\n' +
    'window.__parseHtml = parseHtml;\n' +
    'var CAPTURE_STORAGE_KEY = ' + JSON.stringify(CAPTURE_STORAGE_KEY) + ';\n' +
    'var CAPTURE_QUEUE_LIMIT = ' + CAPTURE_QUEUE_LIMIT + ';\n' +
    'var CAPTURE_TTL_MS = ' + CAPTURE_TTL_MS + ';\n' +
    captureQueueSource + '\n' +
    "var RELAY_CODE_KEY = 'zakupki.relay.code.v1';\n" +
    "var RELAY_CODE_RE = /^[A-Z2-9]{8}$/;\n" +
    "var bmEl = document.getElementById('bookmarklet');\n" +
    'if (bmEl) bmEl.href = BOOKMARKLET;\n' +
    'async function addBookmarklet(){\n' +
    "  var title = 'Закупки: захватить';\n" +
    '  var url = BOOKMARKLET;\n' +
    "  var statusEl = document.getElementById('bookmarklet-status');\n" +
    '  if (!statusEl) return;\n' +
    "  var output = document.getElementById('bookmarklet-url');\n" +
    "  var instructions = 'Обычные страницы не могут создавать закладки браузера. Создай новую закладку (например, Ctrl+D или через меню браузера), назови её «Закупки: захватить» и вставь скопированный адрес в поле URL/адрес закладки. Или перетащи ссылку «Закупки: захватить» либо кнопку «Добавить в закладки» в панель закладок.';\n" +
    '  function reveal(message){\n' +
    '    if (output) { output.value = url; output.hidden = false; }\n' +
    '    statusEl.textContent = message;\n' +
    "    if (output) { try { output.focus(); output.select(); } catch(e) {} }\n" +
    '  }\n' +
    '  try {\n' +
    "    if (window.external && typeof window.external.AddFavorite === 'function') {\n" +
    '      try {\n' +
    '        var accepted = window.external.AddFavorite(url, title);\n' +
    "        if (accepted !== false) { statusEl.textContent = 'Браузер предложил создать закладку: подтверди её создание в диалоге браузера. Если закладка не появилась, создай её вручную: ' + instructions; return; }\n" +
    '      } catch(e) {}\n' +
    '    }\n' +
    '    try {\n' +
    "      if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {\n" +
    '        await navigator.clipboard.writeText(url);\n' +
    "        reveal('Адрес скопирован. ' + instructions);\n" +
    '        return;\n' +
    '      }\n' +
    '    } catch(e) {}\n' +
    "    reveal('Не удалось скопировать автоматически. Скопируй адрес из поля ниже вручную. ' + instructions);\n" +
    '    try {\n' +
    "      if (typeof document.execCommand === 'function' && document.execCommand('copy')) { statusEl.textContent = 'Адрес скопирован. ' + instructions; }\n" +
    '    } catch(e) {}\n' +
    '  } catch(e) {\n' +
    "    try { reveal('Не удалось скопировать автоматически. Скопируй адрес из поля ниже вручную. ' + instructions); } catch(e) {}\n" +
    '  }\n' +
    '}\n' +
    "document.getElementById('add-bookmarklet').addEventListener('click', addBookmarklet);\n" +
    'function readRelayCode(){ try { var v = String(localStorage.getItem(RELAY_CODE_KEY) || "").trim().toUpperCase(); return RELAY_CODE_RE.test(v) ? v : ""; } catch(e) { return ""; } }\n' +
    'function showRelayCodeStatus(text){ var el = document.getElementById("relay-code-status"); if (el) el.textContent = text; }\n' +
    'function readRelayCodeFromUrl(){\n' +
    '  try {\n' +
    '    var q = new URLSearchParams(location.search || "").get("code") || "";\n' +
    '    if (!q) {\n' +
    '      var h = String(location.hash || "");\n' +
    '      if (h.charAt(0) === "#") h = h.slice(1);\n' +
    '      q = new URLSearchParams(h).get("code") || "";\n' +
    '    }\n' +
    '    var v = String(q).trim().toUpperCase();\n' +
    '    return RELAY_CODE_RE.test(v) ? v : "";\n' +
    '  } catch (e) { return ""; }\n' +
    '}\n' +
    '(function initRelayCode(){\n' +
    '  var input = document.getElementById("relay-code");\n' +
    '  var saveBtn = document.getElementById("relay-code-save");\n' +
    '  var fromUrl = readRelayCodeFromUrl();\n' +
    '  var code = readRelayCode();\n' +
    '  if (fromUrl) {\n' +
    '    code = fromUrl;\n' +
    '    try { localStorage.setItem(RELAY_CODE_KEY, code); } catch (e) {}\n' +
    '    if (input) input.value = code;\n' +
    '    showRelayCodeStatus("Код получен по ссылке");\n' +
    '  } else {\n' +
    '    if (input && code) input.value = code;\n' +
    '    if (code) showRelayCodeStatus("Код приложения сохранён");\n' +
    '  }\n' +
    '  if (saveBtn) saveBtn.addEventListener("click", function(){\n' +
    '    var raw = input ? String(input.value || "") : "";\n' +
    '    var next = raw.trim().toUpperCase();\n' +
    '    if (!RELAY_CODE_RE.test(next)) { showRelayCodeStatus("Код из 8 символов (латиница/цифры)"); return; }\n' +
    '    try {\n' +
    '      localStorage.setItem(RELAY_CODE_KEY, next);\n' +
    '    } catch(e) {\n' +
    '      showRelayCodeStatus("Не удалось сохранить код");\n' +
    '      return;\n' +
    '    }\n' +
    '    if (input) input.value = next;\n' +
    '    showRelayCodeStatus("Код сохранён");\n' +
    '  });\n' +
    '})();\n' +
    "var capture = new URLSearchParams(location.search).has('capture');\n" +
    'function showResult(data){\n' +
    "  var fields = document.getElementById('fields');\n" +
    "  fields.innerHTML = '';\n" +
    '  var rows = [\n' +
    "    ['Маркетплейс', data.marketplace],\n" +
    "    ['Название', data.name],\n" +
    "    ['Цена', data.price != null ? data.price + ' руб.' : null],\n" +
    "    ['Цена со скидкой', data.priceDiscounted != null ? data.priceDiscounted + ' руб.' : null],\n" +
    "    ['Продавец', data.supplier],\n" +
    "    ['Артикул', data.article],\n" +
    "    ['Описание', data.description]\n" +
    '  ];\n' +
    '  if (data.characteristics) {\n' +
    "    rows.push(['Характеристики', Object.keys(data.characteristics).map(function(k){ return k + ': ' + data.characteristics[k]; }).join('; ')]);\n" +
    '  }\n' +
    '  rows.forEach(function(row){\n' +
    "    if (row[1] == null || row[1] === '') return;\n" +
    "    var dt = document.createElement('dt');\n" +
    '    dt.textContent = row[0];\n' +
    "    var dd = document.createElement('dd');\n" +
    '    dd.textContent = String(row[1]);\n' +
    '    fields.appendChild(dt);\n' +
    '    fields.appendChild(dd);\n' +
    '  });\n' +
    "  var out = document.getElementById('json');\n" +
    '  out.value = JSON.stringify(data);\n' +
    '  out.hidden = false;\n' +
    "  document.getElementById('copy').hidden = false;\n" +
    '}\n' +
    'if (capture) {\n' +
    "  document.getElementById('setup').hidden = true;\n" +
    "  document.getElementById('capture').hidden = false;\n" +
    "  var statusEl = document.getElementById('status');\n" +
    '  if (!window.opener) {\n' +
    "    statusEl.textContent = 'Нет исходной вкладки. Открой захват закладкой на странице товара.';\n" +
    '  } else {\n' +
    "    window.addEventListener('message', async function onMsg(e){\n" +
    '      if (e.source !== window.opener) return;\n' +
    '      var d = e.data || {};\n' +
    "      if (d.type === 'scrolling') { statusEl.textContent = 'Прокручиваю страницу, чтобы догрузить скрытые блоки...'; return; }\n" +
    "      if (d.type !== 'html' || typeof d.html !== 'string') return;\n" +
    "      window.removeEventListener('message', onMsg);\n" +
    '      try {\n' +
    "        var parsed = parseHtml(d.html, d.url || '');\n" +
    '        showResult(parsed);\n' +
    "        var statusText = 'Готово. Скопируй данные и вставь их в приложении.';\n" +
    '        var captureItem = null;\n' +
    '        var enqueued = false;\n' +
    '        try {\n' +
    '          var rawQueue = localStorage.getItem(CAPTURE_STORAGE_KEY);\n' +
    '          var queue = [];\n' +
    "          try { queue = rawQueue ? JSON.parse(rawQueue) : []; } catch (e) { queue = []; }\n" +
    '          captureItem = {\n' +
    "            id: (window.crypto && typeof window.crypto.randomUUID === 'function') ? window.crypto.randomUUID() : (window.crypto && typeof window.crypto.getRandomValues === 'function' ? (function(){var b=new Uint8Array(16),h='',i=0;window.crypto.getRandomValues(b);for(;i<b.length;i++){var x=b[i].toString(16);h+=x.length===1?'0'+x:x;}return 'cb_'+h;})() : String(Date.now()) + '-' + Math.random().toString(16).slice(2)),\n" +
    '            ts: Date.now(),\n' +
    "            sourceUrl: d.url || '',\n" +
    '            product: parsed\n' +
    '          };\n' +
    '          queue = enqueueCaptureToList(queue, captureItem, Date.now());\n' +
    "          enqueued = queue.some(function (x) { return x && x.id === captureItem.id; });\n" +
    '          if (enqueued) {\n' +
    '            localStorage.setItem(CAPTURE_STORAGE_KEY, JSON.stringify(queue));\n' +
    "            statusText += ' Сохранено в очереди приложения';\n" +
    '          }\n' +
    '        } catch (e) { enqueued = false; }\n' +
    '        statusEl.textContent = statusText;\n' +
    '        if (enqueued && captureItem) {\n' +
    '          var relayCode = readRelayCode();\n' +
    '          if (!relayCode) {\n' +
    "            statusEl.textContent = statusText + ' Код приложения не задан';\n" +
    '          } else {\n' +
    '            try {\n' +
    "              var relayRes = await fetch(location.origin + '/relay/push', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ code: relayCode, capture: captureItem }) });\n" +
    '              var relayBody;\n' +
    '              try { relayBody = await relayRes.json(); } catch (e) {\n' +
    "                statusEl.textContent = statusText + ' Сервер недоступен';\n" +
    '                relayBody = undefined;\n' +
    '                throw { _parseError: true };\n' +
    '              }\n' +
    '              if (relayRes.ok && relayBody && relayBody.ok === true) {\n' +
    "                statusEl.textContent = statusText + ' Отправлено в приложение.';\n" +
    '              } else {\n' +
    "                statusEl.textContent = statusText + ' Не удалось отправить в приложение.';\n" +
    '              }\n' +
    '            } catch (e) {\n' +
    '              if (e && e._parseError) { /* status already set */ }\n' +
    "              else { statusEl.textContent = statusText + ' Сервер недоступен'; }\n" +
    '            }\n' +
    '          }\n' +
    '        }\n' +
    '      } catch (err) {\n' +
    "        statusEl.textContent = 'Ошибка разбора: ' + (err && err.message);\n" +
    '      }\n' +
    '    });\n' +
    "    window.opener.postMessage({ type: 'get-html' }, '*');\n" +
    '  }\n' +
    '}\n' +
    "document.getElementById('copy').addEventListener('click', function(){\n" +
    '  var self = this;\n' +
    "  var text = document.getElementById('json').value;\n" +
    "  function done(){ self.textContent = 'Скопировано'; }\n" +
    '  function fallback(){\n' +
    "    var ta = document.getElementById('json');\n" +
    '    ta.select();\n' +
    "    try { document.execCommand('copy'); done(); } catch (e) {}\n" +
    '  }\n' +
    '  if (navigator.clipboard && navigator.clipboard.writeText) {\n' +
    '    navigator.clipboard.writeText(text).then(done, fallback);\n' +
    '  } else { fallback(); }\n' +
    '});\n' +
    '})();';

  return `<!doctype html>
<html lang="ru">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Закупки - захват карточки товара</title>
<style>
  body{font:15px/1.5 system-ui,Segoe UI,Arial,sans-serif;margin:0;padding:24px;color:#1d2433;background:#f6f7fb}
  h1{font-size:20px;margin:0 0 12px}
  .card{max-width:640px;background:#fff;border:1px solid #e3e6ef;border-radius:12px;padding:20px}
  #bookmarklet{display:inline-block;padding:10px 18px;background:#2f6fed;color:#fff;border-radius:8px;text-decoration:none;font-weight:600;cursor:grab}
  #add-bookmarklet{margin-right:10px}
  #bookmarklet-url{margin-top:8px}
  dl{display:grid;grid-template-columns:140px 1fr;gap:6px 12px;margin:16px 0}
  dt{color:#6b7280}
  dd{margin:0;font-weight:600;word-break:break-word}
  textarea{width:100%;min-height:120px;font:12px/1.4 Consolas,monospace;box-sizing:border-box}
  button{padding:10px 16px;border:0;border-radius:8px;background:#1f9d55;color:#fff;font-weight:600;cursor:pointer}
  .muted{color:#6b7280;font-size:13px}
  #status{font-weight:600;margin-bottom:12px}
</style>
</head>
<body>
<div class="card">
  <h1>Захват карточки товара</h1>
  <div id="setup">
    <p>Нажми «Добавить в закладки» или перетащи кнопку «Закупки: захватить» в панель закладок браузера (один раз):</p>
    <p><button id="add-bookmarklet" type="button">Добавить в закладки</button> <a id="bookmarklet" href="#" onclick="return false">Закупки: захватить</a></p>
    <p id="bookmarklet-status" class="muted" role="status"></p>
    <textarea id="bookmarklet-url" readonly hidden rows="4"></textarea>
    <p class="muted">Потом открой карточку товара на маркетплейсе и нажми эту закладку. Страница разбирается прямо в браузере и никуда не отправляется - обходит лимиты корпоративного прокси.</p>
    <hr style="margin:16px 0;border:0;border-top:1px solid #e3e6ef">
    <p><label for="relay-code"><strong>Код приложения</strong></label></p>
    <p><input id="relay-code" maxlength="8" placeholder="AB2CDE34" autocomplete="off" style="padding:8px 10px;border:1px solid #cfd5e2;border-radius:8px;font:14px/1.4 Consolas,monospace;width:160px;text-transform:uppercase"> <button id="relay-code-save" type="button">Сохранить код</button></p>
    <p id="relay-code-status" class="muted" role="status"></p>
  </div>
  <div id="capture" hidden>
    <div id="status">Получаю страницу из открытой вкладки...</div>
    <dl id="fields"></dl>
    <textarea id="json" readonly hidden></textarea>
    <p><button id="copy" hidden>Скопировать для приложения</button></p>
  </div>
</div>
<script>
${client}
</script>
</body>
</html>`;
}

function bridgePage() {
  const queueHelpersSource = [isValidCapture, normalizeCaptureQueue]
    .map((fn) => fn.toString())
    .join('\n\n');

  const client =
    '(function(){\n' +
    'var CAPTURE_STORAGE_KEY = ' + JSON.stringify(CAPTURE_STORAGE_KEY) + ';\n' +
    'var CAPTURE_QUEUE_LIMIT = ' + CAPTURE_QUEUE_LIMIT + ';\n' +
    'var CAPTURE_TTL_MS = ' + CAPTURE_TTL_MS + ';\n' +
    queueHelpersSource + '\n' +
    "var statusEl = document.getElementById('bridge-status');\n" +
    "var countEl = document.getElementById('bridge-count');\n" +
    "var clearBtn = document.getElementById('bridge-clear');\n" +
    'var sentIds = new Set();\n' +
    'var appWindow = window.opener || null;\n' +
    "var appOrigin = '*';\n" +
    'function isAllowedOrigin(orig){\n' +
    "  if (!orig || typeof orig !== 'string') return false;\n" +
    '  try {\n' +
    '    var u = new URL(orig);\n' +
    "    if (u.protocol !== 'https:') return false;\n" +
    "    return /(^|\\.)bitrix24\\.[a-z.]{2,}$/i.test(u.hostname) || u.origin === location.origin;\n" +
    '  } catch (e) { return false; }\n' +
    '}\n' +
    'function getToken(){\n' +
    "  var h = location.hash || '';\n" +
    "  if (h.charAt(0) === '#') h = h.slice(1);\n" +
    '  try { return new URLSearchParams(h).get(\'token\') || \'\'; } catch (e) { return \'\'; }\n' +
    '}\n' +
    'var token = getToken();\n' +
    'function readQueue(){\n' +
    '  try {\n' +
    '    var raw = localStorage.getItem(CAPTURE_STORAGE_KEY);\n' +
    '    var list = [];\n' +
    "    try { list = raw ? JSON.parse(raw) : []; } catch (e) { list = []; }\n" +
    '    if (!Array.isArray(list)) list = [];\n' +
    '    return normalizeCaptureQueue(list, Date.now());\n' +
    '  } catch (e) {\n' +
    '    return [];\n' +
    '  }\n' +
    '}\n' +
    'function writeQueue(list){\n' +
    '  try { localStorage.setItem(CAPTURE_STORAGE_KEY, JSON.stringify(list)); } catch (e) {}\n' +
    '}\n' +
    'function removeIds(ids){\n' +
    '  var queue = readQueue();\n' +
    '  var idSet = Object.create(null);\n' +
    '  for (var i = 0; i < ids.length; i++) { if (typeof ids[i] === "string") idSet[ids[i]] = true; }\n' +
    '  var next = [];\n' +
    '  for (var j = 0; j < queue.length; j++) {\n' +
    '    var item = queue[j];\n' +
    '    if (!item || !idSet[item.id]) next.push(item);\n' +
    '  }\n' +
    '  writeQueue(next);\n' +
    '}\n' +
    'function setStatus(text){\n' +
    '  if (statusEl) statusEl.textContent = text;\n' +
    '}\n' +
    'function renderCount(){\n' +
    '  var n = readQueue().length;\n' +
    "  if (countEl) countEl.textContent = 'В очереди: ' + n;\n" +
    '  return n;\n' +
    '}\n' +
    'function sendToApp(msg){\n' +
    '  if (appWindow) {\n' +
    '    try { appWindow.postMessage(msg, appOrigin || "*"); } catch (e) {}\n' +
    '  }\n' +
    '}\n' +
    'function sendCapture(capture){\n' +
    '  if (!capture || typeof capture !== "object" || typeof capture.id !== "string") return;\n' +
    '  if (sentIds.has(capture.id)) return;\n' +
    '  sentIds.add(capture.id);\n' +
    "  sendToApp({ type: 'zakupki-capture', token: token, capture: capture });\n" +
    '}\n' +
    'function sendQueued(){\n' +
    '  var queue = readQueue();\n' +
    '  for (var i = 0; i < queue.length; i++) sendCapture(queue[i]);\n' +
    '}\n' +
    'function markConnected(){\n' +
    "  setStatus('Мост активен');\n" +
    '}\n' +
    'function markDisconnected(){\n' +
    "  setStatus('Нет связи с приложением. Открой окно кнопкой «Подключить захват».');\n" +
    '}\n' +
    "window.addEventListener('message', function (event) {\n" +
    '  if (event && typeof event.origin === "string" && event.origin && !isAllowedOrigin(event.origin)) return;\n' +
    '  var d = event.data || {};\n' +
    "  if (d.type === 'zakupki-app-hello') {\n" +
    '    if (!token || typeof d.token !== "string" || !d.token || d.token !== token) return;\n' +
    '    appWindow = event.source;\n' +
    '    if (event && event.origin) appOrigin = event.origin;\n' +
    '    markConnected();\n' +
    "    sendToApp({ type: 'zakupki-bridge-ready', token: token });\n" +
    '    sentIds.clear();\n' +
    '    sendQueued();\n' +
    '    renderCount();\n' +
    '    return;\n' +
    '  }\n' +
    '  if (!(appWindow && event.source === appWindow)) return;\n' +
    '  if (!token || !d || d.token !== token) return;\n' +
    "  if (d.type === 'zakupki-ack') {\n" +
    '    var ids = Array.isArray(d.ids) ? d.ids : [];\n' +
    '    if (ids.length) removeIds(ids);\n' +
    '    if (ids.length) { for (var ai = 0; ai < ids.length; ai++) { sentIds.delete(ids[ai]); } }\n' +
    '    renderCount();\n' +
    '    markConnected();\n' +
    '    return;\n' +
    '  }\n' +
    "  if (d.type === 'zakupki-bridge-ping') {\n" +
    '    markConnected();\n' +
    "    sendToApp({ type: 'zakupki-bridge-ready', token: token });\n" +
    '    sentIds.clear();\n' +
    '    sendQueued();\n' +
    '    return;\n' +
    '  }\n' +
    '});\n' +
    "window.addEventListener('storage', function (e) {\n" +
    '  if (e.key && e.key !== CAPTURE_STORAGE_KEY) return;\n' +
    '  renderCount();\n' +
    '  sendQueued();\n' +
    '});\n' +
    "if (clearBtn) clearBtn.addEventListener('click', function () {\n" +
    '  try { localStorage.removeItem(CAPTURE_STORAGE_KEY); } catch (e) {}\n' +
    '  sentIds.clear();\n' +
    '  renderCount();\n' +
    '});\n' +
    'renderCount();\n' +
    'if (appWindow) {\n' +
    '  markConnected();\n' +
    "  sendToApp({ type: 'zakupki-bridge-ready', token: token });\n" +
    '  sendQueued();\n' +
    '} else {\n' +
    '  markDisconnected();\n' +
    '}\n' +
    '})();';


  return `<!doctype html>
<html lang="ru">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Мост захвата</title>
<style>
  body{font:15px/1.5 system-ui,Segoe UI,Arial,sans-serif;margin:0;padding:24px;color:#1d2433;background:#f6f7fb}
  h1{font-size:20px;margin:0 0 12px}
  .card{max-width:640px;background:#fff;border:1px solid #e3e6ef;border-radius:12px;padding:20px}
  .muted{color:#6b7280;font-size:13px}
  #bridge-status{font-weight:600;margin:8px 0}
  #bridge-count{margin:8px 0}
  button{padding:10px 16px;border:0;border-radius:8px;background:#d14343;color:#fff;font-weight:600;cursor:pointer}
</style>
</head>
<body>
<div class="card">
  <h1>Мост захвата</h1>
  <p class="muted">Не закрывайте окно</p>
  <div id="bridge-status">Нет связи с приложением. Открой окно кнопкой «Подключить захват».</div>
  <div id="bridge-count">В очереди: 0</div>
  <p><button id="bridge-clear" type="button">Очистить</button></p>
</div>
<script>
${client}
</script>
</body>
</html>`;
}

async function fetchUrlMetadata(url, env) {
  try {
    const target = validatePublicHttpUrl(url);
    if (!target) return null;
    var headers = {
      'User-Agent': DEFAULT_UA,
      Accept: 'text/html',
    };
    const res = await fetchSafeExternal(target, {
      headers,
      timeoutMs: 8000,
      cookieHeader: env && env.OZON_COOKIE ? String(env.OZON_COOKIE).trim() : '',
      cookieHostRe: /(^|\.)ozon\.ru$/i,
    });
    if (!res.ok) return null;
    const html = await readResponseTextWithCap(res, MAX_HTML_CHARS);
    const titleMatch = html.match(/<title[^>]*>([^<]+)<\/title>/i);
    const descMatch =
      html.match(/<meta[^>]+name=["']description["'][^>]+content=["']([^"']+)["']/i) ||
      html.match(/<meta[^>]+property=["']og:description["'][^>]+content=["']([^"']+)["']/i);
    const priceMatch =
      html.match(/<meta[^>]+property=["']og:price:amount["'][^>]+content=["']([^"']+)["']/i) ||
      html.match(/<meta[^>]+itemprop=["']price["'][^>]+content=["']([^"']+)["']/i);
    return {
      title: titleMatch ? titleMatch[1].trim() : '',
      description: descMatch ? descMatch[1].trim() : '',
      price: priceMatch ? priceMatch[1].trim() : '',
    };
  } catch (e) {
    return null;
  }
}

async function handleAiAnalysis(request, env, corsHeaders) {
  const caller = await verifyBitrixCaller(request, env, { allowCatalogToken: true });
  if (!caller.ok) return json({ error: caller.error }, caller.status, corsHeaders);
  if (!env.GEMINI_API_KEY) {
    return new Response(JSON.stringify({ error: 'GEMINI_API_KEY не настроен в Cloudflare.' }), {
      status: 500,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  }

  let formData;
  try {
    formData = await request.formData();
  } catch (e) {
    return new Response(JSON.stringify({ error: 'Неверный формат данных. Ожидалась форма.' }), {
      status: 400,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  }

  const url = formData.get('url');
  const imageBase64 = formData.get('imageBase64');

  if (imageBase64 && String(imageBase64).length > 8 * 1024 * 1024) {
    return new Response(JSON.stringify({ error: 'Изображение слишком большое (макс. 6 МБ)' }), {
      status: 413,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  }

  console.log(
    'AI request: url=' + (url || 'null') + ', imageKB=' + (imageBase64 ? (String(imageBase64).length / 1024).toFixed(1) : '0'),
  );
  if (!imageBase64 && !url) {
    return new Response(JSON.stringify({ error: 'Требуется изображение или ссылка' }), {
      status: 400,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  }

  try {
    const model = await resolveModel(env);
    console.log('Resolved model: ' + model);

    const systemPrompt = `Ты ассистент по закупкам. Извлекай данные о товаре СТРОГО в формате JSON.

ПОЛЯ:
- "name": полное название товара на русском (как в карточке). Английское - переведи.
- "price": актуальная цена, которую реально заплатит обычный покупатель БЕЗ дополнительных условий (карта банка, подписка и т.п.). Это НЕ зачёркнутая старая цена. Только число, без валюты и пробелов (пример: 176, а не "176 ₽").
- "priceDiscounted": цена с бонусом/картой/подпиской, если на странице есть ОТДЕЛЬНАЯ вторая цена ниже основной (например «С банками 158 ₽» рядом с «176 ₽»). Если такой отдельной цены нет - верни null.
- "discountNote": ОДНА строка на русском с описанием ВСЕЙ выгоды, которую видно на странице, если она есть. Сюда включай: цену с картой/бонусом, явную выгоду («выгода 1247 ₽», «было 6233 ₽»), начисляемые бонусы, промокоды со скидкой, рассрочку. Если выгоды/бонусов нет вообще - верни null. Примеры: "С картой Ozon: 158 ₽ (выгода 18 ₽)" или "Выгода 1247 ₽ (было 6233 ₽); 49 бонусов; промокод B2B258KI -10% для бизнеса".
- "supplier": название магазина/бренда (Ozon, Wildberries, ВсеИнструменты.ру и т.п.). Не уверен - null.
- "characteristics": объект с ключевыми характеристиками товара {"название": "значение"}, не больше 12 пунктов (цвет, размеры, материал, вес, состав, комплектация и т.п.). Нет данных - null.
- "description": краткое описание товара на русском, 1-2 предложения. Нет данных - null.

ПРАВИЛА:
- Зачёркнутую старую цену НЕ ставь в "price" - это не цена к оплате.
- Не выдумывай данные. Не найденное поле - null.
- Читай цифры с изображения внимательно, сверяя каждую цифру.
- Кроме JSON ничего не пиши: без пояснений, комментариев и markdown-обёрток.`;

    const parts = [];

    if (imageBase64) {
      const b64 = String(imageBase64).trim();
      const mime = b64.startsWith('iVBOR')
        ? 'image/png'
        : b64.startsWith('UklGR')
          ? 'image/webp'
          : b64.startsWith('R0lGOD')
            ? 'image/gif'
            : 'image/jpeg';
      parts.push({ inline_data: { mime_type: mime, data: b64 } });
    }

    let textPrompt = '';
    if (url) {
      const metadata = await fetchUrlMetadata(url, env);
      if (metadata) {
        textPrompt += `URL страницы: ${url}\n`;
        if (metadata.title) textPrompt += `Заголовок страницы (title): ${metadata.title}\n`;
        if (metadata.description) textPrompt += `Описание (meta description): ${metadata.description}\n`;
        if (metadata.price)
          textPrompt += `Цена в meta-тегах (может быть НЕ равна видимой на экране цене со скидкой): ${metadata.price}\n`;
        textPrompt += `\nОпредели данные о товаре по изображению (приоритет) и метаданным. Если на изображении несколько цен - примени правила из инструкции: price = основная цена без бонуса карты, priceDiscounted = цена с бонусом/макс. скидкой, зачёркнутую старую цену игнорируй.`;
      } else {
        textPrompt += `URL страницы: ${url}\nИзвлеки данные о товаре из изображения. Если изображение недоступно, попробуй определить название и поставщика из структуры URL. Цену без изображения определить невозможно - верни null.`;
      }
    } else {
      textPrompt = 'Извлеки данные о товаре с этого скриншота, примени правила про несколько цен.';
    }

    parts.push({ text: textPrompt });

    const requestBody = {
      contents: [{ parts }],
      systemInstruction: { parts: [{ text: systemPrompt }] },
      generationConfig: { temperature: 0.1, maxOutputTokens: 512, responseMimeType: 'application/json' },
    };

    const doCall = async (m) => {
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), 30000);
      try {
        return await fetch(`https://generativelanguage.googleapis.com/v1/models/${m}:generateContent`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'x-goog-api-key': String(env.GEMINI_API_KEY || ''),
          },
          body: JSON.stringify(requestBody),
          signal: ctrl.signal,
        });
      } finally {
        clearTimeout(timer);
      }
    };

    let aiResponse = await doCall(model);

    if (aiResponse.status === 503) {
      console.log('Model ' + model + ' returned 503, switching to next model');
      switchToNextModel();
      const nextModel = await resolveModel(env);
      console.log('Retrying with model: ' + nextModel);
      aiResponse = await doCall(nextModel);
    }

    if (aiResponse.status === 404) {
      console.log('404 on ' + model + ', re-resolving');
      _cachedModel = null;
      aiResponse = await doCall(await resolveModel(env));
    }

    if (aiResponse.status === 429) {
      console.log('Gemini 429 rate-limit');
      return new Response(JSON.stringify({ error: 'ИИ перегружен (лимит запросов). Повторите через минуту.' }), {
        status: 429,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }
    if (!aiResponse.ok) {
      const errorText = await aiResponse.text();
      throw new Error(`Gemini API error: ${aiResponse.status} - ${errorText.slice(0, 300)}`);
    }

    const aiData = await aiResponse.json();
    const aiText = aiData.candidates?.[0]?.content?.parts?.[0]?.text || '';
    if (!aiText) throw new Error('Gemini не вернул текстовый ответ');

    let parsed;
    try {
      parsed = JSON.parse(aiText);
    } catch (e) {
      const jsonMatch = aiText.match(/\{[\s\S]*\}/);
      if (!jsonMatch) throw new Error('ИИ не вернул JSON. Ответ: ' + aiText.slice(0, 200));
      parsed = JSON.parse(jsonMatch[0]);
    }

    console.log(
      'AI success, name=' + (parsed.name || 'null') + ', price=' + (parsed.price || 'null') + ', priceDiscounted=' + (parsed.priceDiscounted || 'null') + ', discountNote=' + (parsed.discountNote || 'null'),
    );
    return new Response(
      JSON.stringify({
        success: true,
        usedModel: _cachedModel,
        name: parsed.name || null,
        price: parsed.price || null,
        priceDiscounted: parsed.priceDiscounted || null,
        discountNote: parsed.discountNote || null,
        supplier: parsed.supplier || null,
        characteristics: parsed.characteristics || null,
        description: parsed.description || null,
      }),
      { headers: { 'Content-Type': 'application/json', ...corsHeaders } },
    );
  } catch (error) {
    if (error && error.name === 'AbortError') {
      console.log('Gemini timeout (abort) at 30s');
      return new Response(JSON.stringify({ error: 'ИИ не успел ответить (таймаут 30с). Повторите через 10-15 секунд.' }), {
        status: 504,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }
    console.error('AI error: ' + error.message);
    return new Response(JSON.stringify({ error: `Ошибка ИИ-анализа: ${error.message}` }), {
      status: 500,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  }
}

