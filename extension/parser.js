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
  [/(^|\.)lemanapro\.ru$/i, 'Лемана ПРО'],
  [/(^|\.)petrovich\.ru$/i, 'Петрович'],
  [/(^|\.)vseinstrumenti\.ru$/i, 'ВсеИнструменты'],
];

export function marketplaceName(hostname) {
  const host = String(hostname || '').trim().toLowerCase();
  if (!host) return '';
  for (const [re, name] of MARKETPLACES) {
    if (re.test(host)) return name;
  }
  return host.replace(/^www\./, '');
}

export function parsePrice(value) {
  if (value === null || value === undefined || value === '') return null;
  if (typeof value === 'number') {
    return Number.isFinite(value) && value > 0 ? Math.round(value * 100) / 100 : null;
  }
  const text = String(value)
    .replace(/[\s\u00a0\u2009\u202f]/g, '')
    .replace(',', '.');
  const match = text.match(/\d+(?:\.\d{1,2})?/);
  if (!match) return null;
  const num = parseFloat(match[0]);
  return Number.isFinite(num) && num > 0 ? num : null;
}

export function firstText(...values) {
  for (const value of values) {
    if (typeof value === 'string') {
      const trimmed = value.replace(/\s+/g, ' ').trim();
      if (trimmed) return trimmed;
    }
  }
  return null;
}

export function cleanProductTitle(rawTitle, marketplace) {
  let title = firstText(rawTitle);
  if (!title) return null;
  title = title
    .replace(/\s+[—–-]\s+купить.*$/i, '')
    .replace(/\s+купить\s+(в|на)\s+интернет-магазине.*$/i, '')
    .replace(/\s*\|\s*(Ozon|Wildberries|Яндекс Маркет|ВсеИнструменты\.ру|DNS|Ситилинк).*$/i, '')
    .trim();
  if (marketplace && title.toLowerCase() === marketplace.toLowerCase()) return null;
  return title || null;
}

export function extractArticleFromUrl(rawUrl) {
  try {
    const u = new URL(String(rawUrl || ''));
    const host = u.hostname.toLowerCase();
    if (/(^|\.)ozon\.ru$|(^|\.)ozone\.ru$/i.test(host)) {
      const m = u.pathname.match(/\/product\/(?:[^/]*-)?(\d{5,})\/?/);
      return m ? m[1] : null;
    }
    if (/(^|\.)wildberries\.ru$|(^|\.)wb\.ru$/i.test(host)) {
      const m = u.pathname.match(/\/catalog\/(\d+)/) || u.search.match(/[?&]nm=(\d+)/);
      return m ? m[1] : null;
    }
    if (/(^|\.)market\.yandex\.ru$/i.test(host)) {
      const m = u.pathname.match(/\/(\d{6,})\/?/) || u.search.match(/[?&]sku=(\d+)/);
      return m ? m[1] : null;
    }
  } catch (_e) {
    return null;
  }
  return null;
}

function normalizePricePair(domPrices) {
  const nums = (Array.isArray(domPrices) ? domPrices : [])
    .map(parsePrice)
    .filter((n) => typeof n === 'number' && Number.isFinite(n) && n > 0 && n < 100000000);
  const unique = [];
  for (const n of nums) {
    if (!unique.includes(n)) unique.push(n);
  }
  if (unique.length === 0) return { price: null, priceDiscounted: null };
  if (unique.length === 1) return { price: unique[0], priceDiscounted: null };
  // For Ozon/WB cards with wallet/card discount: regular is higher, card price is lower.
  const sorted = unique.slice(0, 2).sort((a, b) => a - b);
  return { price: sorted[1], priceDiscounted: sorted[0] };
}

function sanitizeCharacteristics(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const out = {};
  for (const [k, v] of Object.entries(raw)) {
    const key = firstText(k);
    if (!key || key === '__proto__' || key === 'constructor' || key === 'prototype') continue;
    const val = firstText(v == null ? '' : String(v));
    if (val && Object.keys(out).length < 20) {
      out[key] = val;
    }
  }
  return Object.keys(out).length ? out : null;
}

