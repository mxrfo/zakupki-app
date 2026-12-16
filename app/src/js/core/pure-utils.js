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

  // Порядковый ранг рабочей стадии (1..8) для определения допустимых полей при откате.
  function stageWorkflowRank(stageName, fallbackStagesSorted, stageId) {
    const n = String(stageName || '')
      .toLowerCase()
      .replace(/ё/g, 'е');
    if (n) {
      if (n.includes('создан') || n.includes('новая') || n.includes('начало')) return 1;
      if (n.includes('сбор') || n.includes('заполнен')) return 2;
      if (n.includes('соглас') || n.includes('рассмотр')) return 3;
      if (n.includes('корректир') || n.includes('доработ') || n.includes('правка')) return 4;
      if (n.includes('загруз')) return 5;
      if (n.includes('обработ')) return 6;
      if (n.includes('получ') || n.includes('ожидан') || n.includes('достав')) return 7;
      if (
        n.includes('исполн') ||
        n.includes('выполн') ||
        n.includes('заверш') ||
        n.includes('успех')
      ) {
        return 8;
      }
    }
    if (Array.isArray(fallbackStagesSorted) && stageId != null) {
      const workStages = fallbackStagesSorted.filter((s) => {
        const sn = String((s && s.name) || '')
          .toLowerCase()
          .replace(/ё/g, 'е');
        return !sn.includes('отмен') && !sn.includes('провал');
      });
      const idx = workStages.findIndex((s) => String(s.id) === String(stageId));
      if (idx >= 0) return idx + 1;
    }
    return 0;
  }

  // Логические ключи полей CRM, которые ещё не должны существовать на стадии targetRank.
  function rollbackClearKeysForStage(targetRank) {
    const rank = Number(targetRank) || 0;
    if (rank <= 0) return [];
    const keys = [];
    if (rank <= 6) {
      keys.push('approvedInvoice', 'paymentDate', 'deliveryDate', 'deliveryPlace');
    }
    if (rank <= 5) {
      keys.push('fileInvoice', 'deadlinePay');
    }
    if (rank <= 4) {
      keys.push('approver', 'approvedAmount', 'taskZagruz');
    }
    if (rank <= 2) {
      keys.push('needOtherSuppliers', 'supplierComparison', 'contractConcluded');
    }
    if (rank <= 1) {
      keys.push('taskSbor');
    }
    return keys;
  }

  function clearedCrmFieldValue(def, currentVal) {
    const isMultiple = Boolean((def && def.isMultiple) || Array.isArray(currentVal));
    if (def && def.type === 'boolean') return 'N';
    return isMultiple ? [] : null;
  }

  function buildStageRollbackFields(item, targetStageId, targetStageName, opts) {
    const options = opts || {};
    const af = options.actualFields || {};
    const defs = options.fieldDefs || {};
    const stages = options.spStagesSorted || null;
    const targetRank = stageWorkflowRank(targetStageName, stages, targetStageId);
    const logicalKeys = rollbackClearKeysForStage(targetRank);
    const exclude = options.excludeKeys || {};
    const fields = {};
    if (targetStageId != null) fields.stageId = targetStageId;
    const clearedKeys = [];
    const clearedCodes = [];

    logicalKeys.forEach((logicalKey) => {
      if (exclude[logicalKey]) return;
      const code = af[logicalKey];
      if (!code || !defs[code]) return;
      fields[code] = clearedCrmFieldValue(defs[code], item ? item[code] : undefined);
      clearedKeys.push(logicalKey);
      clearedCodes.push(code);
    });

    return {
      targetRank,
      fields,
      clearedKeys,
      clearedCodes,
      clearApprovedInvoice: targetRank > 0 && targetRank <= 6,
      clearApprovedAmount: targetRank > 0 && targetRank <= 4,
    };
  }

  const api = {
    readJsonStorage,
    parseAmountMinor,
    formatMoneyMinor,
    validateMetadataCache,
    stageWorkflowRank,
    rollbackClearKeysForStage,
    buildStageRollbackFields,
  };
  global.ZakupkiPureUtils = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
