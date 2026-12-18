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
      [/отмен|провал/, 'ОТМЕНЕНО'],
      [/исполн|выполн|заверш|успех/, 'ВЫПОЛНЕНО'],
      [/сбор|заполнен/, 'СБОР ДАННЫХ'],
      [/загруз/, 'ЗАГРУЗКА'],
      [/достав/, 'ДОСТАВКА'],
      [/корректир|доработ/, 'КОРРЕКТИРОВКА'],
      [/соглас/, 'СОГЛАСОВАНИЕ'],
      // «счёт» — только как отдельное слово, чтобы не перехватывать «расчёт».
      [/(?:^|[^а-яa-z])счет/, 'СЧЁТ'],
      [/оплат/, 'ОПЛАТА'],
      [/получ/, 'ПОЛУЧЕНИЕ'],
      [/ожида/, 'ОЖИДАНИЕ'],
      [/подтверд/, 'ПОДТВЕРЖДЕНИЕ'],
      [/создан/, 'СОЗДАНИЕ'],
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
    var segments = 8;
    var norm = String((meta && meta.label) || '')
      .toLowerCase()
      .replace(/ё/g, 'е');
    if (
      /отмен|провал/.test(norm) ||
      meta.code === 'ST-09' ||
      /исполн|выполн|заверш|успех/.test(norm) ||
      meta.code === 'ST-08'
    ) {
      return segments;
    }
    // Ветка отмены — альтернативный исход (ST-08 Исполнен ИЛИ ST-09 Отменён),
    // поэтому в шкалу прогресса из 8 шагов она не добавляется 9-м этапом.
    var activeStages = stageList().filter(function (s) {
      var n = String((s && s.name) || '')
        .toLowerCase()
        .replace(/ё/g, 'е');
      return !/отмен|провал/.test(n);
    });
    var total = Math.max(activeStages.length, 1);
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

  // ── Единая модель действий закупки ──────────────────────────
  // Один источник правды для 3D-дока (scene3d.js) и drawer (view.js):
  // действие = { key, label, icon, tone, disabled, onclick }.
  // Порядок слотов: главное (primary) → сравнение → доработка →
  // отказ → счёт (invoice) → остальное («…»). Тоны — набор drawer:
  // info / approve / rework / reject / stage / stage-quiet.
  var PURCHASE_ACTION_PRIMARY_ORDER = [
    'approve_terms',
    'process_invoice',
    'compare_select',
    'confirm_receipt',
    'mark_delivery_arrived',
    'take_in_work',
    'assign_executor',
    'send_to_work',
    'upload_invoice',
    'fill',
    'correct',
    'manage_delivery',
  ];

  function purchaseActionRank(action, primaryKey) {
    var key = String((action && action.key) || '');
    if (key && key === primaryKey) return 0;
    if (key === 'assign_executor') return 1;
    if (key.indexOf('compare_') === 0) return 1;
    if (key === 'correct') return 2;
    if (key === 'send_to_rework') return 3;
    if (key.indexOf('reject') === 0) return 4;
    if (key.indexOf('invoice') !== -1) return 5;
    return 6;
  }

  function primaryPurchaseActionKey(actions) {
    var list = actions || [];
    for (var i = 0; i < PURCHASE_ACTION_PRIMARY_ORDER.length; i += 1) {
      var key = PURCHASE_ACTION_PRIMARY_ORDER[i];
      var found = list.find(function (action) {
        return action && action.key === key && !action.disabled;
      });
      if (found) return key;
    }
    // Включённых главных нет (например, только disabled-подтверждение
    // получения): главное место всё равно занимает оно — в обоих потребителях.
    for (var j = 0; j < PURCHASE_ACTION_PRIMARY_ORDER.length; j += 1) {
      var anyKey = PURCHASE_ACTION_PRIMARY_ORDER[j];
      var any = list.find(function (action) {
        return action && action.key === anyKey;
      });
      if (any) return anyKey;
    }
    return '';
  }

  function orderPurchaseActions(actions, primaryKey) {
    var pk = primaryKey || primaryPurchaseActionKey(actions);
    return (actions || [])
      .map(function (action, index) {
        return { action: action, index: index };
      })
      .sort(function (a, b) {
        return (
          purchaseActionRank(a.action, pk) - purchaseActionRank(b.action, pk) || a.index - b.index
        );
      })
      .map(function (entry) {
        return entry.action;
      });
  }

  function purchaseActionSlot(action, primaryKey) {
    var key = String((action && action.key) || '');
    if (key && key === primaryKey) return 'main';
    if (key === 'assign_executor') return 'assign';
    if (key.indexOf('compare_') === 0) return 'compare';
    if (key === 'correct') return 'correct';
    if (key === 'send_to_rework') return 'question';
    if (key.indexOf('reject') === 0) return 'reject';
    if (key === 'invoice') return 'invoice';
    if (key === 'manage_delivery') return 'delivery';
    return 'other';
  }

  // Разбивка на инлайн-слоты и «…»: док и drawer берут отсюда один и тот же
  // набор в том же порядке; «Детали» док добавляет сам (drawer — это детали).
  function splitPurchaseActions(actions) {
    var primaryKey = primaryPurchaseActionKey(actions);
    var ordered = orderPurchaseActions(actions, primaryKey);
    var inline = [];
    var used = {};
    function take(slot) {
      var action = ordered.find(function (entry) {
        return !used[entry.key] && purchaseActionSlot(entry, primaryKey) === slot;
      });
      if (action) {
        used[action.key] = 1;
        inline.push(action);
      }
      return action || null;
    }
    take('main');
    take('assign');
    take('compare');
    take('correct');
    take('question');
    take('reject');
    take('invoice');
    take('delivery');
    var overflow = ordered.filter(function (entry) {
      return !used[entry.key];
    });
    return { primaryKey: primaryKey, inline: inline, overflow: overflow, ordered: ordered };
  }

  function purchaseInvoiceUrl(item, stName, canSeeInvoice) {
    if (!item || canSeeInvoice === false) return '';
    if (typeof getFileInfo !== 'function') return '';
    if (typeof actualFields === 'undefined' || !actualFields.fileInvoice) return '';
    if (typeof isSafeHttpUrl !== 'function') return '';
    var info = getFileInfo(item, actualFields.fileInvoice);
    if (!info || !info.url || !isSafeHttpUrl(info.url)) return '';
    var name = String(stName || '');
    var invoiceStage =
      name.indexOf('загрузка') !== -1 ||
      name.indexOf('обработка') !== -1 ||
      name.indexOf('ожидание') !== -1 ||
      name.indexOf('получение') !== -1 ||
      name.indexOf('исполнено') !== -1 ||
      name.indexOf('успех') !== -1;
    return invoiceStage ? String(info.url) : '';
  }

  // Чистый builder (без DOM): флаги/роль/сравнение приходят в ctx от вызывающего.
  function buildPurchaseActions(item, ctx) {
    var context = ctx || {};
    var flags = context.flags || {};
    var role = String(context.role || '');
    var isAdmin = role === 'admin';
    var isEcon = isAdmin || role === 'econ';
    var isMgr = isAdmin || role === 'manager' || !!flags.isSelfAssignedManager;
    var isHead = isAdmin || role === 'head';
    var safeId = parseInt(item && item.id, 10);
    var actions = [];
    function add(key, label, icon, tone, onclick, disabled, title) {
      actions.push({
        key: key,
        label: label,
        icon: icon,
        tone: tone,
        disabled: !!disabled,
        onclick: onclick || '',
        title: title || '',
      });
    }
    if (flags.takeInWork) {
      add(
        'take_in_work',
        'Взять в работу',
        'hand',
        'stage',
        'takePurchaseInWork(' + safeId + ')',
        false,
        'Назначить себя исполнителем и перевести на сбор данных',
      );
    }
    if (flags.assignExecutor) {
      add(
        'assign_executor',
        'Назначить исполнителя',
        'user',
        'info',
        'openExecutorModal(' + safeId + ')',
        false,
        'Выбрать сотрудника отдела для исполнения закупки',
      );
    }
    if (flags.sendToWork) {
      add(
        'send_to_work',
        'В работу',
        'arrow-right',
        'info',
        'openActionModal(' + safeId + ", 'send_to_work')",
      );
    } else if (flags.isDraft) {
      add(
        'finish_draft',
        'Черновик',
        'edit',
        'stage-quiet',
        'openEditModal(' + safeId + ')',
        false,
        'Черновик: продолжите оформление и нажмите «Сохранить» на 3-м шаге, чтобы отправить заявку в работу',
      );
    }
    if (flags.confirmReceipt) {
      add(
        'confirm_receipt',
        'Подтвердить получение',
        'package-check',
        'stage',
        'openActionModal(' + safeId + ", 'confirm_receipt')",
      );
    }
    if (isMgr || isEcon || isHead) {
      if (flags.fillData && !context.dataSent) {
        add('fill', 'Заполнить', 'edit', 'stage-quiet', 'openDataModal(' + safeId + ')');
      }
      if (flags.correctData && !context.dataSent) {
        add(
          'correct',
          'Исправить данные',
          'rotate-ccw',
          'stage-quiet',
          'openDataModal(' + safeId + ')',
        );
      }
      if (flags.compareSuppliers) {
        if (isMgr && context.comparisonRequested) {
          add(
            'compare_edit',
            'Сравнить поставщиков',
            'arrow-down-up',
            'info',
            'openSupplierComparison(' + safeId + ", 'edit')",
          );
        }
        // Просмотр — только строгий econ (не admin-подмена isEcon выше)
        // и только после отправки ему сравнения (status === 'sent').
        if (role === 'econ' && context.comparisonStatus === 'sent') {
          add(
            'compare_view',
            'Просмотреть сравнение',
            'file-text',
            'info',
            'openSupplierComparisonView(' + safeId + ')',
          );
        }
        if (
          isEcon &&
          (context.comparisonStatus === 'sent' || context.comparisonStatus === 'selected')
        ) {
          add(
            'compare_select',
            'Выбрать поставщиков',
            'check',
            'approve',
            'openSupplierComparisonSelection(' + safeId + ')',
          );
        }
      }
      if (flags.uploadInvoice) {
        add(
          'upload_invoice',
          'Загрузить счёт',
          'upload',
          'stage-quiet',
          'openUploadModal(' + safeId + ')',
        );
      }
      if (flags.approveTerms) {
        add(
          'approve_terms',
          'Согласовать',
          'check',
          'approve',
          'openActionModal(' + safeId + ", 'approve_terms')",
        );
        add(
          'send_to_rework',
          'Доработка',
          'rotate-ccw',
          'rework',
          'openActionModal(' + safeId + ", 'send_to_rework')",
        );
        add(
          'reject_terms',
          'Отказ',
          'x',
          'reject',
          'openActionModal(' + safeId + ", 'reject_terms')",
        );
      }
      if (flags.processInvoice) {
        var approved = !!context.invoiceApproved;
        add(
          'process_invoice',
          approved ? 'Подтвердить оплату' : 'Утвердить счёт',
          approved ? 'credit-card' : 'check',
          'approve',
          'openActionModal(' +
            safeId +
            ", '" +
            (approved ? 'confirm_payment' : 'approve_invoice') +
            "')",
        );
        add(
          'reject_invoice',
          'Отклонить счёт',
          'x',
          'reject',
          'openActionModal(' + safeId + ", 'reject_invoice')",
        );
      }
      if (flags.markDeliveryArrived) {
        add(
          'mark_delivery_arrived',
          'Доставка пришла',
          'package-check',
          'stage',
          'markDeliveryArrived(' + safeId + ')',
        );
      }
      if (flags.manageDelivery) {
        add(
          'manage_delivery',
          flags.deliveryAssigned ? 'Изменить доставку' : 'Назначить доставку',
          'truck',
          'stage-quiet',
          'openDeliveryModal(' + safeId + ')',
        );
      }
    }
    if (context.invoiceUrl) {
      var rawInvoiceUrl = String(context.invoiceUrl).trim();
      var invoiceUrlAllowed =
        typeof isSafeHttpUrl === 'function'
          ? isSafeHttpUrl(rawInvoiceUrl)
          : /^https?:\/\//i.test(rawInvoiceUrl);
      if (invoiceUrlAllowed || isFinite(safeId)) {
        var safeUrl = invoiceUrlAllowed ? rawInvoiceUrl.replace(/["'\\<>]/g, '') : '';
        if (isFinite(safeId) || safeUrl) {
          // Просмотр счёта в окне приложения; без id карточки — прежнее открытие ссылки.
          add(
            'invoice',
            'Счёт',
            'receipt',
            'info',
            isFinite(safeId)
              ? 'openInvoicePreview(' + safeId + ')'
              : "window.open('" + safeUrl + "', '_blank', 'noopener')",
          );
        }
      }
    }
    return actions;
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
    buildPurchaseActions: buildPurchaseActions,
    orderPurchaseActions: orderPurchaseActions,
    splitPurchaseActions: splitPurchaseActions,
    purchaseActionSlot: purchaseActionSlot,
    purchaseInvoiceUrl: purchaseInvoiceUrl,
  };

  window.getNovaStageMeta = getNovaStageMeta;
  window.getNovaStageCode = getNovaStageCode;
})();
