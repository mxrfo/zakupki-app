/* ============================================================
   data.js — адаптер портальных данных для визуального слоя Nova.
   Никаких демо-данных: только реальные items/spStages/settings.
   ============================================================ */

var novaStageFilter = '';

(function () {
  'use strict';

  // Презентационные слоты: порядок, цвет, короткая метка.
  var SLOTS = [
    { code: 'ST-01', color: '#B0B2B5', text: '#141414', shortName: 'СОЗДАНИЕ' },
    { code: 'ST-02', color: '#FFE100', text: '#141414', shortName: 'СБОР ДАННЫХ' },
    { code: 'ST-03', color: '#00B2FF', text: '#141414', shortName: 'СОГЛАСОВАНИЕ' },
    { code: 'ST-04', color: '#FF6D00', text: '#141414', shortName: 'ДОРАБОТКА' },
    { code: 'ST-05', color: '#FF2E8A', text: '#FFFFFF', shortName: 'СЧЁТ И ОПЛАТА' },
    { code: 'ST-06', color: '#4B00FF', text: '#FFFFFF', shortName: 'ОПЛАТА' },
    { code: 'ST-07', color: '#B2E627', text: '#141414', shortName: 'ДОСТАВКА' },
    { code: 'ST-08', color: '#00D900', text: '#141414', shortName: 'ВЫПОЛНЕНО' },
    { code: 'ST-09', color: '#FF0000', text: '#FFFFFF', shortName: 'ОТМЕНЕНО' },
  ];

  function stageList() {
    var list = [];
    if (
      typeof spStagesSorted !== 'undefined' &&
      Array.isArray(spStagesSorted) &&
      spStagesSorted.length
    ) {
      list = spStagesSorted.slice();
    } else if (typeof spStages === 'object' && spStages) {
      list = Object.keys(spStages).map(function (id, i) {
        var s = spStages[id] || {};
        return { id: id, name: s.name || id, sort: i, color: s.color };
      });
    }
    return list
      .filter(function (s) {
        return s && s.id;
      })
      .sort(function (a, b) {
        return (Number(a.sort) || 0) - (Number(b.sort) || 0);
      });
  }

  function stageInfo(stageId) {
    if (typeof spStages === 'object' && spStages && spStages[stageId]) return spStages[stageId];
    return null;
  }

  function stageIndex(stageId) {
    var list = stageList();
    var idx = list.findIndex(function (s) {
      return String(s.id) === String(stageId);
    });
    return idx < 0 ? 0 : idx;
  }

  function slotForIndex(index) {
    return SLOTS[Math.max(0, Math.min(SLOTS.length - 1, index))];
  }

  function customColor(stageId) {
    var map = (typeof settings === 'object' && settings && settings.stageColors) || {};
    var value = map[String(stageId)];
    return /^#[0-9a-f]{3}(?:[0-9a-f]{3})?$/i.test(String(value || '')) ? value : '';
  }

  // Короткое обозначение реальной стадии для OLED: ключевые слова — в приоритете,
  // иначе реальное имя с обрезкой (плашка в сцене дополнительно режет по ширине).
  function screenStageShortName(label) {
    var raw = String(label || '')
      .replace(/\s+/g, ' ')
      .trim();
    var normalized = raw.toLowerCase().replace(/ё/g, 'е');
    var rules = [
      [/счет/, 'СЧЁТ'],
      [/загруз/, 'ЗАГРУЗКА'],
      [/соглас/, 'СОГЛАСОВАНИЕ'],
      [/достав/, 'ДОСТАВКА'],
      [/создан/, 'СОЗДАНИЕ'],
      [/корректир/, 'КОРРЕКТИРОВКА'],
      [/ожида/, 'ОЖИДАНИЕ'],
      [/получ/, 'ПОЛУЧЕНИЕ'],
      [/оплат/, 'ОПЛАТА'],
    ];
    for (var i = 0; i < rules.length; i += 1) {
      if (rules[i][0].test(normalized)) return rules[i][1];
    }
    return raw.toUpperCase().slice(0, 18);
  }

  function metaForStage(stageId) {
    var idx = stageIndex(stageId);
    var slot = slotForIndex(idx);
    var info = stageInfo(stageId);
    var crmColor =
      info && /^#[0-9a-f]{3}(?:[0-9a-f]{3})?$/i.test(String(info.color || '')) ? info.color : '';
    var color = customColor(stageId) || slot.color;
    var label =
      (info && info.name) ||
      (typeof spStages === 'object' && spStages[stageId] && spStages[stageId].name) ||
      'Стадия';
    return {
      code: slot.code,
      slot: idx + 1,
      order: idx + 1,
      label: String(label),
      shortName: screenStageShortName(label),
      shortLabel: String(label).toUpperCase().slice(0, 26),
      color: color,
      crmColor: crmColor,
      text: slot.text,
    };
  }

  function getNovaStageMeta(item) {
    if (!item) return metaForStage(null);
    return metaForStage(item.stageId);
  }

  function getNovaStageCode(item) {
    return getNovaStageMeta(item).code;
  }

  function getStageProgress(item) {
    var meta = getNovaStageMeta(item);
    var total = Math.max(stageList().length, 1);
    var segments = 8;
    var filled = Math.round((meta.order / total) * segments);
    return Math.max(1, Math.min(segments, filled));
  }

  function isPurchaseOverdue(item, now) {
    if (!item || !actualFields || !actualFields.deadlineZakup) return false;
    var raw = item[actualFields.deadlineZakup];
    if (!raw) return false;
    var ms = new Date(raw).getTime();
    if (isNaN(ms)) return false;
    var meta = getNovaStageMeta(item);
    var stage = stageInfo(item.stageId);
    var name = String((stage && stage.name) || '').toLowerCase();
    if (
      name.indexOf('отмен') !== -1 ||
      name.indexOf('выполн') !== -1 ||
      name.indexOf('успех') !== -1
    )
      return false;
    return ms < (now || Date.now());
  }

  function stageFilterSwatches() {
    return stageList().map(function (s, i) {
      var meta = metaForStage(s.id);
      return {
        stageId: s.id,
        code: meta.code,
        label: meta.label,
        color: meta.color,
        text: meta.text,
        index: i,
      };
    });
  }

  function stageByCode(code) {
    var found = null;
    stageList().some(function (s) {
      if (metaForStage(s.id).code === code) {
        found = s;
        return true;
      }
      return false;
    });
    return found;
  }

  function activeStageLabel() {
    if (!novaStageFilter) return '';
    var stage = stageByCode(novaStageFilter);
    if (!stage) return novaStageFilter;
    var meta = metaForStage(stage.id);
    return meta.code + ' (' + meta.label + ')';
  }

  window.NovaData = {
    slots: SLOTS,
    stageList: stageList,
    stageInfo: stageInfo,
    metaForStage: metaForStage,
    stageFilterSwatches: stageFilterSwatches,
    stageByCode: stageByCode,
    activeStageLabel: activeStageLabel,
    getStageProgress: getStageProgress,
    isPurchaseOverdue: isPurchaseOverdue,
    getNovaStageMeta: getNovaStageMeta,
    getNovaStageCode: getNovaStageCode,
    screenStageShortName: screenStageShortName,
  };

  window.getNovaStageMeta = getNovaStageMeta;
  window.getNovaStageCode = getNovaStageCode;
})();