export function parseProductFromSnapshot(snapshot) {
  const snap = snapshot && typeof snapshot === 'object' ? snapshot : {};
  const rawUrl = typeof snap.url === 'string' ? snap.url.trim() : '';
  let hostname = '';
  try {
    hostname = new URL(rawUrl).hostname;
  } catch (_e) {
    hostname = '';
  }
  const marketplace = marketplaceName(hostname);
  const meta = snap.meta && typeof snap.meta === 'object' ? snap.meta : {};
  const ld = snap.ld && typeof snap.ld === 'object' ? snap.ld : {};
  const dom = snap.dom && typeof snap.dom === 'object' ? snap.dom : {};

  let name = firstText(
    dom.name,
    snap.h1,
    ld.name,
    cleanProductTitle(meta['og:title'], marketplace),
    cleanProductTitle(snap.title, marketplace),
  );
  if (dom.brand && name && !name.toLowerCase().includes(String(dom.brand).toLowerCase())) {
    name = `${String(dom.brand).trim()} / ${name}`;
  }

  const domPricePair = normalizePricePair(dom.prices);
  let price =
    parsePrice(dom.price) ??
    domPricePair.price ??
    parsePrice(ld.price) ??
    parsePrice(meta['og:price:amount']) ??
    parsePrice(meta['product:price:amount']) ??
    parsePrice(meta.price);

  let priceDiscounted = parsePrice(dom.priceDiscounted) ?? domPricePair.priceDiscounted;
  if (priceDiscounted != null && price != null && priceDiscounted >= price) {
    priceDiscounted = null;
  }

  const article = firstText(
    dom.article,
    extractArticleFromUrl(rawUrl),
    ld.sku != null ? String(ld.sku) : null,
    meta['product:retailer_item_id'],
    meta['og:sku'],
  );

  const supplier =
    firstText(
      dom.supplier,
      ld.brand,
      meta['og:brand'],
      meta['product:brand'],
      dom.brand,
      marketplace,
    ) || null;

  const rawDesc = firstText(dom.description, ld.description, meta['og:description'], meta.description);
  const description = rawDesc ? rawDesc.slice(0, 600) : null;
  const characteristics = sanitizeCharacteristics(dom.characteristics);

  return {
    marketplace: marketplace || null,
    article: article || null,
    name: name || null,
    price,
    priceDiscounted,
    supplier,
    description,
    characteristics,
  };
}

/**
 * Self-contained DOM collector injected into the active marketplace tab via
 * chrome.scripting.executeScript. Must have zero external closures/imports.
 */
