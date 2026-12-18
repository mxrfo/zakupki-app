// js/ui/modals/invoice-preview.js — Просмотр входящего счёта (PDF/изображения) без скачивания.
//
// Файл берётся по urlMachine (REST-ссылка Битрикс24): сначала напрямую из браузера,
// при CORS-блокировке — через Worker (POST /invoice-file). Байты определяются по сигнатуре,
// а не по имени/типу ответа, и показываются из blob: URL. Блокировка принудительного
// скачивания (Content-Disposition: attachment) на стороне Битрикс24 нас не касается.

/* global viewInvoiceFileMeta */

(function () {
  'use strict';

  const OVERLAY_ID = 'modal-invoice-preview';
  const MAX_BYTES = 15 * 1024 * 1024;
  const REQUEST_TIMEOUT_MS = 30000;
  const DEFAULT_WORKER_ORIGINS = [
    'https://zakupki-proxy.artemgvardin1.workers.dev',
    'https://zakupki-proxy.pages.dev',
  ];

  // ---------- чистые функции ----------

  function hasBytes(bytes, signature, offset) {
    const start = offset || 0;
    if (bytes.length < start + signature.length) return false;
    for (let i = 0; i < signature.length; i += 1) {
      if (bytes[start + i] !== signature[i]) return false;
    }
    return true;
  }

  function findPdfHeader(bytes) {
    const limit = Math.min(bytes.length - 4, 1024);
    for (let i = 0; i <= limit; i += 1) {
      if (hasBytes(bytes, [0x25, 0x50, 0x44, 0x46, 0x2d], i)) return true;
    }
    return false;
  }

  /** Определяет тип файла по первым байтам: { kind: 'pdf'|'image'|'other', mime }. */
  function sniffInvoiceFile(input) {
    const bytes = input instanceof Uint8Array ? input : new Uint8Array(input || []);
    if (findPdfHeader(bytes)) return { kind: 'pdf', mime: 'application/pdf' };
    if (hasBytes(bytes, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) {
      return { kind: 'image', mime: 'image/png' };
    }
    if (hasBytes(bytes, [0xff, 0xd8, 0xff])) return { kind: 'image', mime: 'image/jpeg' };
    if (hasBytes(bytes, [0x47, 0x49, 0x46, 0x38])) return { kind: 'image', mime: 'image/gif' };
    if (hasBytes(bytes, [0x52, 0x49, 0x46, 0x46]) && hasBytes(bytes, [0x57, 0x45, 0x42, 0x50], 8)) {
      return { kind: 'image', mime: 'image/webp' };
    }
    if (hasBytes(bytes, [0x42, 0x4d]) && bytes.length > 26 && hasBytes(bytes, [0, 0, 0, 0], 6)) {
      return { kind: 'image', mime: 'image/bmp' };
    }
    return { kind: 'other', mime: 'application/octet-stream' };
  }

  const MIME_EXT = {
    'application/pdf': 'pdf',
    'image/png': 'png',
    'image/jpeg': 'jpg',
    'image/gif': 'gif',
    'image/webp': 'webp',
    'image/bmp': 'bmp',
  };

  /** Имя файла для скачивания: гарантирует расширение, соответствующее содержимому. */
  function invoiceFileName(name, mime) {
    const clean =
      String(name || '')
        .replace(/[\\/:*?"<>|]+/g, '_')
        .trim() || 'Счёт';
    const ext = MIME_EXT[mime];
    if (!ext) return clean;
    if (new RegExp('\\.' + ext + '$', 'i').test(clean)) return clean;
    if (ext === 'jpg' && /\.jpeg$/i.test(clean)) return clean;
    return /\.[A-Za-z0-9]{1,5}$/.test(clean) ? clean : clean + '.' + ext;
  }

  function workerOrigins() {
    const custom = typeof window !== 'undefined' ? window.LINK_PARSER_WORKER_URL : '';
    const list = custom ? [String(custom).replace(/\/+$/, '')] : [];
    DEFAULT_WORKER_ORIGINS.forEach(function (origin) {
      if (list.indexOf(origin) === -1) list.push(origin);
    });
    return list;
  }

  function loadError(message, flags) {
    const error = new Error(message);
    error.authFailed = Boolean(flags && flags.authFailed);
    error.final = Boolean(flags && flags.final);
    return error;
  }

  // ---------- загрузка ----------

  async function timedFetch(url, init) {
    const controller = new AbortController();
    const timer = setTimeout(function () {
      controller.abort();
    }, REQUEST_TIMEOUT_MS);
    try {
      return await fetch(url, Object.assign({}, init, { signal: controller.signal }));
    } finally {
      clearTimeout(timer);
    }
  }

  async function readBounded(res) {
    const declared = Number(res.headers.get('content-length'));
    if (Number.isFinite(declared) && declared > MAX_BYTES) {
      throw loadError('Файл слишком большой для просмотра', { final: true });
    }
    if (
      String(res.headers.get('content-type') || '')
        .toLowerCase()
        .includes('json')
    ) {
      throw loadError('Битрикс24 вернул ошибку вместо файла', { authFailed: true });
    }
    const buffer = await res.arrayBuffer();
    if (buffer.byteLength > MAX_BYTES) {
      throw loadError('Файл слишком большой для просмотра', { final: true });
    }
    return buffer;
  }

  async function fetchViaWorker(urlMachine) {
    let lastError = null;
    const origins = workerOrigins();
    for (let i = 0; i < origins.length; i += 1) {
      try {
        const authHeaders =
          typeof window !== 'undefined' && typeof window.getWorkerAuthHeaders === 'function'
            ? window.getWorkerAuthHeaders()
            : {};
        const reqHeaders = Object.assign({ 'Content-Type': 'application/json' }, authHeaders || {});
        const res = await timedFetch(origins[i] + '/invoice-file', {
          method: 'POST',
          headers: reqHeaders,
          body: JSON.stringify({ url: urlMachine }),
          referrerPolicy: 'no-referrer',
        });
        if (res.ok) return await readBounded(res);
        let message = '';
        try {
          message = (await res.json()).error || '';
        } catch (e) {
          message = '';
        }
        const error = loadError(message || 'Сервис просмотра вернул ошибку ' + res.status, {
          authFailed: res.status === 403,
          final: res.status < 500,
        });
        if (error.final || error.authFailed) throw error;
        lastError = error;
      } catch (e) {
        if (e && (e.final || e.authFailed)) throw e;
        lastError = e;
      }
    }
    throw lastError && lastError.final !== undefined
      ? lastError
      : loadError('Сервис просмотра недоступен. Попробуйте позже или скачайте файл.');
  }

  async function fetchInvoiceBytes(urlMachine) {
    if (!urlMachine || typeof isSafeHttpUrl !== 'function' || !isSafeHttpUrl(urlMachine)) {
      throw loadError('Для этого файла нет ссылки для просмотра', { final: true });
    }
    try {
      const res = await timedFetch(urlMachine, {
        credentials: 'omit',
        referrerPolicy: 'no-referrer',
      });
      if (res.ok) return await readBounded(res);
      if (res.status === 401 || res.status === 403) {
        throw loadError('Доступ к файлу отклонён', { authFailed: true });
      }
    } catch (e) {
      if (e && (e.authFailed || e.final)) throw e;
      // CORS/сеть — пробуем через Worker
    }
    return fetchViaWorker(urlMachine);
  }

  const freshInfoByItem = {};

  function refreshInvoiceInfo(itemId) {
    return new Promise(function (resolve, reject) {
      if (typeof bx24CallWithTimeout !== 'function') {
        reject(loadError('Не удалось обновить ссылку на файл', { final: true }));
        return;
      }
      bx24CallWithTimeout(
        'crm.item.get',
        { entityTypeId: ENTITY_TYPE_ID, id: Number(itemId) },
        function (res, timeoutError) {
          if (timeoutError || !res || res.error()) {
            reject(loadError('Не удалось обновить ссылку на файл', { final: true }));
            return;
          }
          const data = res.data();
          const fresh = data && data.item ? data.item : null;
          resolve(fresh ? getFileInfo(fresh, actualFields.fileInvoice) : null);
        },
      );
    });
  }

  async function loadInvoice(itemId) {
    const item = items.find(function (entry) {
      return String(entry.id) === String(itemId);
    });
    const info = item ? getFileInfo(item, actualFields.fileInvoice) : null;
    if (!info) throw loadError('Счёт не прикреплён', { final: true });

    const source = freshInfoByItem[itemId] || info;
    try {
      return { info: source, buffer: await fetchInvoiceBytes(source.urlMachine) };
    } catch (e) {
      if (!e || !e.authFailed) throw e;
    }
    // Токен в urlMachine короткоживущий — перечитываем карточку и пробуем ещё раз.
    const fresh = await refreshInvoiceInfo(itemId);
    if (!fresh) throw loadError('Счёт не найден в карточке', { final: true });
    freshInfoByItem[itemId] = fresh;
    return { info: fresh, buffer: await fetchInvoiceBytes(fresh.urlMachine) };
  }

  // ---------- интерфейс ----------

  let session = 0;
  let currentBlobUrl = '';

  function el(id) {
    return document.getElementById(id);
  }

  function revokeBlob() {
    if (currentBlobUrl) {
      URL.revokeObjectURL(currentBlobUrl);
      currentBlobUrl = '';
    }
  }

  function setTool(id, href, name) {
    const link = el(id);
    if (!link) return;
    if (href) {
      link.setAttribute('href', href);
      if (name) link.setAttribute('download', name);
      link.hidden = false;
    } else {
      link.removeAttribute('href');
      link.hidden = true;
    }
  }

  function setBody(node) {
    const body = el('invoice-preview-body');
    if (!body) return;
    body.replaceChildren(node);
  }

  function messageBox(className, text) {
    const box = document.createElement('div');
    box.className = 'invoice-preview__state ' + className;
    const p = document.createElement('p');
    p.className = 'invoice-preview__message';
    p.textContent = text;
    box.appendChild(p);
    return box;
  }

  function showLoading() {
    setTool('invoice-preview-newtab', '');
    setTool('invoice-preview-download', '');
    const box = messageBox('is-loading', 'Загружаем счёт…');
    box.setAttribute('role', 'status');
    setBody(box);
  }

  function actionLink(label, href, newTab) {
    const link = document.createElement('a');
    link.className = 'btn';
    link.textContent = label;
    link.href = href;
    if (newTab) {
      link.target = '_blank';
      link.rel = 'noopener noreferrer';
    }
    return link;
  }

  function showError(itemId, info, error) {
    const box = messageBox('is-error', (error && error.message) || 'Не удалось загрузить счёт');
    box.setAttribute('role', 'alert');
    const actions = document.createElement('div');
    actions.className = 'invoice-preview__actions';
    const retry = document.createElement('button');
    retry.type = 'button';
    retry.className = 'btn';
    retry.textContent = 'Повторить';
    retry.addEventListener('click', function () {
      openInvoicePreview(itemId);
    });
    actions.appendChild(retry);
    if (info && info.url && isSafeHttpUrl(info.url)) {
      actions.appendChild(actionLink('Скачать напрямую', info.url, true));
    }
    box.appendChild(actions);
    setBody(box);
  }

  function showLoaded(info, buffer) {
    const kind = sniffInvoiceFile(buffer);
    const meta =
      typeof viewInvoiceFileMeta === 'function' ? viewInvoiceFileMeta(info, info.url) : null;
    const fileName = invoiceFileName(meta ? meta.name : info.name, kind.mime);
    const nameEl = el('invoice-preview-name');
    if (nameEl) nameEl.textContent = fileName;

    currentBlobUrl = URL.createObjectURL(new Blob([buffer], { type: kind.mime }));
    setTool('invoice-preview-download', currentBlobUrl, fileName);

    if (kind.kind === 'pdf') {
      setTool('invoice-preview-newtab', currentBlobUrl);
      const frame = document.createElement('iframe');
      frame.className = 'invoice-preview__frame';
      frame.title = 'Счёт: ' + fileName;
      frame.src = currentBlobUrl;
      setBody(frame);
      return;
    }
    if (kind.kind === 'image') {
      setTool('invoice-preview-newtab', currentBlobUrl);
      const wrap = document.createElement('div');
      wrap.className = 'invoice-preview__image-wrap';
      const img = document.createElement('img');
      img.className = 'invoice-preview__image';
      img.src = currentBlobUrl;
      img.alt = 'Счёт: ' + fileName;
      img.tabIndex = 0;
      img.setAttribute('role', 'button');
      img.setAttribute('aria-label', 'Переключить масштаб: по размеру окна / 100%');
      const toggle = function () {
        wrap.classList.toggle('is-actual');
      };
      img.addEventListener('click', toggle);
      img.addEventListener('keydown', function (event) {
        if (event.key === 'Enter' || event.key === ' ') {
          event.preventDefault();
          toggle();
        }
      });
      wrap.appendChild(img);
      setBody(wrap);
      return;
    }
    setTool('invoice-preview-newtab', '');
    const box = messageBox(
      'is-other',
      'Этот формат нельзя показать в браузере. Скачайте файл, чтобы открыть его.',
    );
    const actions = document.createElement('div');
    actions.className = 'invoice-preview__actions';
    const download = actionLink('Скачать ' + fileName, currentBlobUrl, false);
    download.setAttribute('download', fileName);
    actions.appendChild(download);
    box.appendChild(actions);
    setBody(box);
  }

  function openInvoicePreview(itemId) {
    const overlay = el(OVERLAY_ID);
    if (!overlay) return;
    session += 1;
    const mine = session;
    revokeBlob();

    const titleEl = el('invoice-preview-title');
    if (titleEl) titleEl.textContent = 'Счёт на оплату · Закупка №' + itemId;
    const nameEl = el('invoice-preview-name');
    if (nameEl) nameEl.textContent = '';
    showLoading();
    openModal(OVERLAY_ID);

    let knownInfo = null;
    loadInvoice(itemId)
      .then(function (loaded) {
        knownInfo = loaded.info;
        if (mine !== session) return;
        showLoaded(loaded.info, loaded.buffer);
      })
      .catch(function (error) {
        if (mine !== session) return;
        const item = items.find(function (entry) {
          return String(entry.id) === String(itemId);
        });
        showError(
          itemId,
          knownInfo || (item ? getFileInfo(item, actualFields.fileInvoice) : null),
          error,
        );
      });
  }

  function closeInvoicePreview() {
    if (typeof closeModal === 'function') closeModal(OVERLAY_ID);
  }

  function setupInvoicePreview() {
    // Capture-фаза: у ссылок в карточках есть inline onclick="event.stopPropagation()".
    document.addEventListener(
      'click',
      function (event) {
        const target =
          event.target && event.target.closest
            ? event.target.closest('[data-invoice-preview]')
            : null;
        if (!target) return;
        event.preventDefault();
        event.stopPropagation();
        openInvoicePreview(target.getAttribute('data-invoice-preview'));
      },
      true,
    );

    const overlay = el(OVERLAY_ID);
    if (!overlay) return;
    overlay.addEventListener('click', function (event) {
      if (event.target === overlay) closeInvoicePreview();
    });
    // Закрытие любым способом (кнопка, Esc, фон) освобождает blob и отменяет загрузку.
    if (typeof MutationObserver !== 'undefined') {
      new MutationObserver(function () {
        if (overlay.style.display !== 'flex') {
          session += 1;
          revokeBlob();
          const body = el('invoice-preview-body');
          if (body) body.replaceChildren();
        }
      }).observe(overlay, { attributes: true, attributeFilter: ['style'] });
    }
  }

  if (typeof document !== 'undefined') {
    if (document.readyState === 'loading') {
      document.addEventListener('DOMContentLoaded', setupInvoicePreview);
    } else {
      setupInvoicePreview();
    }
  }

  window.openInvoicePreview = openInvoicePreview;
  window.closeInvoicePreview = closeInvoicePreview;
  window.InvoicePreviewCore = {
    sniffInvoiceFile: sniffInvoiceFile,
    invoiceFileName: invoiceFileName,
    workerOrigins: workerOrigins,
    fetchInvoiceBytes: fetchInvoiceBytes,
    loadInvoice: loadInvoice,
  };
})();
