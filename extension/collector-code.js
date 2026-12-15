(() => {
  'use strict';

  const CODE_RE = /^[A-HJ-NP-Z2-9]{8}$/;

  function normalizeCode(value) {
    if (typeof value !== 'string') return '';
    return value.trim().toUpperCase();
  }

  function isValidCode(value) {
    return CODE_RE.test(normalizeCode(value));
  }

  function readCodeFromLocation() {
    try {
      const url = new URL(window.location.href);
      const fromQuery = url.searchParams.get('code');
      if (fromQuery) return fromQuery;

      const hash = url.hash ? url.hash.replace(/^#/, '') : '';
      if (!hash) return '';
      const hashParams = new URLSearchParams(hash);
      const fromHash = hashParams.get('code');
      if (fromHash) return fromHash;

      // Support plain "#ABCD2345" style as a fallback.
      if (!hash.includes('=')) return hash;
      return '';
    } catch (_e) {
      return '';
    }
  }

  function markInstalled() {
    try {
      document.documentElement.dataset.zakupkiExtension = 'installed';
    } catch (_e) {
      // ignore
    }
    try {
      window.dispatchEvent(new CustomEvent('zakupki-extension-ready'));
    } catch (_e) {
      // ignore
    }
  }

  async function init() {
    const raw = readCodeFromLocation();
    const code = normalizeCode(raw);
    const valid = isValidCode(code);

    // Always mark installed on supported worker pages so /extension can detect presence.
    markInstalled();

    // If no valid code, do not clear an existing saved code.
    if (!valid) return;

    try {
      await chrome.storage.local.set({ relayCode: code });
    } catch (_e) {
      // Storage failure is silent here; popup shows honest status when opened.
    }
  }

  void init();
})();