export function collectPageSnapshotInTab() {
  function textOf(el) {
    return el && typeof el.textContent === 'string' ? el.textContent.replace(/\s+/g, ' ').trim() : '';
  }

  function isStrikethrough(el) {
    let cur = el;
    for (let i = 0; i < 4 && cur && cur.nodeType === 1; i++) {
      const tag = cur.tagName;
      if (tag === 'DEL' || tag === 'S' || tag === 'STRIKE') return true;
      try {
        const cs = window.getComputedStyle(cur);
        if (cs && cs.textDecorationLine && cs.textDecorationLine.indexOf('line-through') !== -1) {
          return true;
        }
      } catch (_e) {}
      cur = cur.parentElement;
    }
    return false;
  }

  function isVisible(el) {
    if (!el || el.nodeType !== 1) return false;
    try {
      const rect = el.getBoundingClientRect();
      return rect.width > 0 && rect.height > 0;
    } catch (_e) {
      return true;
    }
  }

  function collectPricesInRoot(root) {
    if (!root) return [];
    const found = [];
    const seen = new Set();
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, null);
    let node;
    while ((node = walker.nextNode())) {
      const val = (node.nodeValue || '').replace(/\s+/g, ' ').trim();
      if (!val) continue;
      if (!/\d/.test(val) || !/[₽р]|руб/i.test(val)) continue;
      if (val.length > 32) continue;
      const parent = node.parentElement;
      if (!parent || !isVisible(parent) || isStrikethrough(parent)) continue;
      if (!seen.has(val)) {
        seen.add(val);
        found.push(val);
      }
      if (found.length >= 6) break;
    }
    return found;
  }

  function cleanMetaMap() {
    const out = {};
    const wanted = {
      'og:title': true,
      'og:description': true,
      description: true,
      'og:price:amount': true,
      'product:price:amount': true,
      price: true,
      'og:brand': true,
      'product:brand': true,
      'product:retailer_item_id': true,
      'og:sku': true,
    };
    document.querySelectorAll('meta').forEach((m) => {
      const k = (
        m.getAttribute('property') ||
        m.getAttribute('name') ||
        m.getAttribute('itemprop') ||
        ''
      )
        .trim()
        .toLowerCase();
      const c = (m.getAttribute('content') || '').trim();
      if (k && c && wanted[k] && out[k] === undefined) {
        out[k] = c;
      }
    });
    return out;
  }

  function walkLd(node, list, depth = 0) {
    if (!node || depth > 16 || list.length >= 256) return;
    if (Array.isArray(node)) {
      for (let i = 0; i < node.length && list.length < 256; i++) {
        walkLd(node[i], list, depth + 1);
      }
      return;
    }
    if (typeof node !== 'object') return;
    list.push(node);
    if (node['@graph']) walkLd(node['@graph'], list, depth + 1);
    if (node.mainEntity) walkLd(node.mainEntity, list, depth + 1);
    if (node.itemListElement) walkLd(node.itemListElement, list, depth + 1);
  }

  function extractLdProduct() {
    const nodes = [];
    document.querySelectorAll('script[type="application/ld+json"]').forEach((s) => {
      try {
        walkLd(JSON.parse(s.textContent || ''), nodes);
      } catch (_e) {}
    });
    const prod = nodes.find((n) => {
      const types = [].concat(n['@type'] || []);
      return types.some((t) => /product/i.test(String(t)));
    });
    if (!prod) return {};
    const offers = Array.isArray(prod.offers) ? prod.offers[0] : prod.offers;
    const brand = prod.brand;
    return {
      name: typeof prod.name === 'string' ? prod.name : null,
      price: offers ? offers.price ?? offers.lowPrice ?? null : null,
      brand: typeof brand === 'string' ? brand : brand && brand.name ? brand.name : null,
      description: typeof prod.description === 'string' ? prod.description : null,
      sku: prod.sku != null ? String(prod.sku) : prod.mpn != null ? String(prod.mpn) : null,
    };
  }

  const host = (location.hostname || '').toLowerCase();
  const isOzon = /(^|\.)ozon\.ru$|(^|\.)ozone\.ru$/i.test(host);
  const isWb = /(^|\.)wildberries\.ru$|(^|\.)wb\.ru$/i.test(host);
  const isYm = /(^|\.)market\.yandex\.ru$/i.test(host);

  const dom = {
    name: null,
    brand: null,
    price: null,
    priceDiscounted: null,
    prices: [],
    supplier: null,
    article: null,
    description: null,
    characteristics: {},
  };

  if (isOzon) {
    dom.name = textOf(
      document.querySelector('[data-widget="webProductHeading"] h1') ||
        document.querySelector('h1'),
    );
    const priceWidget = document.querySelector('[data-widget="webPrice"]');
    if (priceWidget) {
      dom.prices = collectPricesInRoot(priceWidget);
    }
    const skuText = textOf(document.querySelector('[data-widget="webDetailSKU"]'));
    const skuMatch = skuText.match(/(\d{5,})/);
    if (skuMatch) dom.article = skuMatch[1];

    const sellerWidget =
      document.querySelector('[data-widget="webCurrentSeller"]') ||
      document.querySelector('[data-widget="webSeller"]');
    if (sellerWidget) {
      const candidates = Array.from(sellerWidget.querySelectorAll('a, span'))
        .map(textOf)
        .filter(
          (t) =>
            t &&
            t.length >= 2 &&
            t.length <= 80 &&
            !/^(продавец|перейти|подписаться|магазин|оригинал|\d+[.,]\d+)$/i.test(t) &&
            !/^\d+\s*отзыв/i.test(t),
        );
      if (candidates.length) dom.supplier = candidates[0];
    }

    const descEl = document.querySelector('[data-widget="webDescription"]');
    if (descEl) dom.description = textOf(descEl).slice(0, 600);

    const charWidgets = document.querySelectorAll(
      '[data-widget="webShortCharacteristics"], [data-widget="webCharacteristics"]',
    );
    charWidgets.forEach((w) => {
      w.querySelectorAll('dl').forEach((dl) => {
        const k = textOf(dl.querySelector('dt'));
        const v = textOf(dl.querySelector('dd'));
        if (k && v && Object.keys(dom.characteristics).length < 15) {
          dom.characteristics[k] = v;
        }
      });
    });
  } else if (isWb) {
    const titleEl =
      document.querySelector('h1.product-page__title') ||
      document.querySelector('.product-page__title') ||
      document.querySelector('h1');
    dom.name = textOf(titleEl);
    dom.brand = textOf(
      document.querySelector('.product-page__header .product-page__brand') ||
        document.querySelector('.product-page__brand'),
    );
    const walletEl = document.querySelector('.price-block__wallet-price');
    const finalEl =
      document.querySelector('ins.price-block__final-price') ||
      document.querySelector('.price-block__final-price') ||
      document.querySelector('[data-tag="finalPrice"]');
    const walletTxt = walletEl && !isStrikethrough(walletEl) ? textOf(walletEl) : '';
    const finalTxt = finalEl && !isStrikethrough(finalEl) ? textOf(finalEl) : '';
    if (finalTxt) dom.price = finalTxt;
    if (walletTxt) dom.priceDiscounted = walletTxt;
    if (!dom.price && !dom.priceDiscounted) {
      const priceBlock = document.querySelector('.price-block, [class*="priceBlock"]');
      if (priceBlock) dom.prices = collectPricesInRoot(priceBlock);
    }
    dom.supplier = textOf(
      document.querySelector('.seller-info__name') ||
        document.querySelector('.product-info-seller__name') ||
        document.querySelector('.seller-details__title'),
    );
    const nmEl = document.querySelector('#productNmId, [data-nm-id]');
    if (nmEl) {
      const nm = textOf(nmEl) || nmEl.getAttribute('data-nm-id') || '';
      const nmMatch = nm.match(/\d{5,}/);
      if (nmMatch) dom.article = nmMatch[0];
    }
  } else if (isYm) {
    dom.name = textOf(
      document.querySelector('h1[data-auto="productCardTitle"]') || document.querySelector('h1'),
    );
    const pEl =
      document.querySelector('[data-auto="snippet-price-current"]') ||
      document.querySelector('[data-auto="price-value"]');
    if (pEl && !isStrikethrough(pEl)) dom.price = textOf(pEl);
    dom.supplier = textOf(document.querySelector('[data-auto="shop-name"]'));
  } else {
    dom.name = textOf(document.querySelector('h1'));
    const pEl =
      document.querySelector('[itemprop="price"]') ||
      document.querySelector('[data-testid*="price"]') ||
      document.querySelector('.product-buy__price');
    if (pEl && !isStrikethrough(pEl)) {
      dom.price = pEl.getAttribute('content') || textOf(pEl);
    }
    const skuEl = document.querySelector('[itemprop="sku"]');
    if (skuEl) {
      dom.article = skuEl.getAttribute('content') || textOf(skuEl);
    }
    const brandEl = document.querySelector('[itemprop="brand"]');
    if (brandEl) {
      dom.brand = brandEl.getAttribute('content') || textOf(brandEl);
    }
  }

  return {
    url: location.href,
    title: document.title || '',
    h1: textOf(document.querySelector('h1')),
    meta: cleanMetaMap(),
    ld: extractLdProduct(),
    dom,
  };
}
