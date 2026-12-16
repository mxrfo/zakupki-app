(function (global) {
  'use strict';

  function readJsonStorage(storage, key, fallback, validator) {
    try {
      const raw = storage && storage.getItem(key);
      if (!raw) return fallback;
      const value = JSON.parse(raw);
      if (validator && !validator(value)) return fallback;
      return value;
    } catch (error) {
      try {
        if (storage) storage.removeItem(key);
      } catch (cleanupError) {}
      return fallback;
    }
  }

  function parseAmountMinor(value) {
    if (value === undefined || value === null || (Array.isArray(value) && value.length === 0)) {
      return '';
    }
    if (Array.isArray(value)) value = value[0];
    if (typeof value === 'number') {
      if (!Number.isFinite(value)) return '';
      return Math.round(value * 100);
    }
    let text = String(value).trim().replace(/\s/g, '');
    if (!text) return '';
    text = text.replace(/RUB|₽/gi, '');
    if (/[a-zA-Z]/.test(text)) return '';
    const comma = text.lastIndexOf(',');
    const dot = text.lastIndexOf('.');
    if (comma !== -1 && dot !== -1) {
      text = comma > dot ? text.replace(/\./g, '').replace(',', '.') : text.replace(/,/g, '');
    } else if (comma !== -1) {
      text = text.replace(',', '.');
    }
    text = text.replace(/[^\d.-]/g, '');
    if (!/^-?\d+(?:\.\d{1,2})?$/.test(text)) return '';
    const amount = Number(text);
    if (!Number.isFinite(amount)) return '';
    return Math.round(amount * 100);
  }

  function formatMoneyMinor(minor, options) {
    const fallback = options && options.fallback ? options.fallback : '0 ₽';
    if (!Number.isFinite(Number(minor))) return fallback;
    const safeMinor = Math.round(Number(minor));
    return (
      (safeMinor / 100).toLocaleString('ru-RU', {
        minimumFractionDigits: 0,
        maximumFractionDigits: 2,
      }) + ' ₽'
    );
  }

  function validateMetadataCache(value) {
    if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
    if (!Array.isArray(value.spStagesSorted)) return false;
    if (!value.fieldDefs || typeof value.fieldDefs !== 'object' || Array.isArray(value.fieldDefs))
      return false;
    if (!value.spStages || typeof value.spStages !== 'object' || Array.isArray(value.spStages))
      return false;
    if (!Array.isArray(value.departments)) return false;
    if (!Array.isArray(value.allUsers)) return false;
    if (!value.userNames || typeof value.userNames !== 'object' || Array.isArray(value.userNames))
      return false;
    if (!value.userDepts || typeof value.userDepts !== 'object' || Array.isArray(value.userDepts))
      return false;
    return true;
  }

  const api = {
    readJsonStorage,
    parseAmountMinor,
    formatMoneyMinor,
    validateMetadataCache,
  };
  global.ZakupkiPureUtils = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
