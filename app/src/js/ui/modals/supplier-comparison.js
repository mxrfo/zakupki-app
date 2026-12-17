(function (global) {
  'use strict';

  const MODAL_ID = 'modal-supplier-comparison';
  const FIELD_LABELS = {
    supplier: 'Поставщик',
    name: 'Наименование',
    purpose: 'Цель',
    price: 'Цена с НДС',
    qty: 'Кол-во',
    link: 'Ссылка',
    contractConcluded: 'Договор',
  };
  const TEXT_FIELDS = ['name', 'purpose', 'price', 'qty', 'link', 'supplier', 'contractConcluded'];
  const EDITOR_FIELDS = ['supplier', 'name', 'price', 'qty', 'link', 'contractConcluded'];
  const MODAL_TABS = [
    { key: 'positions', label: 'По позициям' },
    { key: 'suppliers', label: 'По поставщикам' },
  ];
  const SUPPLIER_PALETTE = [
    '#003594',
    '#0891b2',
    '#ea580c',
    '#7c3aed',
    '#475569',
    '#db2777',
    '#2563eb',
    '#0f766e',
  ];
  const FOOTER_LABELS = {
    cancel: 'Отмена',
    save: 'Сохранить',
    send: 'Отправить данные',
  };
  const SECTION_FILTERS = [
    { key: 'all', label: 'Все' },
    { key: 'attention', label: 'Требуют внимания' },
    { key: 'unselected', label: 'Без выбора' },
    { key: 'contract', label: 'С договором' },
  ];
  const DEFAULT_SECTION_FILTER = 'all';

  let activeId = null;
  let activeMode = 'edit';
  let activeComparison = null;
  let openedComparisonRaw = '';
  let operationInProgress = false;
  let validationErrors = [];
  let offerSequence = 0;
  let activeSectionFilter = DEFAULT_SECTION_FILTER;
  let activeSearchQuery = '';
  let activeViewLayout = 'cards';
  let activeModalTab = 'positions';
  let activePositionIndex = 0;
  let denseMode = false;
  let selectionViewLayout = 'matrix';
  let selectionModalTab = 'positions';
  let selectionPositionIndex = 0;
  let selectionFilter = DEFAULT_SECTION_FILTER;
  let selectionSearchQuery = '';
  let comparisonReturnFocus = null;

  const state = {
    get items() {
      return typeof items !== 'undefined' ? items : global.items;
    },
    get actualFields() {
      return typeof actualFields !== 'undefined' ? actualFields : global.actualFields;
    },
    get fieldDefs() {
      return typeof fieldDefs !== 'undefined' ? fieldDefs : global.fieldDefs;
    },
    get spStages() {
      return typeof spStages !== 'undefined' ? spStages : global.spStages;
    },
    get currentUser() {
      return typeof currentUser !== 'undefined' ? currentUser : global.currentUser;
    },
    get currentRole() {
      return typeof currentRole !== 'undefined' ? currentRole : global.currentRole;
    },
    get ENTITY_TYPE_ID() {
      return typeof ENTITY_TYPE_ID !== 'undefined' ? ENTITY_TYPE_ID : global.ENTITY_TYPE_ID;
    },
  };

  function model() {
    return global.SupplierComparison;
  }

  function clean(value) {
    if (typeof global.cleanText === 'function') return global.cleanText(value || '');
    return String(value || '')
      .replace(/<[^>]*>/g, '')
      .replace(/\s+/g, ' ')
      .trim();
  }

  function clone(value) {
    return JSON.parse(JSON.stringify(value || {}));
  }

  function makeElement(tag, className, text) {
    const element = document.createElement(tag);
    if (className) element.className = className;
    if (text !== undefined) element.textContent = text;
    return element;
  }

  function formatComparisonTotal(value) {
    if (typeof value !== 'number' || !Number.isFinite(value)) return '—';
    return (
      value
        .toLocaleString('ru-RU', {
          minimumFractionDigits: 0,
          maximumFractionDigits: 2,
        })
        .replace(/[\u00a0\u202f]/g, ' ') + ' ₽'
    );
  }

  function formatComparisonPercent(value) {
    if (typeof value !== 'number' || !Number.isFinite(value)) return '—';
    const rounded = Math.round(value * 10) / 10;
    return (
      rounded
        .toLocaleString('ru-RU', { maximumFractionDigits: 1 })
        .replace(/[\u00a0\u202f]/g, ' ') + '%'
    );
  }

  function pluralizeRu(count, forms) {
    const value = Math.abs(Number(count) || 0) % 100;
    const last = value % 10;
    const [one = '', few = one, many = few] = Array.isArray(forms) ? forms : [];
    if (value > 10 && value < 20) return many;
    if (last === 1) return one;
    if (last >= 2 && last <= 4) return few;
    return many;
  }

  function positionsCountText(count) {
    const value = Number(count) || 0;
    return `${value} ${pluralizeRu(value, ['позиция', 'позиции', 'позиций'])}`;
  }

  function selectionCounterText(selected, positions) {
    return `Подтвердить выбор · ${Number(selected) || 0}/${Number(positions) || 0}`;
  }

  function offerDisplayName(offer) {
    const label = String((offer && (offer.supplier || offer.name)) || '').trim();
    return label || 'вариант';
  }

  function inputAriaLabel(fieldLabel, offer) {
    return `${fieldLabel} — ${offerDisplayName(offer)}`;
  }

  function contractLabel(concluded) {
    return concluded ? 'Договор заключён' : 'Договор не заключён';
  }

  function comparisonAmount(value) {
    return model().parseComparisonAmount(value);
  }

  function isEmptyAmount(value) {
    return value === '' || value === null || value === undefined;
  }

  function chartInvalidReason(offer) {
    if (!offer || typeof offer !== 'object') return 'Нет данных варианта';
    const price = comparisonAmount(offer.price);
    const qty = comparisonAmount(offer.qty);
    if (price === null) return 'Нет цены';
    if (!Number.isFinite(price)) return 'Некорректная цена';
    if (price < 0) return 'Цена < 0';
    if (qty === null) return 'Нет количества';
    if (!Number.isFinite(qty)) return 'Некорректное количество';
    if (qty <= 0) return 'Кол-во ≤ 0';
    if (!Number.isFinite(price * qty)) return 'Некорректный итог';
    return '';
  }

  function fieldInvalidReason(offer, field) {
    if (!offer || typeof offer !== 'object') return '';
    if (field === 'price') {
      const price = comparisonAmount(offer.price);
      if (price === null) return 'Нет цены';
      if (!Number.isFinite(price)) return 'Некорректная цена';
      if (price < 0) return 'Цена < 0';
      return '';
    }
    if (field === 'qty') {
      const qty = comparisonAmount(offer.qty);
      if (qty === null) return 'Нет количества';
      if (!Number.isFinite(qty)) return 'Некорректное количество';
      if (qty <= 0) return 'Кол-во ≤ 0';
      return '';
    }
    return '';
  }

  // Черновик без цены и количества не считается ошибкой до первого ввода.
  function draftInvalidReason(offer) {
    if (!offer || typeof offer !== 'object') return '';
    if (isEmptyAmount(offer.price) && isEmptyAmount(offer.qty)) return '';
    return chartInvalidReason(offer);
  }

  function computeDelta(total, minimum) {
    if (!Number.isFinite(total) || !Number.isFinite(minimum)) return null;
    const amount = Number(total) - Number(minimum);
    const percent = minimum > 0 ? (amount / minimum) * 100 : null;
    return { amount, percent };
  }

  function deltaText(total, minimum) {
    const delta = computeDelta(total, minimum);
    if (!delta) return '—';
    if (delta.amount === 0) return 'минимум';
    const sign = delta.amount > 0 ? '+' : '-';
    const amountText = `${sign}${formatComparisonTotal(Math.abs(delta.amount))}`;
    if (delta.percent === null || !Number.isFinite(delta.percent)) return amountText;
    return `${amountText} (${sign}${formatComparisonPercent(Math.abs(delta.percent))})`;
  }

  function scaleForTotal(total, max) {
    if (!Number.isFinite(total) || !Number.isFinite(max) || max <= 0) return 0;
    return Math.max(0, Math.min(1, Number(total) / max));
  }

  function compareChartRows(a, b) {
    const aValid = !!(a && a.valid === true);
    const bValid = !!(b && b.valid === true);
    if (aValid !== bValid) return aValid ? -1 : 1;
    if (aValid && bValid) {
      const byTotal = Number(a.total) - Number(b.total);
      if (byTotal !== 0) return byTotal;
    }
    const aLabel = String((a && a.label) || '');
    const bLabel = String((b && b.label) || '');
    const byLabel = aLabel.localeCompare(bLabel, 'ru', { sensitivity: 'base', numeric: true });
    if (byLabel !== 0) return byLabel;
    return String((a && a.offerId) || '').localeCompare(String((b && b.offerId) || ''), 'ru');
  }

  function sortChartRows(rows) {
    return (Array.isArray(rows) ? rows.slice() : []).sort(compareChartRows);
  }

  function buildChartRows(offers, selectedOfferId) {
    const list = (Array.isArray(offers) ? offers : []).map((offer) => {
      const total = model().offerTotal(offer);
      const valid = total !== null && Number.isFinite(total);
      return {
        offerId: String((offer && offer.id) || ''),
        label: String((offer && (offer.supplier || offer.name)) || 'Вариант'),
        total,
        valid,
        selected: selectedOfferId != null && String(offer && offer.id) === String(selectedOfferId),
        contractConcluded: !!(offer && offer.contractConcluded === true),
        invalidReason: valid ? '' : chartInvalidReason(offer),
      };
    });
    const validTotals = list.filter((row) => row.valid).map((row) => Number(row.total));
    const minimum = validTotals.length ? Math.min(...validTotals) : null;
    list.forEach((row) => {
      row.minimum = row.valid && minimum !== null && Number(row.total) === minimum;
      row.samePrice =
        row.valid && validTotals.filter((total) => total === Number(row.total)).length > 1;
      row.onlyOption = list.length === 1;
    });
    return sortChartRows(list);
  }

  function verdictText(rows, selectedOfferId) {
    const list = Array.isArray(rows) ? rows : [];
    if (!list.length) return 'Нет вариантов для сравнения';
    const valid = list.filter((row) => row.valid);
    if (!valid.length) return 'Все варианты некорректны';
    const minimum = Math.min(...valid.map((row) => Number(row.total)));
    const selected =
      selectedOfferId == null
        ? null
        : list.find((row) => String(row.offerId) === String(selectedOfferId));
    if (selected && !selected.valid) {
      return `Выбранный вариант некорректен: ${selected.invalidReason || 'ошибка данных'}`;
    }
    if (selected) {
      if (selected.minimum || Number(selected.total) === minimum) return 'Выбран минимум';
      return `${deltaText(Number(selected.total), minimum)} к минимуму`;
    }
    const labels = list
      .filter((row) => row.minimum)
      .map((row) => row.label)
      .join(', ');
    return `Минимум: ${labels} — ${formatComparisonTotal(minimum)}`;
  }

  function coverageSummary(rows) {
    const list = Array.isArray(rows) ? rows : [];
    const counts = new Map();
    list.forEach((row) => {
      if (row.valid) return;
      const reason = row.invalidReason || 'Некорректный вариант';
      counts.set(reason, (counts.get(reason) || 0) + 1);
    });
    const reasons = [];
    counts.forEach((count, reason) => {
      reasons.push(count > 1 ? `${reason} × ${count}` : reason);
    });
    const valid = list.filter((row) => row.valid).length;
    return { valid, total: list.length, text: `${valid} из ${list.length}`, reasons };
  }

  function summaryForComparison(comparison, selections) {
    const groups = comparison && Array.isArray(comparison.items) ? comparison.items : [];
    const chosen = Array.isArray(selections) ? selections : [];
    let selected = 0;
    let correct = 0;
    let sumChosen = 0;
    let sumMinimum = 0;
    let sumMaximum = 0;
    groups.forEach((group) => {
      const selection = chosen.find(
        (entry) => Number(entry.sourceIndex) === Number(group.sourceIndex),
      );
      const rows = buildChartRows(group.offers, selection ? selection.offerId : null);
      const valid = rows.filter((row) => row.valid);
      if (valid.length) {
        correct += 1;
        const totals = valid.map((row) => Number(row.total));
        sumMinimum += Math.min(...totals);
        sumMaximum += Math.max(...totals);
      }
      const selectedRow = rows.find((row) => row.selected && row.valid);
      if (selectedRow) {
        selected += 1;
        sumChosen += Number(selectedRow.total);
      }
    });
    const potential = selected > 0 ? Math.max(0, sumChosen - sumMinimum) : 0;
    return {
      positions: groups.length,
      correct,
      selected,
      sumChosen,
      sumMinimum,
      sumMaximum,
      potential,
      savings: potential,
      text: `Выбрано ${selected} из ${groups.length}`,
    };
  }

  const SUMMARY_MODES = ['edit', 'select', 'view'];

  function normalizeSummaryMode(mode) {
    return SUMMARY_MODES.includes(mode) ? mode : 'select';
  }

  function summaryKpis(summary, mode) {
    const info = summary || {};
    const normalized = normalizeSummaryMode(mode);
    const positions = Number(info.positions) || 0;
    const selected = Number(info.selected) || 0;
    const correct = Number(info.correct) || 0;
    const money = (value) => formatComparisonTotal(value || 0);
    const kpis = [];
    if (normalized === 'edit') {
      kpis.push({ key: 'correct', label: 'Корректных', value: `${correct}/${positions}` });
      kpis.push({ key: 'sum', label: 'Сумма', value: money(info.sumChosen) });
      kpis.push({ key: 'minimum', label: 'Минимум', value: money(info.sumMinimum) });
      kpis.push({ key: 'savings', label: 'Экономия', value: money(info.savings) });
      return kpis;
    }
    if (normalized === 'select') {
      kpis.push({ key: 'selected', label: 'Выбрано', value: `${selected}/${positions}` });
      kpis.push({ key: 'sum', label: 'Сумма', value: money(info.sumChosen) });
      kpis.push({ key: 'minimum', label: 'Минимум', value: money(info.sumMinimum) });
      kpis.push({ key: 'savings', label: 'Экономия', value: money(info.savings) });
      return kpis;
    }
    kpis.push({ key: 'sum', label: 'Сумма', value: money(info.sumChosen) });
    kpis.push({ key: 'minimum', label: 'Минимум', value: money(info.sumMinimum) });
    return kpis;
  }

  function kpiText(summary, mode) {
    return summaryKpis(summary, mode)
      .map((kpi) => `${kpi.label}: ${kpi.value}`)
      .join(' · ');
  }

  function buildComparisonSections(comparison, selections) {
    const groups = comparison && Array.isArray(comparison.items) ? comparison.items : [];
    const chosen = Array.isArray(selections) ? selections : [];
    return groups.map((group, index) => {
      const selection = chosen.find(
        (entry) => Number(entry.sourceIndex) === Number(group.sourceIndex),
      );
      const selectedOfferId = selection ? selection.offerId : null;
      const offers = Array.isArray(group.offers) ? group.offers : [];
      const rows = buildChartRows(offers, selectedOfferId);
      const validRows = rows.filter((row) => row.valid);
      const totals = validRows.map((row) => Number(row.total));
      return {
        index,
        sourceIndex: Number(group.sourceIndex),
        heading: `Позиция ${index + 1}`,
        title: group.sourceName || 'Без названия',
        offers,
        rows,
        selectionId: selectedOfferId == null ? '' : String(selectedOfferId),
        minimum: totals.length ? Math.min(...totals) : null,
        maximum: totals.length ? Math.max(...totals) : 0,
        validCount: validRows.length,
        hasValid: validRows.length > 0,
        qty: offers.length ? offers[0].qty : '',
      };
    });
  }

  function sectionHasContract(section) {
    const rows = section && Array.isArray(section.rows) ? section.rows : [];
    return rows.some((row) => row && row.contractConcluded === true);
  }

  function sectionHasSelection(section) {
    return !!(section && section.selectionId);
  }

  function sectionNeedsAttention(section) {
    if (!section) return false;
    if (!section.hasValid) return true;
    const rows = Array.isArray(section.rows) ? section.rows : [];
    if (rows.some((row) => !row.valid)) return true;
    if (section.selectionId) {
      const selected = rows.find((row) => String(row.offerId) === String(section.selectionId));
      if (!selected || !selected.valid) return true;
    }
    return false;
  }

  function normalizeSectionFilter(filter) {
    return SECTION_FILTERS.some((entry) => entry.key === filter) ? filter : 'all';
  }

  function sectionMatchesFilter(section, filter) {
    switch (normalizeSectionFilter(filter)) {
      case 'attention':
        return sectionNeedsAttention(section);
      case 'unselected':
        return !sectionHasSelection(section);
      case 'contract':
        return sectionHasContract(section);
      default:
        return true;
    }
  }

  function filterComparisonSections(sections, filter) {
    const list = Array.isArray(sections) ? sections : [];
    return list.filter((section) => sectionMatchesFilter(section, filter));
  }

  function filterCounts(sections) {
    const list = Array.isArray(sections) ? sections : [];
    const counts = {};
    SECTION_FILTERS.forEach(({ key }) => {
      counts[key] = list.filter((section) => sectionMatchesFilter(section, key)).length;
    });
    return counts;
  }

  function materializeSelections(comparison, selections) {
    const groups = comparison && Array.isArray(comparison.items) ? comparison.items : [];
    const chosen = Array.isArray(selections) ? selections : [];
    const output = [];
    groups.forEach((group) => {
      const offers = Array.isArray(group.offers) ? group.offers : [];
      const sourceIndex = Number(group.sourceIndex);
      const existing = chosen.find((entry) => Number(entry.sourceIndex) === sourceIndex);
      if (existing) {
        const match = offers.find(
          (offer) => String(offer.id) === String(existing.offerId) && isValidChosenOffer(offer),
        );
        if (match) {
          output.push({ sourceIndex, offerId: String(match.id) });
          return;
        }
      }
      const cheapest = cheapestValidOffer(offers);
      if (cheapest) output.push({ sourceIndex, offerId: String(cheapest.id) });
    });
    return output;
  }

  function countInvalidOffers(comparison) {
    const groups = comparison && Array.isArray(comparison.items) ? comparison.items : [];
    let count = 0;
    groups.forEach((group) => {
      const offers = Array.isArray(group.offers) ? group.offers : [];
      offers.forEach((offer) => {
        if (draftInvalidReason(offer)) count += 1;
      });
    });
    return count;
  }

  function actionState(mode, summary, options) {
    const info = summary || {};
    const opts = options || {};
    const normalized = normalizeSummaryMode(mode);
    const positions = Number(info.positions) || 0;
    const selected = Number(info.selected) || 0;
    const correct = Number(info.correct) || 0;
    const inProgress = opts.inProgress === true;
    if (normalized === 'view') {
      return { action: 'close', label: 'Закрыть', disabled: false, reason: '' };
    }
    if (normalized === 'select') {
      const complete = positions > 0 && selected >= positions;
      let reason = '';
      if (!positions) reason = 'Нет позиций для выбора';
      else if (!complete)
        reason = `Выберите поставщика для всех позиций: ${selected} из ${positions}`;
      else if (inProgress) reason = 'Операция уже выполняется';
      return {
        action: 'confirm',
        label: selectionCounterText(selected, positions),
        disabled: !complete || inProgress,
        reason,
      };
    }
    const invalidOffers = Number(opts.invalidOffers) || 0;
    let reason = '';
    if (!positions) reason = 'Нет позиций для отправки';
    else if (correct < positions)
      reason = `Есть позиции без корректного варианта: ${correct} из ${positions}`;
    else if (invalidOffers > 0) reason = `Исправьте некорректные варианты: ${invalidOffers}`;
    else if (inProgress) reason = 'Операция уже выполняется';
    return {
      action: 'send',
      label: 'Отправить экономисту',
      disabled: reason !== '' || inProgress,
      reason,
    };
  }

  function summaryText(summary) {
    const info = summary || {};
    const parts = [`Выбрано ${info.selected || 0} из ${info.positions || 0}`];
    if (info.selected) parts.push(`Сумма: ${formatComparisonTotal(info.sumChosen)}`);
    if (info.potential > 0) parts.push(`Экономия: ${formatComparisonTotal(info.potential)}`);
    else if (!info.selected && info.positions) {
      parts.push(`Минимум: ${formatComparisonTotal(info.sumMinimum)}`);
    }
    return parts.join(' · ');
  }

  function makeInput(field, type, value, readOnly, sourceIndex, offerId, ariaLabel) {
    const input = document.createElement('input');
    input.type = type;
    input.value = value == null ? '' : String(value);
    input.disabled = readOnly;
    input.dataset.scField = field;
    input.dataset.sourceIndex = String(sourceIndex);
    input.dataset.offerId = offerId;
    input.setAttribute('aria-label', ariaLabel);
    if (type === 'checkbox') {
      input.checked = value === true;
      input.value = '';
      input.removeAttribute('value');
    }
    if (field === 'price' || field === 'qty') input.inputMode = 'decimal';
    return input;
  }

  function renderSupplierComparisonTable(comparison, options) {
    const opts = options || {};
    return renderComparisonSections(comparison, {
      mode: opts.readOnly ? 'view' : 'edit',
      readOnly: opts.readOnly === true,
      selections: opts.selections || [],
      charts: false,
      editor: true,
      selectControl: false,
    });
  }

  function renderSupplierComparisonCharts(comparison, selectedOffers) {
    const fragment = document.createDocumentFragment();
    const validation = model().readSupplierComparison(comparison);
    if (!validation.ok) {
      fragment.appendChild(makeElement('p', 'sc-validation', validation.error));
      return fragment;
    }
    const sections = buildComparisonSections(comparison, selectedOffers);
    if (!sections.length) {
      fragment.appendChild(makeElement('p', 'sc-empty', 'Нет данных для графика'));
      return fragment;
    }
    const items = comparison && Array.isArray(comparison.items) ? comparison.items : [];
    sections.forEach((sectionModel) => {
      fragment.appendChild(
        renderChartSection(
          items[sectionModel.index],
          sectionModel.index,
          sectionModel.selectionId || null,
        ),
      );
    });
    return fragment;
  }

  function fillGroupMeta(meta, sectionModel) {
    if (!meta) return;
    meta.replaceChildren();
    if (sectionModel.hasValid) {
      meta.appendChild(
        makeElement('span', 'sc-badge sc-badge--best', `Вариантов: ${sectionModel.validCount}`),
      );
    } else {
      meta.appendChild(makeElement('span', 'sc-badge sc-badge--invalid', 'Нет корректных'));
    }
  }

  function renderGroupHeading(sectionModel) {
    const heading = makeElement('div', 'sc-group__heading');
    const titleWrap = makeElement('h3', 'sc-group__title');
    const headerBar = makeElement('div', 'sc-group__header-bar');
    headerBar.dataset.sourceIndex = String(sectionModel.sourceIndex);
    headerBar.appendChild(makeElement('span', 'sc-group__index', sectionModel.heading));
    headerBar.appendChild(makeElement('strong', 'sc-group__name', sectionModel.title));
    if (sectionModel.qty !== '' && sectionModel.qty != null) {
      headerBar.appendChild(makeElement('span', 'sc-group__qty', `× ${sectionModel.qty}`));
    }
    const validRows = (sectionModel.rows || []).filter((entry) => entry.valid);
    const chosen = validRows.find((entry) => entry.selected);
    const minRow = validRows.find((entry) => entry.minimum);
    let summaryHint = '';
    if (chosen) {
      summaryHint = `${chosen.label} · ${formatComparisonTotal(chosen.total)}`;
    } else if (minRow) {
      summaryHint = `Мин: ${minRow.label} · ${formatComparisonTotal(minRow.total)}`;
    }
    if (summaryHint) {
      headerBar.appendChild(makeElement('span', 'sc-group__summary', summaryHint));
    }

    const meta = makeElement('span', 'sc-group__meta');
    meta.dataset.scGroupMeta = '';
    fillGroupMeta(meta, sectionModel);
    headerBar.appendChild(meta);
    titleWrap.appendChild(headerBar);
    heading.appendChild(titleWrap);
    return heading;
  }

  function renderOfferCard(offer, group, options) {
    const opts = options || {};
    const readOnly = opts.readOnly === true;
    const sourceIndex = String(group.sourceIndex);
    const offerId = String(offer.id || '');
    const safeOfferId = offerId.replace(/[^A-Za-z0-9_-]/g, '-');
    const card = makeElement('article', 'sc-offer');
    card.dataset.scOffer = '';
    card.dataset.sourceIndex = sourceIndex;
    card.dataset.offerId = offerId;
    card.dataset.offerLabel = String(offer.supplier || offer.name || '');
    if (draftInvalidReason(offer)) card.classList.add('is-invalid');

    const groupTotals = (Array.isArray(group.offers) ? group.offers : [])
      .map((entry) => model().offerTotal(entry))
      .filter((value) => value !== null && Number.isFinite(value));
    const groupMinimum = groupTotals.length ? Math.min(...groupTotals) : null;
    const totalValue = model().offerTotal(offer);

    const noteId = `sc-note-${sourceIndex}-${safeOfferId}`;
    const head = makeElement('header', 'sc-offer__head');
    head.appendChild(
      makeElement('span', 'sc-offer__label', offer.supplier || offer.name || 'Вариант'),
    );
    const headRight = makeElement('div', 'sc-offer__head-right');
    const total = makeElement('div', 'sc-total-cell');
    total.dataset.scTotal = '';
    total.appendChild(
      makeElement('span', 'sc-total-cell__value', formatComparisonTotal(totalValue)),
    );
    const delta = makeElement(
      'span',
      'sc-total-cell__delta',
      totalValue !== null ? deltaText(totalValue, groupMinimum) : '',
    );
    if (totalValue !== null && groupMinimum !== null && totalValue === groupMinimum) {
      delta.classList.add('sc-total-cell__delta--min');
    }
    total.appendChild(delta);
    const note = makeElement('span', 'sc-total-cell__note', draftInvalidReason(offer));
    note.id = noteId;
    total.appendChild(note);
    headRight.appendChild(total);
    if (!readOnly) {
      const removeButton = makeElement('button', 'btn btn-sm sc-remove', 'Удалить');
      removeButton.type = 'button';
      removeButton.dataset.scRemove = '';
      removeButton.dataset.sourceIndex = sourceIndex;
      removeButton.dataset.offerId = offerId;
      headRight.appendChild(removeButton);
    }
    head.appendChild(headRight);
    card.appendChild(head);

    const fields = makeElement('div', 'sc-offer__fields');
    EDITOR_FIELDS.forEach((field) => {
      const fieldWrap = makeElement('div', `sc-offer__field sc-offer__field--${field}`);
      fieldWrap.dataset.label = FIELD_LABELS[field];
      const inputId = `sc-field-${sourceIndex}-${safeOfferId}-${field}`;
      const label = makeElement('label', 'sc-offer__field-label', FIELD_LABELS[field]);
      label.htmlFor = inputId;
      const type = field === 'contractConcluded' ? 'checkbox' : field === 'link' ? 'url' : 'text';
      const ariaTitle = field === 'contractConcluded' ? 'Договор заключён' : FIELD_LABELS[field];
      const input = makeInput(
        field,
        type,
        field === 'contractConcluded' ? offer.contractConcluded === true : offer[field],
        readOnly,
        group.sourceIndex,
        offerId,
        inputAriaLabel(ariaTitle, offer),
      );
      input.id = inputId;
      if (field === 'price' || field === 'qty') {
        input.classList.add('sc-input--num');
        input.inputMode = 'decimal';
        input.setAttribute('aria-describedby', noteId);
        if (fieldInvalidReason(offer, field)) input.setAttribute('aria-invalid', 'true');
      }
      if (field === 'contractConcluded') {
        fieldWrap.classList.add('sc-offer__field--check');
        fieldWrap.appendChild(input);
        fieldWrap.appendChild(label);
      } else if (field === 'price' || field === 'qty') {
        fieldWrap.appendChild(label);
        const unitWrap = makeElement('div', 'unit-input');
        unitWrap.appendChild(input);
        unitWrap.appendChild(makeElement('span', 'unit', field === 'price' ? '₽' : 'шт.'));
        fieldWrap.appendChild(unitWrap);
      } else {
        fieldWrap.appendChild(label);
        fieldWrap.appendChild(input);
      }
      fields.appendChild(fieldWrap);
    });
    card.appendChild(fields);
    return card;
  }

  function renderOfferEditor(group, options) {
    const opts = options || {};
    const readOnly = opts.readOnly === true;
    const block = makeElement('div', 'sc-offers');
    const offers = Array.isArray(group.offers) ? group.offers : [];
    if (!offers.length) {
      block.appendChild(makeElement('p', 'sc-empty', 'Нет вариантов'));
    } else {
      offers.forEach((offer) => block.appendChild(renderOfferCard(offer, group, { readOnly })));
    }
    if (!readOnly) {
      const addButton = makeElement('button', 'btn btn-sm sc-add', '+ Добавить вариант');
      addButton.type = 'button';
      addButton.dataset.scAdd = '';
      addButton.dataset.sourceIndex = String(group.sourceIndex);
      block.appendChild(addButton);
    }
    return block;
  }

  function renderSelectionControl(sectionModel) {
    const wrap = makeElement('div', 'sc-select');
    const offers = sectionModel.offers;
    if (!offers.length) {
      wrap.appendChild(makeElement('span', 'sc-badge sc-badge--invalid', 'Нет вариантов'));
      return wrap;
    }
    const select = document.createElement('select');
    select.dataset.scSelectGroup = String(sectionModel.sourceIndex);
    select.setAttribute('aria-label', `Поставщик для позиции ${sectionModel.index + 1}`);
    const placeholder = makeElement('option', '', 'Нет корректных вариантов');
    placeholder.value = '';
    select.appendChild(placeholder);
    offers.forEach((offer) => {
      const option = makeElement('option', '', optionLabel(offer));
      option.value = String(offer.id || '');
      option.disabled = !isValidChosenOffer(offer);
      option.selected = sectionModel.selectionId === option.value;
      select.appendChild(option);
    });
    if (!sectionModel.selectionId) placeholder.selected = true;
    wrap.appendChild(select);
    return wrap;
  }

  function renderComparisonSection(group, sectionModel, options) {
    const opts = options || {};
    const section = makeElement('section', 'sc-group');
    section.dataset.sourceIndex = String(sectionModel.sourceIndex);
    section.dataset.scHasValid = sectionModel.hasValid ? '1' : '0';
    section.dataset.scNeedsAttention = sectionNeedsAttention(sectionModel) ? '1' : '0';
    section.dataset.scSelected = sectionHasSelection(sectionModel) ? '1' : '0';
    section.dataset.scContract = sectionHasContract(sectionModel) ? '1' : '0';
    section.appendChild(renderGroupHeading(sectionModel));

    const groupBody = makeElement('div', 'sc-group__body');
    groupBody.id = `sc-group-body-${sectionModel.sourceIndex}`;

    if (opts.charts !== false) {
      groupBody.appendChild(
        renderChartSection(group, sectionModel.index, sectionModel.selectionId || null, {
          selectable: opts.selectControl === true,
        }),
      );
    }
    if (opts.selectControl === true) groupBody.appendChild(renderSelectionControl(sectionModel));
    if (opts.editor === true) {
      groupBody.appendChild(renderOfferEditor(group, { readOnly: opts.readOnly === true }));
    }
    section.appendChild(groupBody);
    return section;
  }

  function renderComparisonSections(comparison, options) {
    const opts = options || {};
    const fragment = document.createDocumentFragment();
    const validation = model().readSupplierComparison(comparison);
    if (!validation.ok) {
      fragment.appendChild(makeElement('p', 'sc-validation', validation.error));
      return fragment;
    }
    const sections = buildComparisonSections(comparison, opts.selections || []);
    if (!sections.length) {
      fragment.appendChild(makeElement('p', 'sc-empty', 'Нет позиций для сравнения'));
      return fragment;
    }
    const items = comparison && Array.isArray(comparison.items) ? comparison.items : [];
    sections.forEach((sectionModel) => {
      fragment.appendChild(
        renderComparisonSection(items[sectionModel.index], sectionModel, {
          charts: opts.charts !== false,
          editor: opts.editor === true,
          selectControl: opts.selectControl === true,
          readOnly: opts.readOnly === true,
        }),
      );
    });
    return fragment;
  }

  function matchesSectionSearch(sectionModel, query) {
    const q = clean(query).toLowerCase();
    if (!q) return true;
    if (!sectionModel || typeof sectionModel !== 'object') return false;
    if (
      String(sectionModel.title || '')
        .toLowerCase()
        .includes(q)
    )
      return true;
    if (
      String(sectionModel.heading || '')
        .toLowerCase()
        .includes(q)
    )
      return true;
    return (Array.isArray(sectionModel.offers) ? sectionModel.offers : []).some(
      (offer) =>
        String((offer && offer.supplier) || '')
          .toLowerCase()
          .includes(q) ||
        String((offer && offer.name) || '')
          .toLowerCase()
          .includes(q),
    );
  }

  function buildSupplierSummaryRows(sections) {
    const list = Array.isArray(sections) ? sections : [];
    const bySupplier = new Map();
    list.forEach((sec) => {
      if (!sec) return;
      const rows = Array.isArray(sec.rows) ? sec.rows : [];
      const seenInSec = new Map();
      rows.forEach((row, idx) => {
        if (!row || !row.valid) return;
        const offer = Array.isArray(sec.offers)
          ? sec.offers.find((entry) => String((entry && entry.id) || '') === String(row.offerId))
          : null;
        const supplier = clean((offer && offer.supplier) || row.label) || 'Без поставщика';
        const prev = seenInSec.get(supplier);
        if (!prev || Number(row.total) < Number(prev.row.total)) {
          seenInSec.set(supplier, { row, idx });
        }
      });
      seenInSec.forEach(({ row }, supplier) => {
        if (!bySupplier.has(supplier)) {
          bySupplier.set(supplier, {
            supplier,
            total: 0,
            covered: 0,
            totalPositions: list.length,
            minCount: 0,
            selectedCount: 0,
            contractCount: 0,
            bestOffers: [],
          });
        }
        const entry = bySupplier.get(supplier);
        entry.covered += 1;
        entry.total += Number(row.total) || 0;
        if (row.minimum) entry.minCount += 1;
        if (row.selected) entry.selectedCount += 1;
        if (row.contractConcluded) entry.contractCount += 1;
        entry.bestOffers.push({ sourceIndex: sec.sourceIndex, offerId: row.offerId });
      });
    });
    return Array.from(bySupplier.values()).sort((a, b) => {
      if (b.minCount !== a.minCount) return b.minCount - a.minCount;
      if (b.covered !== a.covered) return b.covered - a.covered;
      if (a.total !== b.total) return a.total - b.total;
      return a.supplier.localeCompare(b.supplier, 'ru');
    });
  }

  function renderSectionToolbar(sections, options) {
    const opts = options || {};
    const list = Array.isArray(sections) ? sections : [];
    const filterValue = normalizeSectionFilter(
      opts.filter !== undefined ? opts.filter : activeSectionFilter,
    );
    const searchValue = opts.search !== undefined ? String(opts.search) : activeSearchQuery;
    const layoutValue = opts.layout || activeViewLayout;

    const toolbar = makeElement('div', 'sc-toolbar');
    const left = makeElement('div', 'sc-toolbar__left');

    const filters = makeElement('div', 'sc-filters');
    filters.setAttribute('role', 'group');
    filters.setAttribute('aria-label', `Фильтр позиций: ${positionsCountText(list.length)}`);
    const counts = filterCounts(list);
    SECTION_FILTERS.forEach(({ key, label }) => {
      const button = makeElement('button', 'sc-filter');
      button.type = 'button';
      button.dataset.scFilter = key;
      button.setAttribute('aria-pressed', String(filterValue === key));
      if (filterValue === key) button.classList.add('is-active');
      button.appendChild(makeElement('span', 'sc-filter__label', label));
      button.appendChild(makeElement('span', 'sc-filter__count', String(counts[key])));
      filters.appendChild(button);
    });
    left.appendChild(filters);

    const search = document.createElement('input');
    search.type = 'search';
    search.className = 'sc-search';
    search.placeholder = 'Поиск позиции или поставщика…';
    search.value = searchValue;
    search.dataset.scSearch = '';
    search.setAttribute('aria-label', 'Поиск по позиции или поставщику');
    left.appendChild(search);

    toolbar.appendChild(left);

    const actions = makeElement('div', 'sc-toolbar__actions');
    if (opts.batchMin === true && list.some((sec) => sec.hasValid)) {
      const minBtn = makeElement('button', 'sc-batch-min', 'Минимум везде');
      minBtn.type = 'button';
      minBtn.dataset.scBatchMin = '';
      actions.appendChild(minBtn);
    }

    const viewSwitch = makeElement('div', 'sc-view-switch');
    viewSwitch.setAttribute('role', 'group');
    viewSwitch.setAttribute('aria-label', 'Вид сравнения');
    [
      { key: 'matrix', label: 'Матрица' },
      { key: 'cards', label: 'Позиции' },
    ].forEach(({ key, label }) => {
      const btn = makeElement('button', 'sc-view-btn', label);
      btn.type = 'button';
      btn.dataset.scLayout = key;
      btn.setAttribute('aria-pressed', String(layoutValue === key));
      viewSwitch.appendChild(btn);
    });
    actions.appendChild(viewSwitch);

    if (layoutValue !== 'matrix') {
      const nav = makeElement('div', 'position-nav sc-pos-nav');
      nav.dataset.scPosNav = '';
      nav.setAttribute('aria-label', 'Навигация по позициям');
      nav.hidden = list.length < 2;

      const prevBtn = makeElement('button', 'position-nav__btn', '‹');
      prevBtn.type = 'button';
      prevBtn.dataset.scPosStep = '-1';
      prevBtn.setAttribute('aria-label', 'Предыдущая позиция');
      nav.appendChild(prevBtn);

      const labelEl = makeElement(
        'span',
        'position-nav__label',
        list.length ? `1 / ${list.length}` : '0 / 0',
      );
      labelEl.dataset.scPosLabel = '';
      nav.appendChild(labelEl);

      const nextBtn = makeElement('button', 'position-nav__btn', '›');
      nextBtn.type = 'button';
      nextBtn.dataset.scPosStep = '1';
      nextBtn.setAttribute('aria-label', 'Следующая позиция');
      nav.appendChild(nextBtn);

      actions.appendChild(nav);
    }

    toolbar.appendChild(actions);
    return toolbar;
  }

  function applySectionFilter(root, options) {
    if (!root) return { index: 0, total: 0 };
    const opts = options || {};
    const key = normalizeSectionFilter(
      opts.filter !== undefined ? opts.filter : activeSectionFilter,
    );
    const query = clean(opts.search !== undefined ? opts.search : activeSearchQuery).toLowerCase();
    const groups = Array.from(root.querySelectorAll('.sc-group'));
    const matching = [];
    groups.forEach((group) => {
      let match = true;
      if (key === 'attention') match = group.dataset.scNeedsAttention === '1';
      else if (key === 'unselected') match = group.dataset.scSelected !== '1';
      else if (key === 'contract') match = group.dataset.scContract === '1';
      if (match && query) {
        const text = String(group.textContent || '').toLowerCase();
        match = text.includes(query);
      }
      if (match) matching.push(group);
    });

    const requested = Number.isInteger(opts.positionIndex) ? opts.positionIndex : 0;
    const clampedIndex = matching.length
      ? Math.max(0, Math.min(requested, matching.length - 1))
      : 0;
    const activeGroup = matching[clampedIndex] || null;

    groups.forEach((group) => {
      group.hidden = group !== activeGroup;
      const bodyEl = group.querySelector('.sc-group__body');
      if (bodyEl) bodyEl.hidden = false;
    });

    const navHost = opts.navHost || root.parentElement;
    if (navHost) {
      const nav = navHost.querySelector('[data-sc-pos-nav]');
      if (nav) {
        nav.hidden = matching.length < 2;
        const labelEl = nav.querySelector('[data-sc-pos-label]');
        if (labelEl) {
          labelEl.textContent = matching.length
            ? `${clampedIndex + 1} / ${matching.length}`
            : '0 / 0';
        }
      }
    }

    let empty = root.querySelector('.sc-filter-empty');
    if (groups.length && !matching.length) {
      if (!empty) {
        empty = makeElement('p', 'sc-empty sc-filter-empty', 'Нет позиций по выбранному фильтру');
        root.appendChild(empty);
      }
    } else if (empty) {
      empty.remove();
    }
    return { index: clampedIndex, total: matching.length };
  }

  function offerBadges(row) {
    if (!row || typeof row !== 'object') return [];
    const badges = [];
    if (row.minimum) badges.push({ modifier: 'sc-badge--best', text: 'Минимум' });
    if (row.selected) badges.push({ modifier: 'sc-badge--selected', text: 'Выбрано' });
    return badges.slice(0, 2);
  }

  function renderContractBadge(concluded) {
    const wrap = makeElement(
      'span',
      'sc-contract ' + (concluded ? 'sc-contract--yes' : 'sc-contract--no'),
    );
    const icon = makeElement('span', 'sc-contract__icon', concluded ? '✓' : '–');
    icon.setAttribute('aria-hidden', 'true');
    wrap.appendChild(icon);
    wrap.appendChild(makeElement('span', 'sc-contract__text', contractLabel(concluded)));
    return wrap;
  }

  function renderIssueBadge(row) {
    if (!row || row.valid) return null;
    const issue = makeElement('span', 'sc-issue');
    const icon = makeElement('span', 'sc-issue__icon', '⚠');
    icon.setAttribute('aria-hidden', 'true');
    issue.appendChild(icon);
    issue.appendChild(
      makeElement('span', 'sc-issue__text', row.invalidReason || 'Некорректные данные'),
    );
    return issue;
  }

  function fillChartTags(container, row) {
    if (!container) return;
    container.replaceChildren();
    offerBadges(row).forEach((badge) => {
      container.appendChild(makeElement('span', `sc-badge ${badge.modifier}`, badge.text));
    });
    if (row && row.contractConcluded === true) {
      const badge = makeElement('span', 'sc-contract sc-contract--yes', '✓ Договор');
      badge.title = contractLabel(true);
      container.appendChild(badge);
    }
  }

  function fillChartMeta(container, row) {
    if (!container) return;
    container.replaceChildren();
    const issue = renderIssueBadge(row);
    if (issue) container.appendChild(issue);
  }

  function renderChartRow(row, minimum, max, rank, options) {
    const opts = options || {};
    const selectable = opts.selectable === true && row.valid;
    const rowEl = makeElement('div', 'sc-chart-row', '');
    rowEl.dataset.scChartRow = '';
    rowEl.dataset.offerId = row.offerId;
    if (selectable) {
      rowEl.dataset.scChartSelectable = '1';
      rowEl.setAttribute('role', 'button');
      rowEl.tabIndex = 0;
      rowEl.setAttribute('aria-pressed', String(!!row.selected));
    }
    if (row.minimum) rowEl.classList.add('sc-chart-row--min');
    if (row.selected) rowEl.classList.add('sc-chart-row--selected');
    if (!row.valid) rowEl.classList.add('sc-chart-row--invalid');
    if (row.valid && Number(row.total) === 0) rowEl.classList.add('sc-chart-row--zero');
    if (row.onlyOption) rowEl.classList.add('sc-chart-row--single');

    const label = makeElement('div', 'sc-chart-row__label', '');
    label.title = row.label;
    label.appendChild(
      makeElement('span', 'sc-chart-row__rank', row.valid && rank > 0 ? `${rank}.` : '!'),
    );
    label.appendChild(makeElement('span', 'sc-chart-row__name', row.label));
    const tags = makeElement('span', 'sc-chart-row__tags', '');
    fillChartTags(tags, row);
    if (tags.childNodes.length) label.appendChild(tags);

    const bar = makeElement('div', 'sc-chart-bar', '');
    bar.setAttribute('aria-hidden', 'true');
    const fill = makeElement('div', 'sc-chart-fill', '');
    if (row.minimum) fill.classList.add('sc-chart-fill--min');
    if (row.selected) fill.classList.add('sc-chart-fill--selected');
    if (!row.valid) fill.classList.add('sc-chart-fill--invalid');
    fill.style.setProperty('--sc-scale', String(row.valid ? scaleForTotal(row.total, max) : 0));
    bar.appendChild(fill);
    if (row.valid && max > 0 && minimum !== null) {
      const minMark = makeElement('span', 'sc-chart-bar__min', '');
      minMark.style.setProperty('--sc-min-scale', String(scaleForTotal(minimum, max)));
      bar.appendChild(minMark);
    }

    const value = makeElement(
      'span',
      'sc-chart-row__value',
      row.valid ? formatComparisonTotal(row.total) : '—',
    );
    const delta = makeElement('span', 'sc-chart-row__delta', deltaText(row.total, minimum));
    if (row.minimum) delta.classList.add('sc-chart-row__delta--min');
    if (!row.valid) delta.classList.add('sc-chart-row__delta--muted');

    const meta = makeElement('div', 'sc-chart-row__meta');
    fillChartMeta(meta, row);

    rowEl.appendChild(label);
    rowEl.appendChild(bar);
    rowEl.appendChild(value);
    rowEl.appendChild(delta);
    rowEl.appendChild(meta);
    return rowEl;
  }

  function renderChartCoverage(rows) {
    const coverage = coverageSummary(rows);
    if (coverage.valid >= coverage.total && !coverage.reasons.length) {
      return null;
    }
    const wrap = makeElement('div', 'sc-coverage');
    wrap.appendChild(makeElement('span', 'sc-coverage__value', `Корректных: ${coverage.text}`));
    if (coverage.reasons.length) {
      wrap.appendChild(makeElement('p', 'sc-coverage__reasons', coverage.reasons.join(' · ')));
    }
    return wrap;
  }

  function renderSupplierSummaryChart(sections, overviewId, options) {
    const opts = options || {};
    const supRows = buildSupplierSummaryRows(sections);
    if (supRows.length < 2) return null;
    const maxTotal = Math.max(...supRows.map((entry) => Number(entry.total) || 0), 0);
    if (maxTotal <= 0) return null;

    const fullCov = supRows.filter((entry) => entry.covered === entry.totalPositions);
    const bestOverallTotal = fullCov.length
      ? Math.min(...fullCov.map((entry) => Number(entry.total)))
      : null;

    const wrap = makeElement('section', 'sc-suppliers');
    if (overviewId) wrap.id = overviewId;
    const head = makeElement('div', 'sc-suppliers__head');
    head.appendChild(makeElement('h4', 'sc-suppliers__title', 'Сводка по поставщикам'));
    head.appendChild(
      makeElement('span', 'sc-suppliers__hint', 'Сумма, покрытие позиций и число минимальных цен'),
    );
    wrap.appendChild(head);

    const list = makeElement('div', 'sc-suppliers__list');
    supRows.forEach((entry) => {
      const isBestOverall =
        bestOverallTotal !== null &&
        entry.covered === entry.totalPositions &&
        Number(entry.total) === bestOverallTotal;
      const row = makeElement('div', 'sc-sup-row');
      if (isBestOverall) row.classList.add('sc-sup-row--best');

      const nameEl = makeElement('div', 'sc-sup-row__name');
      const labelEl = makeElement('span', 'sc-sup-row__label', entry.supplier);
      labelEl.title = entry.supplier;
      nameEl.appendChild(labelEl);
      if (entry.contractCount > 0) {
        nameEl.appendChild(makeElement('span', 'sc-contract sc-contract--yes', '✓'));
      }
      row.appendChild(nameEl);

      const bar = makeElement('div', 'sc-sup-row__bar');
      bar.setAttribute('aria-hidden', 'true');
      const fill = makeElement('div', 'sc-sup-row__fill');
      fill.style.setProperty('--sc-scale', String(scaleForTotal(entry.total, maxTotal)));
      bar.appendChild(fill);
      row.appendChild(bar);

      const stats = makeElement('div', 'sc-sup-row__stats');
      stats.appendChild(makeElement('strong', '', formatComparisonTotal(entry.total)));
      stats.appendChild(
        makeElement('span', 'sc-sup-row__cov', `${entry.covered}/${entry.totalPositions} поз.`),
      );
      if (entry.minCount > 0) {
        stats.appendChild(makeElement('span', 'sc-sup-row__wins', `★ ${entry.minCount} мин.`));
      }
      row.appendChild(stats);

      if (opts.selectable === true && entry.covered > 0) {
        const pickBtn = makeElement('button', 'sc-sup-pick', `Выбрать (${entry.covered})`);
        pickBtn.type = 'button';
        pickBtn.dataset.scPickSupplier = entry.supplier;
        row.appendChild(pickBtn);
      }

      list.appendChild(row);
    });
    wrap.appendChild(list);
    return wrap;
  }

  const SVG_NS = 'http://www.w3.org/2000/svg';

  function createSvgEl(tag, attrs, text) {
    const el = document.createElementNS(SVG_NS, tag);
    if (attrs) {
      Object.keys(attrs).forEach((key) => {
        if (attrs[key] !== undefined && attrs[key] !== null) {
          el.setAttribute(key, String(attrs[key]));
        }
      });
    }
    if (text !== undefined && text !== null) el.textContent = String(text);
    return el;
  }

  function formatCompactMoney(value) {
    const num = Number(value);
    if (!Number.isFinite(num)) return '0';
    const abs = Math.abs(num);
    if (abs >= 1000000) {
      const m = Math.round((num / 1000000) * 10) / 10;
      return `${String(m).replace('.', ',')} млн`;
    }
    if (abs >= 10000) {
      const k = Math.round(num / 1000);
      return `${k} тыс.`;
    }
    return Math.round(num).toLocaleString('ru-RU');
  }

  function truncateLabel(text, maxLen) {
    const chars = Array.from(String(text || ''));
    if (chars.length <= maxLen) return chars.join('');
    return `${chars.slice(0, Math.max(1, maxLen - 1)).join('')}…`;
  }

  function normalizeModalTab(tab) {
    return tab === 'suppliers' ? 'suppliers' : 'positions';
  }

  function renderModalTabs(activeTabKey, positionsCount, suppliersCount) {
    const current = normalizeModalTab(activeTabKey);
    const bar = makeElement('div', 'sc-tabs');
    bar.setAttribute('role', 'tablist');
    bar.setAttribute('aria-label', 'Режим сравнения');
    const counts = { positions: positionsCount, suppliers: suppliersCount };
    MODAL_TABS.forEach(({ key, label }) => {
      const isActive = current === key;
      const btn = makeElement('button', 'sc-tab');
      btn.type = 'button';
      btn.setAttribute('role', 'tab');
      btn.setAttribute('aria-selected', String(isActive));
      btn.dataset.scTab = key;
      if (isActive) btn.classList.add('is-active');
      btn.appendChild(makeElement('span', 'sc-tab__label', label));
      btn.appendChild(makeElement('span', 'sc-tab__count', String(counts[key] || 0)));
      bar.appendChild(btn);
    });
    return bar;
  }

  function buildSupplierAnalytics(sections) {
    const list = Array.isArray(sections) ? sections : [];
    const baseRows = buildSupplierSummaryRows(list);
    const fullCov = baseRows.filter(
      (entry) => entry.totalPositions > 0 && entry.covered === entry.totalPositions,
    );
    const bestOverallTotal = fullCov.length
      ? Math.min(...fullCov.map((entry) => Number(entry.total) || 0))
      : baseRows.length
        ? Math.min(...baseRows.map((entry) => Number(entry.total) || 0))
        : null;
    const minBasket = baseRows.length
      ? Math.min(...baseRows.map((entry) => Number(entry.total) || 0))
      : 0;
    const maxBasket = baseRows.length
      ? Math.max(...baseRows.map((entry) => Number(entry.total) || 0))
      : 0;
    const totalWins = baseRows.reduce((acc, entry) => acc + (Number(entry.minCount) || 0), 0);

    // Карта «поставщик -> средняя наценка к минимуму по покрытым позициям»
    const markupAcc = new Map();
    list.forEach((sec) => {
      if (!sec || !Number.isFinite(sec.minimum) || sec.minimum <= 0) return;
      const rows = Array.isArray(sec.rows) ? sec.rows : [];
      const bestBySup = new Map();
      rows.forEach((row) => {
        if (!row || !row.valid) return;
        const offer = Array.isArray(sec.offers)
          ? sec.offers.find((entry) => String((entry && entry.id) || '') === String(row.offerId))
          : null;
        const supplier = clean((offer && offer.supplier) || row.label) || 'Без поставщика';
        const prev = bestBySup.get(supplier);
        if (prev === undefined || Number(row.total) < prev) {
          bestBySup.set(supplier, Number(row.total));
        }
      });
      bestBySup.forEach((total, supplier) => {
        const pct = ((total - sec.minimum) / sec.minimum) * 100;
        const item = markupAcc.get(supplier) || { sum: 0, count: 0 };
        item.sum += pct;
        item.count += 1;
        markupAcc.set(supplier, item);
      });
    });

    const colorBySupplier = new Map();
    let paletteCursor = 1;
    const suppliers = baseRows.map((entry) => {
      const isBestOverall =
        bestOverallTotal !== null &&
        Number(entry.total) === bestOverallTotal &&
        (fullCov.length ? entry.covered === entry.totalPositions : true);
      let color = SUPPLIER_PALETTE[0];
      if (!isBestOverall) {
        color = SUPPLIER_PALETTE[paletteCursor % SUPPLIER_PALETTE.length];
        paletteCursor += 1;
      }
      colorBySupplier.set(entry.supplier, color);
      const delta = computeDelta(entry.total, minBasket);
      const markup = markupAcc.get(entry.supplier);
      return Object.assign({}, entry, {
        color,
        isBestOverall,
        coveragePct: entry.totalPositions
          ? Math.round((entry.covered / entry.totalPositions) * 100)
          : 0,
        winSharePct: totalWins > 0 ? Math.round((entry.minCount / totalWins) * 100) : 0,
        deltaFromMin: delta ? delta.amount : 0,
        deltaPctFromMin: delta ? delta.percent : null,
        avgMarkupPct:
          markup && markup.count ? Math.round((markup.sum / markup.count) * 10) / 10 : 0,
      });
    });

    const positionSpreads = list
      .filter((sec) => sec && sec.hasValid && Number.isFinite(sec.minimum))
      .map((sec) => {
        const rows = (Array.isArray(sec.rows) ? sec.rows : []).filter((r) => r && r.valid);
        const points = rows.map((row) => {
          const offer = Array.isArray(sec.offers)
            ? sec.offers.find((entry) => String((entry && entry.id) || '') === String(row.offerId))
            : null;
          const supplier = clean((offer && offer.supplier) || row.label) || 'Без поставщика';
          return {
            supplier,
            color: colorBySupplier.get(supplier) || '#475569',
            total: Number(row.total) || 0,
            minimum: row.minimum === true,
            selected: row.selected === true,
            deltaText: deltaText(row.total, sec.minimum),
          };
        });
        const min = Number(sec.minimum) || 0;
        const max = Number(sec.maximum) || min;
        const spread = Math.max(0, max - min);
        const spreadPct = min > 0 ? Math.round((spread / min) * 1000) / 10 : null;
        return {
          sourceIndex: sec.sourceIndex,
          heading: sec.heading,
          sourceName: sec.sourceName || sec.heading,
          qty: sec.qty || '',
          min,
          max,
          spread,
          spreadPct,
          points,
        };
      });

    const bestSupplier = suppliers.find((s) => s.isBestOverall) || suppliers[0] || null;
    const basketSpread = Math.max(0, maxBasket - minBasket);
    const basketSpreadPct =
      minBasket > 0 ? Math.round((basketSpread / minBasket) * 1000) / 10 : null;

    return {
      suppliers,
      totalPositions: list.length,
      fullCoverageCount: fullCov.length,
      contractSuppliersCount: suppliers.filter((s) => s.contractCount > 0).length,
      bestSupplier,
      minBasket,
      maxBasket,
      basketSpread,
      basketSpreadPct,
      totalWins,
      positionSpreads,
    };
  }

  function renderBasketSvgChart(analytics) {
    const card = makeElement('article', 'sc-chart-card');
    const head = makeElement('div', 'sc-chart-card__head');
    head.appendChild(makeElement('h4', 'sc-chart-card__title', 'Стоимость корзины по поставщикам'));
    head.appendChild(
      makeElement(
        'span',
        'sc-chart-card__sub',
        analytics.suppliers.length > 1
          ? `Пунктир — минимум ${formatComparisonTotal(analytics.minBasket)}`
          : 'Итоговая сумма предложений',
      ),
    );
    card.appendChild(head);

    const list = analytics.suppliers;
    const maxVal = Math.max(analytics.maxBasket, 1);

    if (list.length <= 6) {
      const width = 520;
      const height = 228;
      const padLeft = 58;
      const padRight = 18;
      const padTop = 32;
      const padBottom = 50;
      const plotW = width - padLeft - padRight;
      const plotH = height - padTop - padBottom;

      const svg = createSvgEl('svg', {
        class: 'sc-svg-chart sc-svg-chart--bars',
        viewBox: `0 0 ${width} ${height}`,
        role: 'img',
        'aria-label': 'График стоимости корзин по поставщикам',
      });

      // Горизонтальные линии сетки (0%, 25%, 50%, 75%, 100%)
      [0, 0.25, 0.5, 0.75, 1].forEach((ratio) => {
        const y = padTop + plotH * (1 - ratio);
        svg.appendChild(
          createSvgEl('line', {
            x1: padLeft,
            y1: y.toFixed(1),
            x2: width - padRight,
            y2: y.toFixed(1),
            class: ratio === 0 ? 'sc-svg-axis' : 'sc-svg-grid',
          }),
        );
        svg.appendChild(
          createSvgEl(
            'text',
            {
              x: padLeft - 8,
              y: (y + 3.5).toFixed(1),
              class: 'sc-svg-tick',
              'text-anchor': 'end',
            },
            formatCompactMoney(maxVal * ratio),
          ),
        );
      });

      // Столбцы поставщиков
      const slotW = plotW / Math.max(1, list.length);
      const barW = Math.min(68, Math.max(28, slotW * 0.54));

      list.forEach((sup, idx) => {
        const ratio = scaleForTotal(sup.total, maxVal);
        const barH = Math.max(sup.total > 0 ? 4 : 2, plotH * ratio);
        const cx = padLeft + slotW * idx + slotW / 2;
        const x = cx - barW / 2;
        const y = padTop + plotH - barH;

        const g = createSvgEl('g', { class: 'sc-svg-bar-group' });
        g.appendChild(
          createSvgEl(
            'title',
            {},
            `${sup.supplier}: ${formatComparisonTotal(sup.total)} (${sup.covered}/${sup.totalPositions} поз., мин. цен: ${sup.minCount})`,
          ),
        );

        // Фоновая направляющая колонка
        g.appendChild(
          createSvgEl('rect', {
            x: x.toFixed(1),
            y: padTop,
            width: barW.toFixed(1),
            height: plotH,
            class: 'sc-svg-bar-track',
          }),
        );

        // Основной столбец с цветом поставщика
        g.appendChild(
          createSvgEl('rect', {
            x: x.toFixed(1),
            y: y.toFixed(1),
            width: barW.toFixed(1),
            height: barH.toFixed(1),
            fill: sup.color,
            'fill-opacity': sup.isBestOverall ? '0.92' : '0.78',
            class: 'sc-svg-bar-rect',
          }),
        );

        // Подпись суммы над столбцом
        g.appendChild(
          createSvgEl(
            'text',
            {
              x: cx.toFixed(1),
              y: Math.max(13, y - 12).toFixed(1),
              class: sup.isBestOverall ? 'sc-svg-val sc-svg-val--best' : 'sc-svg-val',
              'text-anchor': 'middle',
            },
            formatComparisonTotal(sup.total),
          ),
        );

        // Дельта к минимуму под суммой (если места достаточно)
        const deltaLabel = sup.isBestOverall
          ? 'минимум'
          : sup.deltaPctFromMin !== null
            ? `+${formatComparisonPercent(sup.deltaPctFromMin)}`
            : `+${formatCompactMoney(sup.deltaFromMin)} ₽`;
        g.appendChild(
          createSvgEl(
            'text',
            {
              x: cx.toFixed(1),
              y: Math.max(24, y - 2).toFixed(1),
              class: sup.isBestOverall ? 'sc-svg-delta sc-svg-delta--best' : 'sc-svg-delta',
              'text-anchor': 'middle',
            },
            deltaLabel,
          ),
        );

        // Название поставщика под осью
        const maxChars = list.length <= 3 ? 18 : list.length <= 4 ? 14 : 11;
        g.appendChild(
          createSvgEl(
            'text',
            {
              x: cx.toFixed(1),
              y: (padTop + plotH + 17).toFixed(1),
              class: 'sc-svg-xlabel',
              'text-anchor': 'middle',
            },
            truncateLabel(sup.supplier, maxChars),
          ),
        );

        // Покрытие позиций + договор
        const subLine = `${sup.covered}/${sup.totalPositions} поз.${sup.contractCount > 0 ? ' · ✓' : ''}`;
        g.appendChild(
          createSvgEl(
            'text',
            {
              x: cx.toFixed(1),
              y: (padTop + plotH + 31).toFixed(1),
              class: 'sc-svg-xsub',
              'text-anchor': 'middle',
            },
            subLine,
          ),
        );

        svg.appendChild(g);
      });

      // Зелёная пунктирная линия минимума поверх столбцов
      if (list.length > 1 && analytics.minBasket > 0) {
        const minY = padTop + plotH * (1 - scaleForTotal(analytics.minBasket, maxVal));
        svg.appendChild(
          createSvgEl('line', {
            x1: padLeft,
            y1: minY.toFixed(1),
            x2: width - padRight,
            y2: minY.toFixed(1),
            class: 'sc-svg-ref-min',
          }),
        );
      }

      card.appendChild(svg);
    } else {
      // Для > 6 поставщиков — компактные горизонтальные SVG-полосы с вертикальной линией минимума
      const width = 520;
      const rowH = 30;
      const padLeft = 148;
      const padRight = 104;
      const padTop = 10;
      const padBottom = 16;
      const plotW = width - padLeft - padRight;
      const height = padTop + list.length * rowH + padBottom;

      const svg = createSvgEl('svg', {
        class: 'sc-svg-chart sc-svg-chart--hbars',
        viewBox: `0 0 ${width} ${height}`,
        role: 'img',
        'aria-label': 'Горизонтальный график стоимости корзин по поставщикам',
      });

      list.forEach((sup, idx) => {
        const y = padTop + idx * rowH;
        const barW = Math.max(4, plotW * scaleForTotal(sup.total, maxVal));
        const g = createSvgEl('g', { class: 'sc-svg-bar-group' });
        g.appendChild(
          createSvgEl(
            'title',
            {},
            `${sup.supplier}: ${formatComparisonTotal(sup.total)} (${sup.covered}/${sup.totalPositions} поз.)`,
          ),
        );
        g.appendChild(
          createSvgEl(
            'text',
            {
              x: padLeft - 8,
              y: (y + 16).toFixed(1),
              class: 'sc-svg-xlabel',
              'text-anchor': 'end',
            },
            truncateLabel(sup.supplier, 20),
          ),
        );
        g.appendChild(
          createSvgEl('rect', {
            x: padLeft,
            y: y + 6,
            width: plotW,
            height: 14,
            class: 'sc-svg-bar-track',
          }),
        );
        g.appendChild(
          createSvgEl('rect', {
            x: padLeft,
            y: y + 6,
            width: barW.toFixed(1),
            height: 14,
            fill: sup.color,
            'fill-opacity': sup.isBestOverall ? '0.92' : '0.78',
          }),
        );
        g.appendChild(
          createSvgEl(
            'text',
            {
              x: padLeft + plotW + 8,
              y: (y + 16).toFixed(1),
              class: sup.isBestOverall ? 'sc-svg-val sc-svg-val--best' : 'sc-svg-val',
              'text-anchor': 'start',
            },
            formatComparisonTotal(sup.total),
          ),
        );
        svg.appendChild(g);
      });

      if (analytics.minBasket > 0) {
        const minX = padLeft + plotW * scaleForTotal(analytics.minBasket, maxVal);
        svg.appendChild(
          createSvgEl('line', {
            x1: minX.toFixed(1),
            y1: padTop,
            x2: minX.toFixed(1),
            y2: height - padBottom,
            class: 'sc-svg-ref-min',
          }),
        );
      }
      card.appendChild(svg);
    }

    return card;
  }

  function renderWinsDonutChart(analytics) {
    const card = makeElement('article', 'sc-chart-card');
    const head = makeElement('div', 'sc-chart-card__head');
    head.appendChild(makeElement('h4', 'sc-chart-card__title', 'Лидерство по минимальным ценам'));
    head.appendChild(
      makeElement('span', 'sc-chart-card__sub', 'Доля позиций с лучшей ценой и покрытие'),
    );
    card.appendChild(head);

    const wrap = makeElement('div', 'sc-donut-wrap');
    const size = 152;
    const cx = size / 2;
    const cy = size / 2;
    const radius = 54;
    const circumference = 2 * Math.PI * radius;

    const svg = createSvgEl('svg', {
      class: 'sc-svg-donut',
      viewBox: `0 0 ${size} ${size}`,
      role: 'img',
      'aria-label': 'Кольцевая диаграмма минимальных цен по поставщикам',
    });

    svg.appendChild(
      createSvgEl('circle', {
        cx,
        cy,
        r: radius,
        class: 'sc-donut-track',
      }),
    );

    const totalBase =
      analytics.totalWins > 0
        ? analytics.totalWins
        : analytics.suppliers.reduce((sum, s) => sum + s.covered, 0);
    let offset = 0;

    analytics.suppliers.forEach((sup) => {
      const weight = analytics.totalWins > 0 ? sup.minCount : sup.covered;
      if (weight <= 0 || totalBase <= 0) return;
      const frac = weight / totalBase;
      const segLen = Math.max(2, frac * circumference);
      const seg = createSvgEl('circle', {
        cx,
        cy,
        r: radius,
        class: 'sc-donut-seg',
        stroke: sup.color,
        'stroke-dasharray': `${segLen.toFixed(2)} ${(circumference - segLen).toFixed(2)}`,
        'stroke-dashoffset': (-offset).toFixed(2),
      });
      seg.appendChild(
        createSvgEl('title', {}, `${sup.supplier}: ${sup.minCount} мин. (${sup.winSharePct}%)`),
      );
      svg.appendChild(seg);
      offset += segLen;
    });

    const topSup = analytics.suppliers[0];
    const centerPct =
      topSup && analytics.totalWins > 0
        ? `${topSup.winSharePct}%`
        : topSup
          ? `${topSup.coveragePct}%`
          : '0%';
    svg.appendChild(
      createSvgEl(
        'text',
        { x: cx, y: cy - 2, class: 'sc-donut-center-val', 'text-anchor': 'middle' },
        centerPct,
      ),
    );
    svg.appendChild(
      createSvgEl(
        'text',
        { x: cx, y: cy + 14, class: 'sc-donut-center-sub', 'text-anchor': 'middle' },
        topSup ? truncateLabel(topSup.supplier, 13) : 'нет данных',
      ),
    );
    wrap.appendChild(svg);

    const legend = makeElement('div', 'sc-donut-legend');
    analytics.suppliers.forEach((sup) => {
      const row = makeElement('div', 'sc-donut-legend__row');
      const top = makeElement('div', 'sc-donut-legend__top');
      const nameWrap = makeElement('div', 'sc-donut-legend__name-wrap');
      const dot = makeElement('span', 'sc-color-dot');
      dot.style.backgroundColor = sup.color;
      nameWrap.appendChild(dot);
      const name = makeElement('span', 'sc-donut-legend__name', sup.supplier);
      name.title = sup.supplier;
      nameWrap.appendChild(name);
      top.appendChild(nameWrap);
      top.appendChild(
        makeElement(
          'span',
          'sc-donut-legend__meta',
          sup.minCount > 0 ? `★ ${sup.minCount} (${sup.winSharePct}%)` : '0 мин.',
        ),
      );
      row.appendChild(top);

      const covRow = makeElement('div', 'sc-donut-legend__cov');
      const track = makeElement('div', 'sc-donut-legend__track');
      const fill = makeElement('div', 'sc-donut-legend__fill');
      fill.style.width = `${sup.coveragePct}%`;
      fill.style.backgroundColor = sup.color;
      track.appendChild(fill);
      covRow.appendChild(track);
      covRow.appendChild(
        makeElement(
          'span',
          'sc-donut-legend__cov-text',
          `${sup.covered}/${sup.totalPositions} поз.`,
        ),
      );
      row.appendChild(covRow);
      legend.appendChild(row);
    });
    wrap.appendChild(legend);
    card.appendChild(wrap);
    return card;
  }

  function renderPositionDumbbellChart(analytics) {
    if (!analytics.positionSpreads.length) return null;
    const card = makeElement('article', 'sc-chart-card sc-chart-card--full');
    const head = makeElement('div', 'sc-chart-card__head');
    head.appendChild(makeElement('h4', 'sc-chart-card__title', 'Разброс цен по позициям'));

    const legend = makeElement('div', 'sc-inline-legend');
    analytics.suppliers.slice(0, 6).forEach((sup) => {
      const item = makeElement('span', 'sc-inline-legend__item');
      const dot = makeElement('span', 'sc-color-dot');
      dot.style.backgroundColor = sup.color;
      item.appendChild(dot);
      item.appendChild(makeElement('span', '', truncateLabel(sup.supplier, 16)));
      legend.appendChild(item);
    });
    head.appendChild(legend);
    card.appendChild(head);

    const rowsWrap = makeElement('div', 'sc-dumbbell-list');
    analytics.positionSpreads.forEach((pos) => {
      const row = makeElement('div', 'sc-dumbbell-row');

      const labelBtn = makeElement('button', 'sc-dumbbell-row__label');
      labelBtn.type = 'button';
      labelBtn.dataset.scJumpSource = String(pos.sourceIndex);
      labelBtn.title = `Открыть «${pos.sourceName}» на вкладке «По позициям»`;
      labelBtn.appendChild(makeElement('span', 'sc-dumbbell-row__idx', `№${pos.sourceIndex + 1}`));
      labelBtn.appendChild(
        makeElement(
          'span',
          'sc-dumbbell-row__name',
          pos.qty ? `${pos.sourceName} × ${pos.qty}` : pos.sourceName,
        ),
      );
      row.appendChild(labelBtn);

      const svgW = 360;
      const svgH = 26;
      const padX = 12;
      const usableW = svgW - padX * 2;
      const axisMax = Math.max(pos.max, 1);

      const svg = createSvgEl('svg', {
        class: 'sc-dumbbell-svg',
        viewBox: `0 0 ${svgW} ${svgH}`,
        role: 'img',
        'aria-label': `${pos.sourceName}: от ${formatComparisonTotal(pos.min)} до ${formatComparisonTotal(pos.max)}`,
      });

      // Базовая ось
      svg.appendChild(
        createSvgEl('line', {
          x1: padX,
          y1: 13,
          x2: svgW - padX,
          y2: 13,
          class: 'sc-dumbbell-rail',
        }),
      );

      // Диапазон от минимума к максимуму
      const xMin = padX + usableW * scaleForTotal(pos.min, axisMax);
      const xMax = padX + usableW * scaleForTotal(pos.max, axisMax);
      if (xMax > xMin + 1) {
        svg.appendChild(
          createSvgEl('line', {
            x1: xMin.toFixed(1),
            y1: 13,
            x2: xMax.toFixed(1),
            y2: 13,
            class: 'sc-dumbbell-span',
          }),
        );
      }

      // Точки каждого поставщика
      pos.points.forEach((pt) => {
        const px = padX + usableW * scaleForTotal(pt.total, axisMax);
        const dotGroup = createSvgEl('g', {});
        dotGroup.appendChild(
          createSvgEl(
            'title',
            {},
            `${pt.supplier}: ${formatComparisonTotal(pt.total)} (${pt.deltaText})`,
          ),
        );
        if (pt.minimum) {
          dotGroup.appendChild(
            createSvgEl('circle', {
              cx: px.toFixed(1),
              cy: 13,
              r: 8.5,
              class: 'sc-dumbbell-halo',
            }),
          );
        }
        dotGroup.appendChild(
          createSvgEl('circle', {
            cx: px.toFixed(1),
            cy: 13,
            r: pt.minimum || pt.selected ? 5.5 : 4.5,
            fill: pt.color,
            class: pt.selected ? 'sc-dumbbell-dot sc-dumbbell-dot--selected' : 'sc-dumbbell-dot',
          }),
        );
        svg.appendChild(dotGroup);
      });
      row.appendChild(svg);

      const rangeEl = makeElement('div', 'sc-dumbbell-row__range');
      const rangeText =
        pos.spread > 0
          ? `${formatComparisonTotal(pos.min)} — ${formatComparisonTotal(pos.max)}`
          : formatComparisonTotal(pos.min);
      rangeEl.appendChild(makeElement('span', 'sc-dumbbell-row__vals', rangeText));
      const spreadBadge = makeElement(
        'span',
        pos.spread > 0 ? 'sc-dumbbell-row__spread' : 'sc-dumbbell-row__spread is-even',
        pos.spread > 0
          ? pos.spreadPct !== null
            ? `+${formatComparisonPercent(pos.spreadPct)}`
            : `+${formatComparisonTotal(pos.spread)}`
          : 'равны',
      );
      rangeEl.appendChild(spreadBadge);
      row.appendChild(rangeEl);

      rowsWrap.appendChild(row);
    });
    card.appendChild(rowsWrap);
    return card;
  }

  function renderSupplierAnalyticsCards(analytics, options) {
    const opts = options || {};
    const wrap = makeElement('section', 'sc-sup-cards-wrap');
    const head = makeElement('div', 'sc-chart-card__head');
    head.appendChild(makeElement('h4', 'sc-chart-card__title', 'Детализация по поставщикам'));
    head.appendChild(
      makeElement(
        'span',
        'sc-chart-card__sub',
        'Отсортировано по числу минимальных цен, покрытию и сумме',
      ),
    );
    wrap.appendChild(head);

    const grid = makeElement('div', 'sc-sup-cards');
    analytics.suppliers.forEach((sup, idx) => {
      const card = makeElement('article', 'sc-sup-card');
      if (sup.isBestOverall) card.classList.add('sc-sup-card--best');
      card.style.setProperty('--sc-sup-color', sup.color);

      const top = makeElement('div', 'sc-sup-card__head');
      const titleGroup = makeElement('div', 'sc-sup-card__title-group');
      titleGroup.appendChild(makeElement('span', 'sc-sup-card__rank', `#${idx + 1}`));
      const name = makeElement('h5', 'sc-sup-card__name', sup.supplier);
      name.title = sup.supplier;
      titleGroup.appendChild(name);
      top.appendChild(titleGroup);

      const badges = makeElement('div', 'sc-sup-card__badges');
      if (sup.isBestOverall) {
        badges.appendChild(makeElement('span', 'sc-badge sc-badge--best', 'Лидер'));
      }
      if (sup.contractCount > 0) {
        badges.appendChild(makeElement('span', 'sc-contract sc-contract--yes', '✓ Договор'));
      }
      top.appendChild(badges);
      card.appendChild(top);

      const metrics = makeElement('div', 'sc-sup-card__metrics');
      const addMetric = (label, value, mod) => {
        const cell = makeElement('div', 'sc-sup-card__metric');
        cell.appendChild(makeElement('span', 'sc-sup-card__metric-label', label));
        cell.appendChild(
          makeElement(
            'strong',
            mod ? `sc-sup-card__metric-val ${mod}` : 'sc-sup-card__metric-val',
            value,
          ),
        );
        metrics.appendChild(cell);
      };
      addMetric('Сумма корзины', formatComparisonTotal(sup.total));
      addMetric('Покрытие', `${sup.covered}/${sup.totalPositions} (${sup.coveragePct}%)`);
      addMetric(
        'Мин. цен',
        sup.minCount > 0 ? `★ ${sup.minCount} (${sup.winSharePct}%)` : '0',
        sup.minCount > 0 ? 'is-good' : '',
      );
      addMetric(
        'К минимуму',
        sup.isBestOverall
          ? 'минимум'
          : sup.deltaPctFromMin !== null
            ? `+${formatComparisonPercent(sup.deltaPctFromMin)}`
            : `+${formatComparisonTotal(sup.deltaFromMin)}`,
        sup.isBestOverall ? 'is-good' : '',
      );
      card.appendChild(metrics);

      const footer = makeElement('div', 'sc-sup-card__actions');
      const filterBtn = makeElement('button', 'sc-sup-action', 'Показать в позициях');
      filterBtn.type = 'button';
      filterBtn.dataset.scFilterSupplier = sup.supplier;
      footer.appendChild(filterBtn);

      if (opts.selectable === true && sup.covered > 0) {
        const pickBtn = makeElement('button', 'sc-sup-pick', `Выбрать все (${sup.covered})`);
        pickBtn.type = 'button';
        pickBtn.dataset.scPickSupplier = sup.supplier;
        footer.appendChild(pickBtn);
      }
      card.appendChild(footer);

      grid.appendChild(card);
    });
    wrap.appendChild(grid);
    return wrap;
  }

  function renderSuppliersAnalyticsPanel(sections, panelId, options) {
    const opts = options || {};
    const analytics = buildSupplierAnalytics(sections);
    const wrap = makeElement('section', 'sc-sup-analytics');
    if (panelId) wrap.id = panelId;

    if (!analytics.suppliers.length) {
      wrap.appendChild(
        makeElement(
          'p',
          'sc-empty',
          'Заполните цены на вкладке «По позициям», чтобы увидеть графики по поставщикам',
        ),
      );
      return wrap;
    }

    // 4 компактные карточки-инсайты
    const kpiStrip = makeElement('div', 'sc-analytics-kpis');
    const addTile = (label, value, sub, best) => {
      const tile = makeElement('div', best ? 'sc-analytics-kpi is-best' : 'sc-analytics-kpi');
      tile.appendChild(makeElement('span', 'sc-analytics-kpi__label', label));
      tile.appendChild(makeElement('strong', 'sc-analytics-kpi__value', value));
      if (sub) tile.appendChild(makeElement('span', 'sc-analytics-kpi__sub', sub));
      kpiStrip.appendChild(tile);
    };
    addTile(
      'Поставщиков',
      String(analytics.suppliers.length),
      `полное покрытие: ${analytics.fullCoverageCount}`,
    );
    addTile(
      'Лучшая корзина',
      analytics.bestSupplier ? formatComparisonTotal(analytics.bestSupplier.total) : '—',
      analytics.bestSupplier ? analytics.bestSupplier.supplier : '',
      true,
    );
    addTile(
      'Разброс корзин',
      analytics.suppliers.length > 1 ? formatComparisonTotal(analytics.basketSpread) : '—',
      analytics.suppliers.length > 1 && analytics.basketSpreadPct !== null
        ? `+${formatComparisonPercent(analytics.basketSpreadPct)} от минимума`
        : 'нужно ≥ 2 поставщиков',
    );
    addTile(
      'С договором',
      `${analytics.contractSuppliersCount} из ${analytics.suppliers.length}`,
      analytics.contractSuppliersCount > 0 ? 'договор заключён' : 'нет заключённых',
    );
    wrap.appendChild(kpiStrip);

    // Сетка 2 графиков: столбчатый по корзинам + кольцевой по минимумам
    const chartsGrid = makeElement('div', 'sc-analytics-grid');
    chartsGrid.appendChild(renderBasketSvgChart(analytics));
    chartsGrid.appendChild(renderWinsDonutChart(analytics));
    wrap.appendChild(chartsGrid);

    // График разброса цен по позициям (Dumbbell)
    const dumbbell = renderPositionDumbbellChart(analytics);
    if (dumbbell) wrap.appendChild(dumbbell);

    // Карточки поставщиков
    wrap.appendChild(renderSupplierAnalyticsCards(analytics, opts));
    return wrap;
  }

  function renderComparisonMatrix(sections, options) {
    const opts = options || {};
    const allSections = Array.isArray(sections) ? sections : [];
    const filterKey = normalizeSectionFilter(opts.filter || DEFAULT_SECTION_FILTER);
    const searchQuery = opts.search || '';
    const filtered = allSections.filter(
      (sec) => sectionMatchesFilter(sec, filterKey) && matchesSectionSearch(sec, searchQuery),
    );

    const wrap = makeElement('div', 'sc-matrix-wrap');
    if (opts.id) wrap.id = opts.id;
    if (!filtered.length) {
      wrap.appendChild(makeElement('p', 'sc-empty', 'Нет позиций по выбранному фильтру'));
      return wrap;
    }

    const supSummary = buildSupplierSummaryRows(allSections);
    const supColumns = supSummary.slice(0, 6);
    const supNames = supColumns.map((entry) => entry.supplier);

    const table = makeElement('table', 'sc-matrix');
    const thead = document.createElement('thead');
    const headRow = document.createElement('tr');
    headRow.appendChild(makeElement('th', 'sc-mx__col-num', '№'));
    headRow.appendChild(makeElement('th', 'sc-mx__col-pos', 'Позиция'));

    supColumns.forEach((sup) => {
      const th = makeElement('th', '');
      const box = makeElement('div', 'sc-mx__sup-head');
      const title = makeElement('span', 'sc-mx__sup-name', sup.supplier);
      title.title = sup.supplier;
      box.appendChild(title);
      const meta = makeElement('div', 'sc-mx__sup-meta');
      meta.appendChild(
        makeElement('span', '', `${formatComparisonTotal(sup.total)} · ★ ${sup.minCount}`),
      );
      if (opts.selectable === true && sup.covered > 0) {
        const pickCol = makeElement('button', 'sc-sup-pick', 'Все');
        pickCol.type = 'button';
        pickCol.title = `Выбрать поставщика «${sup.supplier}» для всех его позиций`;
        pickCol.dataset.scPickSupplier = sup.supplier;
        meta.appendChild(pickCol);
      }
      box.appendChild(meta);
      th.appendChild(box);
      headRow.appendChild(th);
    });
    headRow.appendChild(makeElement('th', '', 'Итог / Разница'));
    thead.appendChild(headRow);
    table.appendChild(thead);

    const tbody = document.createElement('tbody');
    filtered.forEach((sec) => {
      const tr = document.createElement('tr');
      tr.appendChild(makeElement('td', 'sc-mx__num', String(sec.index + 1)));

      const posTd = makeElement('td', 'sc-mx__col-pos sc-mx__row-head');
      const posBtn = makeElement('button', 'sc-mx__pos-btn');
      posBtn.type = 'button';
      posBtn.dataset.scJumpSource = String(sec.sourceIndex);
      const posTitle = makeElement('span', 'sc-mx__pos-title', sec.title);
      posTitle.title = sec.title;
      posBtn.appendChild(posTitle);
      if (sec.qty !== '' && sec.qty != null) {
        posBtn.appendChild(makeElement('span', 'sc-mx__pos-sub', `× ${sec.qty}`));
      }
      posTd.appendChild(posBtn);
      tr.appendChild(posTd);

      const rows = Array.isArray(sec.rows) ? sec.rows : [];
      const rowMax = sec.maximum || 0;
      const cellBySup = new Map();
      rows.forEach((row) => {
        const offer = Array.isArray(sec.offers)
          ? sec.offers.find((entry) => String((entry && entry.id) || '') === String(row.offerId))
          : null;
        const sup = clean((offer && offer.supplier) || row.label) || 'Без поставщика';
        const prev = cellBySup.get(sup);
        if (!prev || (row.selected && !prev.selected) || (row.valid && !prev.valid)) {
          cellBySup.set(sup, row);
        }
      });

      supNames.forEach((supName) => {
        const td = makeElement('td', 'sc-mx__cell');
        const cellRow = cellBySup.get(supName);
        if (!cellRow) {
          td.classList.add('sc-mx__cell--empty');
          td.textContent = '—';
          tr.appendChild(td);
          return;
        }
        if (!cellRow.valid) {
          td.classList.add('sc-mx__cell--invalid');
          td.textContent = cellRow.invalidReason || 'Ошибка';
          tr.appendChild(td);
          return;
        }

        if (cellRow.minimum) td.classList.add('sc-mx__cell--min');
        if (cellRow.selected) td.classList.add('sc-mx__cell--selected');

        const inner =
          opts.selectable === true ? makeElement('button', 'sc-mx__pick') : makeElement('div', '');
        if (opts.selectable === true) {
          inner.type = 'button';
          inner.dataset.scMatrixPick = '';
          inner.dataset.sourceIndex = String(sec.sourceIndex);
          inner.dataset.offerId = cellRow.offerId;
        }

        const valRow = makeElement('div', 'sc-mx__val-row');
        valRow.appendChild(makeElement('span', 'sc-mx__val', formatComparisonTotal(cellRow.total)));
        const pct = computeDelta(cellRow.total, sec.minimum);
        const deltaStr = cellRow.minimum
          ? 'мин.'
          : pct && pct.percent != null
            ? `+${formatComparisonPercent(pct.percent)}`
            : deltaText(cellRow.total, sec.minimum);
        valRow.appendChild(makeElement('span', 'sc-mx__delta', deltaStr));
        inner.appendChild(valRow);

        if (cellRow.selected || cellRow.contractConcluded) {
          const sub = makeElement('div', 'sc-mx__sub');
          if (cellRow.selected) sub.appendChild(makeElement('span', 'sc-mx__tag', 'Выбрано'));
          if (cellRow.contractConcluded) {
            sub.appendChild(makeElement('span', 'sc-mx__tag sc-mx__tag--contract', '✓ Договор'));
          }
          inner.appendChild(sub);
        }
        td.appendChild(inner);

        const bar = makeElement('div', 'sc-mx__bar');
        bar.setAttribute('aria-hidden', 'true');
        const fill = makeElement('div', 'sc-mx__bar-fill');
        fill.style.setProperty('--sc-scale', String(scaleForTotal(cellRow.total, rowMax)));
        bar.appendChild(fill);
        td.appendChild(bar);
        tr.appendChild(td);
      });

      const sumTd = makeElement('td', 'sc-mx__summary');
      const vText = verdictText(rows, sec.selectionId || null);
      if (rows.some((r) => r.selected && r.minimum)) sumTd.classList.add('sc-mx__summary--ok');
      else if (rows.some((r) => r.selected && r.valid && !r.minimum)) {
        sumTd.classList.add('sc-mx__summary--over');
      }
      sumTd.textContent = vText;
      tr.appendChild(sumTd);

      tbody.appendChild(tr);
    });
    table.appendChild(tbody);
    wrap.appendChild(table);
    return wrap;
  }

  function renderChartSection(group, groupIndex, selectedOfferId, options) {
    const opts = options || {};
    const section = makeElement('section', 'sc-chart', '');
    section.dataset.sourceIndex = String(group.sourceIndex);
    if (opts.selectable === true) section.dataset.scChartSelectable = '1';

    const rows = buildChartRows(group.offers, selectedOfferId);
    if (!rows.length) {
      section.appendChild(makeElement('p', 'sc-empty', 'Нет вариантов'));
      return section;
    }
    const validRows = rows.filter((row) => row.valid);
    const minimum = validRows.length
      ? Math.min(...validRows.map((row) => Number(row.total)))
      : null;
    const max = validRows.length ? Math.max(...validRows.map((row) => Number(row.total))) : 0;

    const head = makeElement('div', 'sc-chart__head');
    const verdict = makeElement('p', 'sc-verdict', verdictText(rows, selectedOfferId));
    if (!validRows.length) verdict.classList.add('sc-verdict--invalid');
    else if (rows.some((row) => row.selected && row.minimum)) {
      verdict.classList.add('sc-verdict--best');
    }
    head.appendChild(verdict);
    if (validRows.length) {
      head.appendChild(makeElement('span', 'sc-chart__scale', `0 … ${formatComparisonTotal(max)}`));
    }
    section.appendChild(head);

    const coverage = renderChartCoverage(rows);
    if (coverage) section.appendChild(coverage);

    const list = makeElement('div', 'sc-chart-list', '');
    let validRank = 0;
    rows.forEach((row) => {
      if (row.valid) validRank += 1;
      list.appendChild(
        renderChartRow(row, minimum, max, row.valid ? validRank : 0, {
          selectable: opts.selectable === true,
        }),
      );
    });
    section.appendChild(list);
    return section;
  }

  function collectSupplierComparisonFromEditor(currentComparison) {
    const output = clone(currentComparison || { version: model().SC_VERSION, items: [] });
    output.items = Array.isArray(output.items) ? output.items : [];
    if (typeof document === 'undefined') return output;
    const overlay = document.getElementById(MODAL_ID);
    if (!overlay) return output;

    const renderedRows = Array.from(overlay.querySelectorAll('[data-sc-offer]'));
    if (!renderedRows.length) return output;
    output.items.forEach((group) => {
      group.offers.forEach((offer) => {
        const row = renderedRows.find(
          (candidate) =>
            Number(candidate.dataset.sourceIndex) === Number(group.sourceIndex) &&
            String(candidate.dataset.offerId) === String(offer.id),
        );
        if (!row) return;
        TEXT_FIELDS.forEach((field) => {
          const input = row.querySelector(`[data-sc-field="${field}"]`);
          if (!input) return;
          offer[field] = input.type === 'checkbox' ? input.checked : input.value;
        });
      });
    });
    return output;
  }

  function renderSupplierComparisonError(message) {
    const overlay = ensureModal();
    const body = overlay.querySelector('#supplier-comparison-body');
    const footer = overlay.querySelector('#supplier-comparison-footer');
    const text = message || 'Ошибка сравнения поставщиков';
    body.replaceChildren();
    footer.replaceChildren();
    const panel = makeElement('div', 'sc-validation');
    panel.setAttribute('role', 'alert');
    panel.appendChild(makeElement('strong', '', 'Не удалось открыть сравнение'));
    panel.appendChild(makeElement('p', '', text));
    body.appendChild(panel);
    const cancelButton = makeElement('button', 'btn', 'Отмена');
    cancelButton.type = 'button';
    cancelButton.addEventListener('click', cancelSupplierComparison);
    footer.appendChild(cancelButton);
  }

  function renderComparisonModal() {
    try {
      renderComparisonModalContent();
    } catch (err) {
      renderSupplierComparisonError(err.message || 'Не удалось отобразить сравнение поставщиков');
    }
  }

  function fillKpi(container, summary, mode) {
    if (!container) return;
    container.dataset.mode = normalizeSummaryMode(mode);
    container.replaceChildren();
    summaryKpis(summary, mode).forEach((kpi) => {
      const item = makeElement('div', `sc-kpi__item sc-kpi__item--${kpi.key}`);
      item.appendChild(makeElement('span', 'sc-kpi__label', kpi.label));
      item.appendChild(makeElement('strong', 'sc-kpi__value', kpi.value));
      container.appendChild(item);
    });
  }

  function updatePrimaryAction(action, scope) {
    const root = scope || document;
    const button = root.querySelector('[data-sc-primary]');
    if (!button) return;
    button.textContent = action.label;
    button.disabled = action.disabled === true;
    const footer = button.closest('.modal-footer');
    const reason = footer ? footer.querySelector('.sc-action-reason') : null;
    if (reason) reason.textContent = action.reason || '';
  }

  function refreshComparisonSummary() {
    if (!activeComparison) return;
    const selections = Array.isArray(activeComparison.selectedOffers)
      ? activeComparison.selectedOffers
      : [];
    const summary = summaryForComparison(activeComparison, selections);
    fillKpi(document.getElementById('supplier-comparison-kpi'), summary, activeMode);
    updatePrimaryAction(
      actionState(activeMode, summary, {
        invalidOffers: countInvalidOffers(activeComparison),
        inProgress: operationInProgress,
      }),
      document.getElementById(MODAL_ID),
    );
  }

  function appendFooterButton(footer, label, className, handler) {
    const button = makeElement('button', `btn ${className}`.trim(), label);
    button.type = 'button';
    button.disabled = operationInProgress;
    button.addEventListener('click', handler);
    footer.appendChild(button);
    return button;
  }

  function renderComparisonModalContent() {
    const overlay = ensureModal();
    const body = overlay.querySelector('#supplier-comparison-body');
    const footer = overlay.querySelector('#supplier-comparison-footer');
    body.replaceChildren();
    footer.replaceChildren();
    if (!activeComparison) return;

    const readOnly = activeMode === 'view';
    const selections = Array.isArray(activeComparison.selectedOffers)
      ? activeComparison.selectedOffers
      : [];
    const summary = summaryForComparison(activeComparison, selections);
    const action = actionState(activeMode, summary, {
      invalidOffers: countInvalidOffers(activeComparison),
      inProgress: operationInProgress,
    });

    const kpi = makeElement('div', 'sc-kpi');
    kpi.id = 'supplier-comparison-kpi';
    kpi.setAttribute('role', 'status');
    kpi.setAttribute('aria-live', 'polite');
    fillKpi(kpi, summary, activeMode);
    body.appendChild(kpi);

    const item = findPurchase(activeId);
    const purchaseInfo = makeElement('div', 'sc-purchase-info');
    const purchaseHead = makeElement('div', 'sc-purchase-head');
    const title = clean(item && item.title) || `Закупка №${activeId}`;
    const shortDesc =
      typeof global.getShortDesc === 'function'
        ? global.getShortDesc(item || {})
        : item && item[state.actualFields && state.actualFields.shortDesc];
    purchaseHead.appendChild(makeElement('h3', 'sc-purchase-title', title));
    purchaseHead.appendChild(
      makeElement('span', 'sc-mode-pill', readOnly ? 'Просмотр' : 'Редактирование'),
    );
    purchaseInfo.appendChild(purchaseHead);
    if (shortDesc) purchaseInfo.appendChild(makeElement('p', 'sc-purchase-desc', clean(shortDesc)));
    body.appendChild(purchaseInfo);

    const validation = makeElement('div', 'sc-validation', '');
    validation.setAttribute('role', 'alert');
    validation.id = 'supplier-comparison-validation';
    if (validationErrors.length) {
      validation.appendChild(makeElement('strong', '', 'Проверьте данные:'));
      const list = document.createElement('ul');
      validationErrors.forEach((message) => list.appendChild(makeElement('li', '', message)));
      validation.appendChild(list);
    }
    body.appendChild(validation);

    const sectionModels = buildComparisonSections(activeComparison, selections);
    const supplierCount = buildSupplierSummaryRows(sectionModels).length;
    const currentTab = normalizeModalTab(activeModalTab);
    body.appendChild(renderModalTabs(currentTab, sectionModels.length, supplierCount));

    if (currentTab === 'suppliers') {
      body.appendChild(
        renderSuppliersAnalyticsPanel(sectionModels, 'supplier-comparison-overview', {
          selectable: false,
        }),
      );
    } else {
      body.appendChild(
        renderSectionToolbar(sectionModels, {
          filter: activeSectionFilter,
          search: activeSearchQuery,
          layout: activeViewLayout,
        }),
      );

      if (activeViewLayout === 'matrix') {
        body.appendChild(
          renderComparisonMatrix(sectionModels, {
            id: 'supplier-comparison-matrix',
            filter: activeSectionFilter,
            search: activeSearchQuery,
            selectable: false,
          }),
        );
      }

      const sections = makeElement('div', 'sc-sections');
      sections.id = 'supplier-comparison-charts';
      sections.classList.toggle('is-dense', denseMode);
      sections.hidden = activeViewLayout === 'matrix';
      sections.appendChild(
        renderComparisonSections(activeComparison, {
          mode: activeMode,
          readOnly,
          selections,
          charts: true,
          editor: true,
        }),
      );
      body.appendChild(sections);
      const paged = applySectionFilter(sections, {
        filter: activeSectionFilter,
        search: activeSearchQuery,
        positionIndex: activePositionIndex,
        navHost: body,
      });
      activePositionIndex = paged.index;
    }

    const reasonId = 'supplier-comparison-action-reason';
    const reason = makeElement('span', 'sc-action-reason', action.reason || '');
    reason.id = reasonId;
    reason.setAttribute('aria-live', 'polite');
    if (action.reason) footer.appendChild(reason);

    if (readOnly) {
      const closeButton = appendFooterButton(
        footer,
        'Закрыть',
        'nova-rainbow-hover',
        cancelSupplierComparison,
      );
      closeButton.dataset.scPrimary = '';
      return;
    }

    appendFooterButton(footer, FOOTER_LABELS.cancel, '', cancelSupplierComparison);
    const saveButton = appendFooterButton(footer, FOOTER_LABELS.save, '', () =>
      saveSupplierComparison(activeId),
    );
    saveButton.dataset.scSave = '';
    const primary = appendFooterButton(footer, action.label, 'nova-rainbow-hover', () => {
      if (primary.disabled) return;
      if (typeof global.sendSupplierComparison === 'function') {
        return global.sendSupplierComparison(activeId);
      }
      showError('Отправка данных пока недоступна');
    });
    primary.dataset.scPrimary = '';
    primary.dataset.scSend = '';
    primary.disabled = action.disabled;
    primary.setAttribute('aria-describedby', reasonId);
  }

  let chartUpdateFrame = null;
  let chartUpdateReorder = false;

  function updateComparisonCharts(options) {
    if (!activeComparison) return;
    if (options && options.reorder) chartUpdateReorder = true;
    if (chartUpdateFrame !== null) return;
    const raf =
      typeof global.requestAnimationFrame === 'function'
        ? global.requestAnimationFrame.bind(global)
        : (callback) => setTimeout(callback, 16);
    chartUpdateFrame = raf(() => {
      chartUpdateFrame = null;
      const reorder = chartUpdateReorder;
      chartUpdateReorder = false;
      flushComparisonCharts(reorder);
    });
  }

  function flushComparisonCharts(reorder) {
    if (!activeComparison) return;
    const current = collectSupplierComparisonFromEditor(activeComparison);
    activeComparison = current;
    const chartRegion = document.getElementById('supplier-comparison-charts');
    const selections = Array.isArray(current.selectedOffers) ? current.selectedOffers : [];
    const nextModels = buildComparisonSections(current, selections);
    const supplierTabCount = document.querySelector(
      `#${MODAL_ID} [data-sc-tab="suppliers"] .sc-tab__count`,
    );
    if (supplierTabCount) {
      supplierTabCount.textContent = String(buildSupplierSummaryRows(nextModels).length);
    }
    const existingOverview = document.getElementById('supplier-comparison-overview');
    if (existingOverview && activeModalTab === 'suppliers') {
      existingOverview.replaceWith(
        renderSuppliersAnalyticsPanel(nextModels, 'supplier-comparison-overview', {
          selectable: false,
        }),
      );
    }
    const existingMatrix = document.getElementById('supplier-comparison-matrix');
    if (existingMatrix && activeViewLayout === 'matrix') {
      existingMatrix.replaceWith(
        renderComparisonMatrix(nextModels, {
          id: 'supplier-comparison-matrix',
          filter: activeSectionFilter,
          search: activeSearchQuery,
          selectable: false,
        }),
      );
    }
    if (chartRegion) {
      const groups = Array.isArray(current.items) ? current.items : [];
      groups.forEach((group, groupIndex) => {
        const section = chartRegion.querySelector(
          `.sc-chart[data-source-index="${group.sourceIndex}"]`,
        );
        if (!section) return;
        const selection = selections.find(
          (entry) => Number(entry.sourceIndex) === Number(group.sourceIndex),
        );
        patchChartSection(
          section,
          group,
          groupIndex,
          selection ? selection.offerId : null,
          reorder === true,
        );
      });
    }
    refreshComparisonSummary();
  }

  function patchChartSection(section, group, groupIndex, selectedOfferId, reorder) {
    const rows = buildChartRows(group.offers, selectedOfferId);
    const selectable = section.dataset.scChartSelectable === '1';
    const rowEls = Array.from(section.querySelectorAll('[data-sc-chart-row]'));
    if (!rows.length || rowEls.length !== rows.length) {
      section.replaceWith(renderChartSection(group, groupIndex, selectedOfferId, { selectable }));
      return;
    }
    const validRows = rows.filter((row) => row.valid);
    const minimum = validRows.length
      ? Math.min(...validRows.map((row) => Number(row.total)))
      : null;
    const max = validRows.length ? Math.max(...validRows.map((row) => Number(row.total))) : 0;
    const groupSection = section.closest('.sc-group');
    fillGroupMeta(groupSection ? groupSection.querySelector('[data-sc-group-meta]') : null, {
      hasValid: validRows.length > 0,
      validCount: validRows.length,
    });
    let validRank = 0;
    rows.forEach((row) => {
      if (row.valid) validRank += 1;
      const rowEl = rowEls.find((element) => element.dataset.offerId === row.offerId);
      if (!rowEl) return;
      rowEl.classList.toggle('sc-chart-row--min', row.minimum);
      rowEl.classList.toggle('sc-chart-row--selected', row.selected);
      rowEl.classList.toggle('sc-chart-row--invalid', !row.valid);
      rowEl.classList.toggle('sc-chart-row--zero', row.valid && Number(row.total) === 0);
      rowEl.classList.toggle('sc-chart-row--single', row.onlyOption);
      const label = rowEl.querySelector('.sc-chart-row__label');
      if (label) {
        label.title = row.label;
        const rankEl = label.querySelector('.sc-chart-row__rank');
        if (rankEl) rankEl.textContent = row.valid ? `${validRank}.` : '!';
        const nameEl = label.querySelector('.sc-chart-row__name');
        if (nameEl) nameEl.textContent = row.label;
        let tags = label.querySelector('.sc-chart-row__tags');
        if (!tags) {
          tags = makeElement('span', 'sc-chart-row__tags', '');
          label.appendChild(tags);
        }
        fillChartTags(tags, row);
        tags.hidden = !tags.childNodes.length;
      }
      const value = rowEl.querySelector('.sc-chart-row__value');
      if (value) value.textContent = row.valid ? formatComparisonTotal(row.total) : '—';
      const delta = rowEl.querySelector('.sc-chart-row__delta');
      if (delta) {
        delta.textContent = deltaText(row.total, minimum);
        delta.classList.toggle('sc-chart-row__delta--min', row.minimum);
        delta.classList.toggle('sc-chart-row__delta--muted', !row.valid);
      }
      const fill = rowEl.querySelector('.sc-chart-fill');
      if (fill) {
        fill.classList.toggle('sc-chart-fill--min', row.minimum);
        fill.classList.toggle('sc-chart-fill--selected', row.selected);
        fill.classList.toggle('sc-chart-fill--invalid', !row.valid);
        fill.style.setProperty('--sc-scale', String(row.valid ? scaleForTotal(row.total, max) : 0));
      }
      const bar = rowEl.querySelector('.sc-chart-bar');
      let minMark = rowEl.querySelector('.sc-chart-bar__min');
      const showMinMark = row.valid && minimum !== null && max > 0;
      if (bar && showMinMark) {
        if (!minMark) {
          minMark = makeElement('span', 'sc-chart-bar__min', '');
          bar.appendChild(minMark);
        }
        minMark.style.setProperty('--sc-min-scale', String(scaleForTotal(minimum, max)));
      } else if (minMark) {
        minMark.remove();
      }
      const meta = rowEl.querySelector('.sc-chart-row__meta');
      if (meta) fillChartMeta(meta, row);
    });
    const verdict = section.querySelector('.sc-verdict');
    if (verdict) {
      verdict.textContent = verdictText(rows, selectedOfferId);
      verdict.classList.toggle('sc-verdict--invalid', !validRows.length);
      verdict.classList.toggle(
        'sc-verdict--best',
        rows.some((row) => row.selected && row.minimum),
      );
    }
    const scaleEl = section.querySelector('.sc-chart__scale');
    if (scaleEl) {
      scaleEl.textContent = validRows.length ? `0 … ${formatComparisonTotal(max)}` : '';
    }
    const existingCoverage = section.querySelector('.sc-coverage');
    const nextCoverage = renderChartCoverage(rows);
    if (existingCoverage && nextCoverage) existingCoverage.replaceWith(nextCoverage);
    else if (existingCoverage && !nextCoverage) existingCoverage.remove();
    else if (!existingCoverage && nextCoverage) {
      const listEl = section.querySelector('.sc-chart-list');
      if (listEl) section.insertBefore(nextCoverage, listEl);
    }
    if (reorder === true) {
      const list = section.querySelector('.sc-chart-list');
      if (list) {
        rows.forEach((row) => {
          const rowEl = rowEls.find((element) => element.dataset.offerId === row.offerId);
          if (rowEl) list.appendChild(rowEl);
        });
      }
    }
  }

  function readOfferFromRow(row) {
    const offer = {};
    TEXT_FIELDS.forEach((field) => {
      const input = row.querySelector(`[data-sc-field="${field}"]`);
      if (!input) return;
      offer[field] = input.type === 'checkbox' ? input.checked : input.value;
    });
    return offer;
  }

  function groupMinimumForRow(row) {
    if (!row || !row.parentElement) return null;
    const sourceIndex = row.dataset.sourceIndex;
    const totals = Array.from(row.parentElement.querySelectorAll('[data-sc-offer]'))
      .filter((entry) => entry.dataset.sourceIndex === sourceIndex)
      .map((entry) => model().offerTotal(readOfferFromRow(entry)))
      .filter((value) => value !== null && Number.isFinite(value));
    return totals.length ? Math.min(...totals) : null;
  }

  function updateOfferTotal(row) {
    if (!row) return;
    const offer = readOfferFromRow(row);
    const total = model().offerTotal(offer);
    const totalCell = row.querySelector('[data-sc-total]');
    if (totalCell) {
      const value = totalCell.querySelector('.sc-total-cell__value');
      if (value) value.textContent = formatComparisonTotal(total);
      const delta = totalCell.querySelector('.sc-total-cell__delta');
      if (delta) {
        const minimum = groupMinimumForRow(row);
        delta.textContent =
          total !== null && Number.isFinite(total) ? deltaText(total, minimum) : '';
        delta.classList.toggle(
          'sc-total-cell__delta--min',
          total !== null && minimum !== null && total === minimum,
        );
      }
      const note = totalCell.querySelector('.sc-total-cell__note');
      if (note) note.textContent = draftInvalidReason(offer);
    }
    const active = draftInvalidReason(offer) !== '';
    row.classList.toggle('is-invalid', active);
    const offerLabel = row.querySelector('.sc-offer__label');
    if (offerLabel) offerLabel.textContent = offer.supplier || offer.name || 'Вариант';
    TEXT_FIELDS.forEach((field) => {
      const input = row.querySelector(`[data-sc-field="${field}"]`);
      if (!input) return;
      input.setAttribute('aria-label', inputAriaLabel(FIELD_LABELS[field], offer));
      if (field !== 'price' && field !== 'qty') return;
      const reason = active ? fieldInvalidReason(offer, field) : '';
      if (reason) input.setAttribute('aria-invalid', 'true');
      else input.removeAttribute('aria-invalid');
    });
  }

  function ensureModal() {
    let overlay = document.getElementById(MODAL_ID);
    if (overlay) return overlay;
    overlay = makeElement('div', 'modal-overlay supplier-comparison-modal');
    overlay.id = MODAL_ID;
    overlay.setAttribute('role', 'dialog');
    overlay.setAttribute('aria-modal', 'true');
    overlay.setAttribute('aria-labelledby', 'supplier-comparison-title');
    overlay.style.display = 'none';

    const modal = makeElement('div', 'modal modal-xl supplier-comparison__modal');
    const header = makeElement('div', 'modal-header');
    const title = makeElement('h2', '', 'Сравнение поставщиков');
    title.id = 'supplier-comparison-title';
    title.setAttribute('tabindex', '-1');
    header.appendChild(title);
    const closeButton = makeElement('button', 'btn-close', '×');
    closeButton.type = 'button';
    closeButton.setAttribute('aria-label', 'Закрыть');
    closeButton.addEventListener('click', cancelSupplierComparison);
    header.appendChild(closeButton);
    modal.appendChild(header);
    const body = makeElement('div', 'modal-body supplier-comparison__body');
    body.id = 'supplier-comparison-body';
    modal.appendChild(body);
    const footer = makeElement('div', 'modal-footer supplier-comparison__footer');
    footer.id = 'supplier-comparison-footer';
    modal.appendChild(footer);
    overlay.appendChild(modal);
    document.body.appendChild(overlay);

    overlay.addEventListener('input', (event) => {
      const target = event.target;
      if (!target || !target.dataset) return;
      if (target.dataset.scSearch !== undefined) {
        activeSearchQuery = target.value || '';
        activePositionIndex = 0;
        const paged = applySectionFilter(document.getElementById('supplier-comparison-charts'), {
          filter: activeSectionFilter,
          search: activeSearchQuery,
          positionIndex: activePositionIndex,
          navHost: overlay,
        });
        activePositionIndex = paged.index;
        const existingMatrix = document.getElementById('supplier-comparison-matrix');
        if (existingMatrix && activeComparison) {
          const selections = Array.isArray(activeComparison.selectedOffers)
            ? activeComparison.selectedOffers
            : [];
          existingMatrix.replaceWith(
            renderComparisonMatrix(buildComparisonSections(activeComparison, selections), {
              id: 'supplier-comparison-matrix',
              filter: activeSectionFilter,
              search: activeSearchQuery,
              selectable: false,
            }),
          );
        }
        return;
      }
      if (!target.dataset.scField) return;
      updateOfferTotal(target.closest('[data-sc-offer]'));
      updateComparisonCharts({ reorder: false });
    });
    overlay.addEventListener('change', (event) => {
      const target = event.target;
      if (!target || !target.dataset || !target.dataset.scField) return;
      updateOfferTotal(target.closest('[data-sc-offer]'));
      updateComparisonCharts({ reorder: true });
    });
    overlay.addEventListener('click', (event) => {
      const target = event.target;
      if (!target || !target.closest) return;
      const tabBtn = target.closest('[data-sc-tab]');
      if (tabBtn) {
        event.preventDefault();
        const nextTab = normalizeModalTab(tabBtn.dataset.scTab);
        if (nextTab === activeModalTab) return;
        if (activeComparison) {
          activeComparison = collectSupplierComparisonFromEditor(activeComparison);
        }
        activeModalTab = nextTab;
        renderComparisonModal();
        return;
      }
      const filterSupBtn = target.closest('[data-sc-filter-supplier]');
      if (filterSupBtn) {
        event.preventDefault();
        if (activeComparison) {
          activeComparison = collectSupplierComparisonFromEditor(activeComparison);
        }
        activeModalTab = 'positions';
        activeSectionFilter = DEFAULT_SECTION_FILTER;
        activeSearchQuery = filterSupBtn.dataset.scFilterSupplier || '';
        activePositionIndex = 0;
        renderComparisonModal();
        return;
      }
      const stepBtn = target.closest('[data-sc-pos-step]');
      if (stepBtn) {
        event.preventDefault();
        const dir = Number(stepBtn.dataset.scPosStep) || 0;
        const chartsEl = document.getElementById('supplier-comparison-charts');
        const current = applySectionFilter(chartsEl, {
          filter: activeSectionFilter,
          search: activeSearchQuery,
          positionIndex: activePositionIndex,
          navHost: overlay,
        });
        if (current.total > 1) {
          activePositionIndex = (current.index + dir + current.total) % current.total;
          applySectionFilter(chartsEl, {
            filter: activeSectionFilter,
            search: activeSearchQuery,
            positionIndex: activePositionIndex,
            navHost: overlay,
          });
        }
        return;
      }
      const layoutBtn = target.closest('[data-sc-layout]');
      if (layoutBtn) {
        event.preventDefault();
        if (activeComparison) {
          activeComparison = collectSupplierComparisonFromEditor(activeComparison);
        }
        activeViewLayout = layoutBtn.dataset.scLayout === 'matrix' ? 'matrix' : 'cards';
        renderComparisonModal();
        return;
      }
      const jumpBtn = target.closest('[data-sc-jump-source]');
      if (jumpBtn) {
        event.preventDefault();
        const srcIdx = Number(jumpBtn.dataset.scJumpSource);
        if (activeComparison) {
          activeComparison = collectSupplierComparisonFromEditor(activeComparison);
        }
        activeModalTab = 'positions';
        activeViewLayout = 'cards';
        activeSectionFilter = DEFAULT_SECTION_FILTER;
        activeSearchQuery = '';
        const list = Array.isArray(activeComparison && activeComparison.items)
          ? activeComparison.items
          : [];
        const foundIdx = list.findIndex((g) => Number(g.sourceIndex) === srcIdx);
        activePositionIndex = foundIdx >= 0 ? foundIdx : 0;
        renderComparisonModal();
        return;
      }
      const filterButton = target.closest('[data-sc-filter]');
      if (filterButton) {
        event.preventDefault();
        activeSectionFilter = normalizeSectionFilter(filterButton.dataset.scFilter);
        activePositionIndex = 0;
        overlay.querySelectorAll('[data-sc-filter]').forEach((entry) => {
          const isActive = entry.dataset.scFilter === activeSectionFilter;
          entry.setAttribute('aria-pressed', String(isActive));
          entry.classList.toggle('is-active', isActive);
        });
        const paged = applySectionFilter(document.getElementById('supplier-comparison-charts'), {
          filter: activeSectionFilter,
          search: activeSearchQuery,
          positionIndex: activePositionIndex,
          navHost: overlay,
        });
        activePositionIndex = paged.index;
        const existingMatrix = document.getElementById('supplier-comparison-matrix');
        if (existingMatrix && activeComparison) {
          const selections = Array.isArray(activeComparison.selectedOffers)
            ? activeComparison.selectedOffers
            : [];
          existingMatrix.replaceWith(
            renderComparisonMatrix(buildComparisonSections(activeComparison, selections), {
              id: 'supplier-comparison-matrix',
              filter: activeSectionFilter,
              search: activeSearchQuery,
              selectable: false,
            }),
          );
        }
        return;
      }
      const denseButton = target.closest('[data-sc-dense]');
      if (denseButton) {
        event.preventDefault();
        denseMode = !denseMode;
        denseButton.setAttribute('aria-pressed', String(denseMode));
        denseButton.classList.toggle('is-active', denseMode);
        const charts = document.getElementById('supplier-comparison-charts');
        if (charts) charts.classList.toggle('is-dense', denseMode);
        return;
      }
      if (activeMode === 'view') return;
      const addButton = target.closest('[data-sc-add]');
      const removeButton = target.closest('[data-sc-remove]');
      if (!addButton && !removeButton) return;
      event.preventDefault();
      const current = collectSupplierComparisonFromEditor(activeComparison);
      const sourceIndex = Number((addButton || removeButton).dataset.sourceIndex);
      const group = current.items.find((entry) => Number(entry.sourceIndex) === sourceIndex);
      if (!group) return;
      if (addButton) {
        offerSequence += 1;
        const firstOffer = group.offers[0] || {};
        group.offers.push(
          model().createOffer(
            {
              name: firstOffer.name || group.sourceName || '',
              purpose: firstOffer.purpose || '',
              qty: firstOffer.qty || '',
              price: '',
              link: '',
              supplier: '',
              contractConcluded: false,
            },
            `offer-${sourceIndex}-${Date.now()}-${offerSequence}`,
          ),
        );
      } else {
        const offerId = removeButton.dataset.offerId;
        group.offers = group.offers.filter((offer) => String(offer.id) !== String(offerId));
      }
      activeComparison = current;
      renderComparisonModal();
    });
    overlay.addEventListener('keydown', (event) => {
      if (event.key !== 'Escape') return;
      event.preventDefault();
      event.stopPropagation();
      cancelSupplierComparison();
    });
    return overlay;
  }

  function findPurchase(id) {
    const itemsList = state.items;
    if (typeof itemsList === 'undefined' || !Array.isArray(itemsList)) return null;
    return itemsList.find((entry) => String(entry.id) === String(id)) || null;
  }

  function readMappedComparison(item, id) {
    const sc = model();
    const actualFields = state.actualFields || {};
    const fieldName = actualFields.supplierComparison;
    if (!fieldName || !(state.fieldDefs || {})[fieldName]) {
      throw new Error('Не настроено CRM-поле supplierComparison в маппинге администратора');
    }
    const raw = sc.normalizeCrmValue(item[fieldName]);
    const result = sc.readSupplierComparison(raw);
    if (!result.ok) throw new Error(result.error);
    if (
      result.value &&
      result.value.purchaseId != null &&
      String(result.value.purchaseId) !== String(id)
    ) {
      throw new Error('Сравнение сохранено для другой закупки');
    }
    return { fieldName, value: result.value, raw };
  }

  function focusModalHeading(id) {
    if (typeof document === 'undefined') return;
    const overlay = document.getElementById(id);
    if (!overlay) return;
    const heading = overlay.querySelector('.modal-header h2');
    if (!heading) return;
    if (!heading.hasAttribute('tabindex')) heading.setAttribute('tabindex', '-1');
    const run = () => {
      if (typeof heading.focus !== 'function') return;
      try {
        heading.focus();
      } catch (err) {
        // Фокус не критичен для отображения модалки.
      }
    };
    if (typeof setTimeout === 'function') setTimeout(run, 60);
    else run();
  }

  function restoreComparisonFocus() {
    const target = comparisonReturnFocus;
    comparisonReturnFocus = null;
    if (!target || target.isConnected === false) return;
    if (typeof target.focus !== 'function') return;
    try {
      target.focus();
    } catch (err) {
      // Элемент-триггер мог быть удалён из DOM.
    }
  }

  function openSupplierComparison(id, mode) {
    const selectedMode = mode === 'view' ? 'view' : 'edit';
    const opener = typeof document !== 'undefined' ? document.activeElement : null;
    comparisonReturnFocus = opener && opener !== document.body ? opener : null;
    activeComparison = null;
    const numericId = Number(id);
    if (!Number.isSafeInteger(numericId) || numericId <= 0) {
      showError('Некорректный ID закупки');
      return;
    }
    const item = findPurchase(numericId) || findPurchase(id);
    if (!item) {
      showError('Закупка не найдена');
      return;
    }
    try {
      const mapped = readMappedComparison(item, numericId);
      const sc = model();
      let comparison = mapped.value;
      if (!comparison) {
        if (selectedMode === 'view') throw new Error('Сохранённое сравнение пока не создано');
        comparison = sc.createSupplierComparisonTemplate(item, state.actualFields || {}, numericId);
        comparison.status = 'requested';
      } else if (
        (!comparison.items || !comparison.items.length) &&
        comparison.status === 'requested' &&
        selectedMode === 'edit'
      ) {
        const template = sc.createSupplierComparisonTemplate(
          item,
          state.actualFields || {},
          numericId,
        );
        comparison = Object.assign({}, comparison, { items: template.items });
      }
      activeId = numericId;
      activeMode = selectedMode;
      activeComparison = clone(comparison);
      openedComparisonRaw = mapped.raw || '';
      validationErrors = [];
      operationInProgress = false;
      activeSectionFilter = DEFAULT_SECTION_FILTER;
      activeSearchQuery = '';
      activeModalTab = 'positions';
      activePositionIndex = 0;
      activeViewLayout =
        selectedMode === 'view' &&
        (Array.isArray(comparison.items) ? comparison.items.length : 0) >= 2
          ? 'matrix'
          : 'cards';
      denseMode = false;
      renderComparisonModal();
      if (typeof global.openModal === 'function') global.openModal(MODAL_ID, comparisonReturnFocus);
      else ensureModal().style.display = 'flex';
      focusModalHeading(MODAL_ID);
    } catch (err) {
      const message = err.message || 'Не удалось открыть сравнение поставщиков';
      activeComparison = null;
      validationErrors = [message];
      renderSupplierComparisonError(message);
      if (typeof global.showToast === 'function') global.showToast(message, 'error');
      if (typeof global.logAction === 'function') global.logAction(message, 'error');
    }
  }

  function openSupplierComparisonModal(id, mode) {
    return openSupplierComparison(id, mode);
  }

  function openSupplierComparisonView(id) {
    return openSupplierComparison(id, 'view');
  }

  function closeSupplierComparison() {
    if (typeof global.closeModal === 'function') global.closeModal(MODAL_ID);
    else {
      const overlay = document.getElementById(MODAL_ID);
      if (overlay) overlay.style.display = 'none';
    }
    activeComparison = null;
    openedComparisonRaw = '';
    validationErrors = [];
    operationInProgress = false;
    restoreComparisonFocus();
  }

  function cancelSupplierComparison() {
    if (operationInProgress) {
      if (typeof global.showToast === 'function')
        global.showToast('Операция со сравнением уже выполняется', 'error');
      if (typeof global.logAction === 'function')
        global.logAction('Cancel rejected: operation in progress', 'error');
      return;
    }
    closeSupplierComparison();
  }

  async function readFreshPurchase(id) {
    if (
      typeof global.BX24 === 'undefined' ||
      !global.BX24 ||
      typeof global.BX24.callMethod !== 'function'
    ) {
      throw new Error('Bitrix24 API недоступен для проверки конфликтов');
    }
    let result;
    try {
      result = await new Promise((resolve, reject) => {
        try {
          global.BX24.callMethod(
            'crm.item.get',
            { entityTypeId: state.ENTITY_TYPE_ID, id: Number(id) },
            resolve,
          );
        } catch (err) {
          reject(err);
        }
      });
    } catch (err) {
      throw new Error(`Ошибка чтения актуальной закупки: ${err.message || err}`);
    }
    if (!result || (typeof result.error === 'function' ? result.error() : result.error)) {
      const message =
        result && typeof global.getApiErrorMessage === 'function'
          ? global.getApiErrorMessage(result)
          : 'CRM error';
      throw new Error(`Конфликт / ошибка чтения актуальной закупки: ${message}`);
    }
    const data = typeof result.data === 'function' ? result.data() : result.data;
    const purchase = data && (data.item || data);
    if (!purchase || typeof purchase !== 'object')
      throw new Error('Актуальная закупка не получена');
    return purchase;
  }

  async function persistSupplierComparison(id, comparison, options) {
    const sc = model();
    const actualFields = state.actualFields || {};
    const fieldDefs = state.fieldDefs || {};
    const fieldName = actualFields.supplierComparison;
    if (!fieldName || !fieldDefs[fieldName]) {
      throw new Error('Не настроено CRM-поле supplierComparison в маппинге администратора');
    }
    if (
      typeof global.BX24 === 'undefined' ||
      !global.BX24 ||
      typeof global.BX24.callMethod !== 'function'
    ) {
      throw new Error('Bitrix24 API недоступен');
    }
    if (typeof state.ENTITY_TYPE_ID === 'undefined' || !state.ENTITY_TYPE_ID) {
      throw new Error('ENTITY_TYPE_ID не определён');
    }
    const numericId = Number(id);
    if (!Number.isSafeInteger(numericId) || numericId <= 0)
      throw new Error('Некорректный ID закупки');
    const opts = options || {};
    let proposed = comparison;
    if (opts.checkConflict) {
      const latestItem = await readFreshPurchase(numericId);
      const latestRaw = sc.normalizeCrmValue(latestItem[fieldName]);
      const baselineRaw = opts.baselineRaw || '';
      if (String(latestRaw || '') !== String(baselineRaw || '')) {
        const reconciliation = sc.mergeSupplierComparison(
          baselineRaw,
          latestRaw,
          proposed,
          opts.ownedKeys || ['items', 'status', 'updatedAt'],
        );
        if (!reconciliation.ok) throw new Error(reconciliation.error);
        proposed = reconciliation.value;
      }
    }
    const validation = sc.readSupplierComparison(proposed);
    if (!validation.ok) throw new Error(validation.error);
    const serialized = sc.serializeSupplierComparison(proposed);

    let result;
    try {
      result = await new Promise((resolve, reject) => {
        try {
          global.BX24.callMethod(
            'crm.item.update',
            {
              entityTypeId: state.ENTITY_TYPE_ID,
              id: numericId,
              fields: { [fieldName]: serialized },
            },
            resolve,
          );
        } catch (err) {
          reject(err);
        }
      });
    } catch (err) {
      throw new Error(`Ошибка Bitrix24: ${err.message || err}`);
    }
    if (!result) throw new Error('Bitrix24 вернул пустой ответ');
    const apiError =
      typeof result.error === 'function' ? result.error() : result.error ? result.error : null;
    if (apiError) {
      const message =
        typeof global.getApiErrorMessage === 'function'
          ? global.getApiErrorMessage(result)
          : (apiError && (apiError.error_description || apiError.error)) || 'Ошибка CRM';
      throw new Error(message);
    }
    const localItem = findPurchase(numericId) || findPurchase(id);
    if (localItem) localItem[fieldName] = serialized;
    openedComparisonRaw = serialized;
    return proposed;
  }

  function showError(message) {
    const text = message || 'Ошибка сравнения поставщиков';
    if (typeof global.showToast === 'function') global.showToast(text, 'error');
    if (typeof global.logAction === 'function') global.logAction(text, 'error');
    validationErrors = [text];
    if (activeComparison) renderComparisonModal();
    else renderSupplierComparisonError(text);
    if (typeof global.openModal === 'function') global.openModal(MODAL_ID);
    else {
      const overlay = document.getElementById(MODAL_ID);
      if (overlay) overlay.style.display = 'flex';
    }
  }

  function simpleHash(text) {
    let hash = 0;
    const value = String(text || '');
    for (let i = 0; i < value.length; i++) {
      hash = (Math.imul(hash, 31) + value.charCodeAt(i)) | 0;
    }
    return 'h' + (hash >>> 0);
  }

  function tableFingerprint(comparison) {
    return simpleHash(JSON.stringify((comparison && comparison.items) || []));
  }

  function requiredSourceIndices(item) {
    if (!item || typeof model().createSupplierComparisonTemplate !== 'function') return [];
    return model()
      .createSupplierComparisonTemplate(item, state.actualFields || {}, activeId)
      .items.map((group) => Number(group.sourceIndex));
  }

  function validateComparisonForSend(item, comparison) {
    if (!comparison || !Array.isArray(comparison.items) || !comparison.items.length) {
      throw new Error('Нет позиций для отправки');
    }
    const validation = model().readSupplierComparison(comparison);
    if (!validation.ok) throw new Error(validation.error);
    const required = requiredSourceIndices(item);
    required.forEach((sourceIndex) => {
      const group = comparison.items.find((entry) => Number(entry.sourceIndex) === sourceIndex);
      if (!group) throw new Error(`Нет вариантов для позиции ${sourceIndex + 1}`);
    });
    comparison.items.forEach((group, groupIndex) => {
      if (!Array.isArray(group.offers) || !group.offers.length) {
        throw new Error(`Нет вариантов для позиции ${groupIndex + 1}`);
      }
    });
  }

  function notifySupplierComparison(userId, item, managerId, dedupeSuffix) {
    return new Promise((resolve) => {
      if (typeof global.notifySupplierComparisonReady !== 'function') {
        resolve(false);
        return;
      }
      let settled = false;
      const finish = (ok) => {
        if (settled) return;
        settled = true;
        resolve(ok === true);
      };
      try {
        const returned = global.notifySupplierComparisonReady(
          userId,
          item,
          managerId,
          finish,
          dedupeSuffix,
        );
        if (returned && typeof returned.then === 'function') {
          returned.then(finish).catch(() => finish(false));
        } else if (returned === true) {
          finish(true);
        }
      } catch (err) {
        if (typeof global.logAction === 'function') {
          global.logAction('Ошибка отправки сравнения поставщиков: ' + err.message, 'error');
        }
        finish(false);
      }
    });
  }

  async function sendSupplierComparison(id) {
    if (operationInProgress) {
      showError('Операция со сравнением уже выполняется');
      return;
    }
    const targetId = id || activeId;
    if (!targetId) {
      showError('Закупка не указана');
      return;
    }
    const item = findPurchase(targetId);
    if (!item) {
      showError('Закупка не найдена');
      return;
    }

    let current;
    let savedToCrm = false;
    try {
      if (activeComparison) current = collectSupplierComparisonFromEditor(activeComparison);
      else {
        const mapped = readMappedComparison(item, targetId);
        if (!mapped.value) throw new Error('Сохранённое сравнение пока не создано');
        current = clone(mapped.value);
      }
      const incomingFingerprint = tableFingerprint(current);
      const repeatedUnchangedSend =
        current.status === 'sent' && current.sentContentFingerprint === incomingFingerprint;
      current.status = 'saved';
      current.updatedAt = repeatedUnchangedSend ? current.updatedAt : new Date().toISOString();
      current.purchaseId = Number(targetId) || current.purchaseId;
      validateComparisonForSend(item, current);
      activeComparison = current;
      operationInProgress = true;
      renderComparisonModal();
      current = await persistSupplierComparison(targetId, current, {
        checkConflict: true,
        baselineRaw: openedComparisonRaw,
        ownedKeys: ['items', 'status', 'updatedAt', 'sentAt', 'sentContentFingerprint'],
      });
      savedToCrm = true;

      let recipientId = null;
      if (current.requestedBy != null && current.requestedBy !== '') {
        const rawRequestedBy = Array.isArray(current.requestedBy)
          ? current.requestedBy[0]
          : current.requestedBy;
        recipientId = parseInt(rawRequestedBy, 10) || null;
      }
      if (!recipientId && typeof global.resolveDeptHeadId === 'function') {
        recipientId = parseInt(global.resolveDeptHeadId(item, true), 10) || null;
      }
      if (!recipientId) {
        if (typeof global.showToast === 'function') {
          global.showToast(
            'Сравнение сохранено, но не определён экономист для уведомления',
            'error',
          );
        }
        validationErrors = ['Сравнение сохранено, но не определён экономист для уведомления'];
        return;
      }

      const managerId = state.currentUser ? parseInt(state.currentUser.ID, 10) || null : null;
      const contentFingerprint = tableFingerprint(current);
      const notificationOk = await notifySupplierComparison(
        recipientId,
        item,
        managerId,
        contentFingerprint,
      );
      if (!notificationOk) {
        if (typeof global.showToast === 'function') {
          global.showToast('Сравнение сохранено, но уведомление экономисту не отправлено', 'error');
        }
        validationErrors = ['Сравнение сохранено, но уведомление экономисту не отправлено'];
        return;
      }

      current.status = 'sent';
      current.sentAt =
        repeatedUnchangedSend && current.sentAt ? current.sentAt : new Date().toISOString();
      current.sentContentFingerprint = contentFingerprint;
      try {
        await persistSupplierComparison(targetId, current);
      } catch (err) {
        if (typeof global.showToast === 'function') {
          global.showToast(
            'Уведомление отправлено, но статус сравнения не обновлён: ' + (err.message || err),
            'error',
          );
        }
        validationErrors = ['Уведомление отправлено, но статус сравнения не обновлён'];
        return;
      }
      activeComparison = current;
      validationErrors = [];
      if (typeof global.showToast === 'function') global.showToast('Данные отправлены экономисту');
    } catch (err) {
      const message = err.message || 'Не удалось отправить сравнение';
      if (typeof global.showToast === 'function') {
        global.showToast(
          savedToCrm
            ? `Сравнение сохранено, но не удалось завершить отправку: ${message}`
            : `Ошибка сохранения сравнения: ${message}`,
          'error',
        );
      }
      if (typeof global.logAction === 'function') global.logAction(message, 'error');
      validationErrors = [message];
    } finally {
      operationInProgress = false;
      if (activeComparison) renderComparisonModal();
    }
  }

  async function saveSupplierComparison(id) {
    if (operationInProgress) {
      showError('Операция со сравнением уже выполняется');
      return;
    }
    const targetId = id || activeId;
    if (!targetId || !activeComparison) {
      showError('Сравнение не открыто');
      return;
    }
    const current = collectSupplierComparisonFromEditor(activeComparison);
    current.status = 'saved';
    current.updatedAt = new Date().toISOString();
    activeComparison = current;
    operationInProgress = true;
    renderComparisonModal();
    try {
      const validation = model().readSupplierComparison(current);
      if (!validation.ok) throw new Error(validation.error);
      const saved = await persistSupplierComparison(targetId, current, {
        checkConflict: true,
        baselineRaw: openedComparisonRaw,
        ownedKeys: ['items', 'status', 'updatedAt'],
      });
      activeComparison = saved || current;
      validationErrors = [];
      if (typeof global.showToast === 'function') global.showToast('Сравнение сохранено');
      if (typeof global.render === 'function') global.render();
    } catch (err) {
      showError(err.message || 'Не удалось сохранить сравнение');
    } finally {
      operationInProgress = false;
      renderComparisonModal();
    }
  }

  const SELECTION_MODAL_ID = 'modal-supplier-comparison-selection';
  let selectionId = null;
  let selectionComparison = null;
  let selectionSelectedOffers = [];
  let selectionValidation = [];
  let selectionInProgress = false;
  let selectionBaseline = null;
  let selectionOriginalComparisonRaw = '';

  function isValidSupplierLink(value) {
    if (!value || !String(value).trim()) return true;
    if (typeof global.isSafeHttpUrl === 'function')
      return global.isSafeHttpUrl(String(value).trim());
    try {
      const parsed = new URL(String(value).trim());
      return parsed.protocol === 'http:' || parsed.protocol === 'https:';
    } catch (err) {
      return false;
    }
  }

  function isValidChosenOffer(offer) {
    if (!offer || typeof offer !== 'object') return false;
    const price = model().parseComparisonAmount(offer.price);
    const qty = model().parseComparisonAmount(offer.qty);
    return (
      typeof offer.name === 'string' &&
      typeof offer.purpose === 'string' &&
      typeof offer.link === 'string' &&
      typeof offer.supplier === 'string' &&
      typeof offer.contractConcluded === 'boolean' &&
      price !== null &&
      Number.isFinite(price) &&
      price >= 0 &&
      qty !== null &&
      Number.isFinite(qty) &&
      qty > 0 &&
      isValidSupplierLink(offer.link)
    );
  }

  function optionLabel(offer) {
    const total = model().offerTotal(offer);
    const supplier = offer.supplier || offer.name || 'Вариант';
    const contract = offer.contractConcluded ? 'договор заключён' : 'договор не заключён';
    return `${supplier} — ${offer.name || ''} — ${formatComparisonTotal(total)} — ${contract}`;
  }

  function cheapestValidOffer(offers) {
    return offers
      .filter(isValidChosenOffer)
      .slice()
      .sort((a, b) => model().offerTotal(a) - model().offerTotal(b))[0];
  }

  function ensureSelectionModal() {
    let overlay = document.getElementById(SELECTION_MODAL_ID);
    if (overlay) return overlay;
    overlay = makeElement('div', 'modal-overlay supplier-comparison-selection-modal');
    overlay.id = SELECTION_MODAL_ID;
    overlay.setAttribute('role', 'dialog');
    overlay.setAttribute('aria-modal', 'true');
    overlay.setAttribute('aria-labelledby', 'supplier-comparison-selection-title');
    overlay.style.display = 'none';
    const modal = makeElement('div', 'modal modal-xl supplier-comparison__modal');
    const header = makeElement('div', 'modal-header');
    const title = makeElement('h2', '', 'Выбор поставщиков');
    title.id = 'supplier-comparison-selection-title';
    title.setAttribute('tabindex', '-1');
    header.appendChild(title);
    const closeButton = makeElement('button', 'btn-close', '×');
    closeButton.type = 'button';
    closeButton.setAttribute('aria-label', 'Закрыть');
    closeButton.addEventListener('click', closeSupplierComparisonSelection);
    header.appendChild(closeButton);
    modal.appendChild(header);
    const body = makeElement('div', 'modal-body supplier-comparison__body');
    body.id = 'supplier-comparison-selection-body';
    modal.appendChild(body);
    const footer = makeElement('div', 'modal-footer');
    footer.id = 'supplier-comparison-selection-footer';
    modal.appendChild(footer);
    overlay.appendChild(modal);
    document.body.appendChild(overlay);

    overlay.addEventListener('input', (event) => {
      const target = event.target;
      if (!target || !target.dataset || target.dataset.scSearch === undefined) return;
      selectionSearchQuery = target.value || '';
      selectionPositionIndex = 0;
      const paged = applySectionFilter(
        document.getElementById('supplier-comparison-selection-sections'),
        {
          filter: selectionFilter,
          search: selectionSearchQuery,
          positionIndex: selectionPositionIndex,
          navHost: overlay,
        },
      );
      selectionPositionIndex = paged.index;
      const existingMatrix = document.getElementById('supplier-comparison-selection-matrix');
      if (existingMatrix && selectionComparison) {
        existingMatrix.replaceWith(
          renderComparisonMatrix(
            buildComparisonSections(selectionComparison, selectionSelectedOffers),
            {
              id: 'supplier-comparison-selection-matrix',
              filter: selectionFilter,
              search: selectionSearchQuery,
              selectable: true,
            },
          ),
        );
      }
    });
    overlay.addEventListener('change', (event) => {
      const target = event.target;
      if (!target || !target.dataset || !target.dataset.scSelectGroup) return;
      const sourceIndex = Number(target.dataset.scSelectGroup);
      selectionSelectedOffers = selectionSelectedOffers.filter(
        (entry) => Number(entry.sourceIndex) !== sourceIndex,
      );
      if (target.value) selectionSelectedOffers.push({ sourceIndex, offerId: target.value });
      renderSupplierComparisonSelection();
    });
    overlay.addEventListener('click', (event) => {
      const target = event.target;
      if (!target || !target.closest) return;
      const tabBtn = target.closest('[data-sc-tab]');
      if (tabBtn) {
        event.preventDefault();
        const nextTab = normalizeModalTab(tabBtn.dataset.scTab);
        if (nextTab === selectionModalTab) return;
        selectionModalTab = nextTab;
        renderSupplierComparisonSelection();
        return;
      }
      const filterSupBtn = target.closest('[data-sc-filter-supplier]');
      if (filterSupBtn) {
        event.preventDefault();
        selectionModalTab = 'positions';
        selectionFilter = DEFAULT_SECTION_FILTER;
        selectionSearchQuery = filterSupBtn.dataset.scFilterSupplier || '';
        selectionPositionIndex = 0;
        renderSupplierComparisonSelection();
        return;
      }
      const stepBtn = target.closest('[data-sc-pos-step]');
      if (stepBtn) {
        event.preventDefault();
        const dir = Number(stepBtn.dataset.scPosStep) || 0;
        const sectionsEl = document.getElementById('supplier-comparison-selection-sections');
        const current = applySectionFilter(sectionsEl, {
          filter: selectionFilter,
          search: selectionSearchQuery,
          positionIndex: selectionPositionIndex,
          navHost: overlay,
        });
        if (current.total > 1) {
          selectionPositionIndex = (current.index + dir + current.total) % current.total;
          applySectionFilter(sectionsEl, {
            filter: selectionFilter,
            search: selectionSearchQuery,
            positionIndex: selectionPositionIndex,
            navHost: overlay,
          });
        }
        return;
      }
      const layoutBtn = target.closest('[data-sc-layout]');
      if (layoutBtn) {
        event.preventDefault();
        selectionViewLayout = layoutBtn.dataset.scLayout === 'matrix' ? 'matrix' : 'cards';
        renderSupplierComparisonSelection();
        return;
      }
      const batchMinBtn = target.closest('[data-sc-batch-min]');
      if (batchMinBtn) {
        event.preventDefault();
        if (selectionComparison) {
          selectionSelectedOffers = materializeSelections(selectionComparison, []);
          renderSupplierComparisonSelection();
        }
        return;
      }
      const pickSupBtn = target.closest('[data-sc-pick-supplier]');
      if (pickSupBtn && selectionComparison) {
        event.preventDefault();
        const supName = pickSupBtn.dataset.scPickSupplier;
        const supRows = buildSupplierSummaryRows(
          buildComparisonSections(selectionComparison, selectionSelectedOffers),
        );
        const match = supRows.find((entry) => entry.supplier === supName);
        if (match && Array.isArray(match.bestOffers)) {
          const chosenMap = new Map(
            selectionSelectedOffers.map((entry) => [Number(entry.sourceIndex), entry.offerId]),
          );
          match.bestOffers.forEach(({ sourceIndex, offerId }) => {
            const group = (selectionComparison.items || []).find(
              (g) => Number(g.sourceIndex) === Number(sourceIndex),
            );
            const offer = group
              ? (group.offers || []).find((o) => String(o.id) === String(offerId))
              : null;
            if (offer && isValidChosenOffer(offer)) {
              chosenMap.set(Number(sourceIndex), String(offerId));
            }
          });
          selectionSelectedOffers = Array.from(chosenMap.entries()).map(
            ([sourceIndex, offerId]) => ({
              sourceIndex,
              offerId,
            }),
          );
          renderSupplierComparisonSelection();
        }
        return;
      }
      const matrixPick = target.closest('[data-sc-matrix-pick]');
      if (matrixPick) {
        event.preventDefault();
        const sourceIndex = Number(matrixPick.dataset.sourceIndex);
        const offerId = String(matrixPick.dataset.offerId || '');
        if (!Number.isNaN(sourceIndex) && offerId) {
          selectionSelectedOffers = selectionSelectedOffers.filter(
            (entry) => Number(entry.sourceIndex) !== sourceIndex,
          );
          selectionSelectedOffers.push({ sourceIndex, offerId });
          renderSupplierComparisonSelection();
        }
        return;
      }
      const jumpBtn = target.closest('[data-sc-jump-source]');
      if (jumpBtn) {
        event.preventDefault();
        const srcIdx = Number(jumpBtn.dataset.scJumpSource);
        selectionModalTab = 'positions';
        selectionViewLayout = 'cards';
        selectionFilter = DEFAULT_SECTION_FILTER;
        selectionSearchQuery = '';
        const list = Array.isArray(selectionComparison && selectionComparison.items)
          ? selectionComparison.items
          : [];
        const foundIdx = list.findIndex((g) => Number(g.sourceIndex) === srcIdx);
        selectionPositionIndex = foundIdx >= 0 ? foundIdx : 0;
        renderSupplierComparisonSelection();
        return;
      }
      const filterBtn = target.closest('[data-sc-filter]');
      if (filterBtn) {
        event.preventDefault();
        selectionFilter = normalizeSectionFilter(filterBtn.dataset.scFilter);
        selectionPositionIndex = 0;
        renderSupplierComparisonSelection();
        return;
      }
      const selectableRow = target.closest('[data-sc-chart-selectable="1"][data-offer-id]');
      if (selectableRow) {
        const chartSection = selectableRow.closest('.sc-chart');
        const sourceIndex = chartSection ? Number(chartSection.dataset.sourceIndex) : NaN;
        const offerId = String(selectableRow.dataset.offerId || '');
        if (!Number.isNaN(sourceIndex) && offerId) {
          selectionSelectedOffers = selectionSelectedOffers.filter(
            (entry) => Number(entry.sourceIndex) !== sourceIndex,
          );
          selectionSelectedOffers.push({ sourceIndex, offerId });
          renderSupplierComparisonSelection();
        }
        return;
      }
    });
    overlay.addEventListener('keydown', (event) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        event.stopPropagation();
        closeSupplierComparisonSelection();
        return;
      }
      if (event.key === 'Enter' || event.key === ' ') {
        const selectableRow =
          event.target && event.target.closest
            ? event.target.closest('[data-sc-chart-selectable="1"][data-offer-id]')
            : null;
        if (selectableRow) {
          event.preventDefault();
          selectableRow.click();
        }
      }
    });
    return overlay;
  }

  function renderSupplierComparisonSelection() {
    const overlay = ensureSelectionModal();
    const body = overlay.querySelector('#supplier-comparison-selection-body');
    const footer = overlay.querySelector('#supplier-comparison-selection-footer');
    body.replaceChildren();
    footer.replaceChildren();
    if (!selectionComparison) return;

    const summary = summaryForComparison(selectionComparison, selectionSelectedOffers);
    const action = actionState('select', summary, { inProgress: selectionInProgress });

    const kpi = makeElement('div', 'sc-kpi');
    kpi.id = 'supplier-comparison-selection-kpi';
    kpi.setAttribute('role', 'status');
    kpi.setAttribute('aria-live', 'polite');
    fillKpi(kpi, summary, 'select');
    body.appendChild(kpi);

    body.appendChild(
      makeElement(
        'p',
        'sc-instructions',
        'Выберите одного поставщика по каждой позиции. Можно нажать прямо на полосу графика или выбрать из списка.',
      ),
    );
    const validation = makeElement('div', 'sc-validation');
    validation.setAttribute('role', 'alert');
    if (selectionValidation.length) {
      validation.appendChild(makeElement('strong', '', 'Проверьте выбор:'));
      const list = document.createElement('ul');
      selectionValidation.forEach((message) => list.appendChild(makeElement('li', '', message)));
      validation.appendChild(list);
    }
    body.appendChild(validation);

    const sectionModels = buildComparisonSections(selectionComparison, selectionSelectedOffers);
    const supplierCount = buildSupplierSummaryRows(sectionModels).length;
    const currentTab = normalizeModalTab(selectionModalTab);
    body.appendChild(renderModalTabs(currentTab, sectionModels.length, supplierCount));

    if (currentTab === 'suppliers') {
      body.appendChild(
        renderSuppliersAnalyticsPanel(sectionModels, 'supplier-comparison-selection-overview', {
          selectable: true,
        }),
      );
    } else {
      body.appendChild(
        renderSectionToolbar(sectionModels, {
          filter: selectionFilter,
          search: selectionSearchQuery,
          layout: selectionViewLayout,
          batchMin: true,
        }),
      );

      if (selectionViewLayout === 'matrix') {
        body.appendChild(
          renderComparisonMatrix(sectionModels, {
            id: 'supplier-comparison-selection-matrix',
            filter: selectionFilter,
            search: selectionSearchQuery,
            selectable: true,
          }),
        );
      }

      const sections = makeElement('div', 'sc-sections');
      sections.id = 'supplier-comparison-selection-sections';
      sections.hidden = selectionViewLayout === 'matrix';
      sections.appendChild(
        renderComparisonSections(selectionComparison, {
          mode: 'select',
          selections: selectionSelectedOffers,
          charts: true,
          editor: false,
          selectControl: true,
        }),
      );
      body.appendChild(sections);
      const paged = applySectionFilter(sections, {
        filter: selectionFilter,
        search: selectionSearchQuery,
        positionIndex: selectionPositionIndex,
        navHost: body,
      });
      selectionPositionIndex = paged.index;
    }

    const reason = makeElement('span', 'sc-action-reason', action.reason || '');
    reason.id = 'supplier-comparison-selection-action-reason';
    reason.setAttribute('aria-live', 'polite');
    if (action.reason) footer.appendChild(reason);
    const cancelButton = makeElement('button', 'btn', 'Отмена');
    cancelButton.type = 'button';
    cancelButton.addEventListener('click', closeSupplierComparisonSelection);
    footer.appendChild(cancelButton);
    const confirmButton = makeElement('button', 'btn nova-rainbow-hover', action.label);
    confirmButton.type = 'button';
    confirmButton.dataset.scPrimary = '';
    confirmButton.disabled = action.disabled;
    confirmButton.setAttribute('aria-describedby', reason.id);
    confirmButton.addEventListener('click', () => submitSupplierComparisonSelection(selectionId));
    footer.appendChild(confirmButton);
  }

  function collectSupplierComparisonSelections() {
    if (typeof document === 'undefined') return [];
    const overlay = document.getElementById(SELECTION_MODAL_ID);
    if (!overlay) return [];
    return Array.from(overlay.querySelectorAll('[data-sc-select-group]'))
      .filter((select) => select.value)
      .map((select) => ({
        sourceIndex: Number(select.dataset.scSelectGroup),
        offerId: select.value,
      }));
  }

  function openSupplierComparisonSelection(id) {
    const opener = typeof document !== 'undefined' ? document.activeElement : null;
    if (selectionInProgress) {
      const message = 'Операция выбора поставщиков уже выполняется';
      if (typeof global.showToast === 'function') global.showToast(message, 'error');
      if (typeof global.logAction === 'function') global.logAction(message, 'error');
      return;
    }
    if (state.currentRole !== 'econ' && state.currentRole !== 'admin') {
      showError('Выбрать поставщиков может экономист или администратор');
      return;
    }
    const targetId = parseInt(id, 10);
    if (!targetId) {
      showError('Некорректный ID закупки');
      return;
    }
    const item = findPurchase(targetId);
    if (!item) {
      showError('Закупка не найдена');
      return;
    }
    try {
      const mapped = readMappedComparison(item, targetId);
      const comparison = mapped.value;
      if (!comparison) throw new Error('Сравнение поставщиков ещё не создано');
      if (comparison.status !== 'sent' && comparison.status !== 'selected') {
        throw new Error('Менеджер ещё не отправил сравнение поставщиков');
      }
      selectionId = targetId;
      selectionComparison = clone(comparison);
      selectionOriginalComparisonRaw = mapped.raw || '';
      selectionBaseline = clone(item);
      selectionSelectedOffers = Array.isArray(comparison.selectedOffers)
        ? comparison.selectedOffers.map((entry) => ({
            sourceIndex: Number(entry.sourceIndex),
            offerId: String(entry.offerId || ''),
          }))
        : [];
      // Материализуем предвыбор минимума в состояние, чтобы счётчик KPI и
      // видимые значения select-ов всегда совпадали.
      selectionSelectedOffers = materializeSelections(selectionComparison, selectionSelectedOffers);
      selectionValidation = [];
      selectionFilter = DEFAULT_SECTION_FILTER;
      selectionSearchQuery = '';
      selectionModalTab = 'positions';
      selectionPositionIndex = 0;
      selectionViewLayout =
        (Array.isArray(comparison.items) ? comparison.items.length : 0) >= 2 ? 'matrix' : 'cards';

      const required = model()
        .createSupplierComparisonTemplate(item, state.actualFields || {}, targetId)
        .items.map((group) => Number(group.sourceIndex));
      required.forEach((sourceIndex) => {
        const group = selectionComparison.items.find(
          (entry) => Number(entry.sourceIndex) === sourceIndex,
        );
        if (!group) throw new Error(`Нет вариантов для позиции ${sourceIndex + 1}`);
      });
      renderSupplierComparisonSelection();
      if (typeof global.openModal === 'function')
        global.openModal(SELECTION_MODAL_ID, opener && opener !== document.body ? opener : null);
      else overlayShow(SELECTION_MODAL_ID);
      focusModalHeading(SELECTION_MODAL_ID);
    } catch (err) {
      showError(err.message || 'Не удалось открыть выбор поставщиков');
    }
  }

  function overlayShow(id) {
    const overlay = document.getElementById(id);
    if (overlay) overlay.style.display = 'flex';
  }

  function closeSupplierComparisonSelection() {
    if (typeof global.closeModal === 'function') global.closeModal(SELECTION_MODAL_ID);
    else {
      const overlay = document.getElementById(SELECTION_MODAL_ID);
      if (overlay) overlay.style.display = 'none';
    }
    selectionComparison = null;
    selectionId = null;
    selectionSelectedOffers = [];
    selectionValidation = [];
    selectionBaseline = null;
    selectionOriginalComparisonRaw = '';
    selectionInProgress = false;
  }

  async function crmUpdatePurchase(id, fields) {
    if (
      typeof global.BX24 === 'undefined' ||
      !global.BX24 ||
      typeof global.BX24.callMethod !== 'function'
    ) {
      throw new Error('Bitrix24 API недоступен');
    }
    if (typeof state.ENTITY_TYPE_ID === 'undefined' || !state.ENTITY_TYPE_ID) {
      throw new Error('ENTITY_TYPE_ID не определён');
    }
    let result;
    try {
      result = await new Promise((resolve, reject) => {
        try {
          global.BX24.callMethod(
            'crm.item.update',
            { entityTypeId: state.ENTITY_TYPE_ID, id: parseInt(id, 10), fields },
            resolve,
          );
        } catch (err) {
          reject(err);
        }
      });
    } catch (err) {
      throw new Error(`Ошибка Bitrix24: ${err.message || err}`);
    }
    if (!result) throw new Error('Bitrix24 вернул пустой ответ');
    const apiError = typeof result.error === 'function' ? result.error() : result.error || null;
    if (apiError) {
      const message =
        typeof global.getApiErrorMessage === 'function'
          ? global.getApiErrorMessage(result)
          : (apiError && (apiError.error_description || apiError.error)) || 'Ошибка CRM';
      throw new Error(message);
    }
    return result;
  }

  function repeatedApprovalNotification(userId, item) {
    return new Promise((resolve) => {
      if (!userId || typeof global.notifyApprovalNeeded !== 'function') {
        resolve(false);
        return;
      }
      let settled = false;
      const finish = (ok) => {
        if (settled) return;
        settled = true;
        resolve(ok === true);
      };
      try {
        const returned = global.notifyApprovalNeeded(userId, item, finish);
        if (returned && typeof returned.then === 'function')
          returned.then(finish).catch(() => finish(false));
      } catch (err) {
        if (typeof global.logAction === 'function')
          global.logAction('Ошибка повторного согласования: ' + err.message, 'error');
        finish(false);
      }
    });
  }

  function jsonEqual(a, b) {
    return JSON.stringify(a == null ? null : a) === JSON.stringify(b == null ? null : b);
  }

  function groupApprovalNotification(item) {
    return new Promise((resolve) => {
      if (typeof global.groupStatusNotify !== 'function') {
        resolve(false);
        return;
      }
      let settled = false;
      const finish = (ok) => {
        if (settled) return;
        settled = true;
        resolve(ok === true);
      };
      try {
        const returned = global.groupStatusNotify(item, 'sent_to_approval', undefined, finish);
        if (returned && typeof returned.then === 'function')
          returned.then(finish).catch(() => finish(false));
      } catch (err) {
        if (typeof global.logAction === 'function')
          global.logAction('Групповое уведомление не отправлено: ' + err.message, 'error');
        finish(false);
      }
    });
  }

  async function submitSupplierComparisonSelection(id) {
    if (selectionInProgress) {
      const message = 'Операция выбора поставщиков уже выполняется';
      if (typeof global.showToast === 'function') global.showToast(message, 'error');
      if (typeof global.logAction === 'function') global.logAction(message, 'error');
      return;
    }
    if (state.currentRole !== 'econ' && state.currentRole !== 'admin') {
      selectionValidation = ['Недостаточно прав для выбора поставщиков'];
      renderSupplierComparisonSelection();
      return;
    }
    const targetId = id || selectionId;
    let item = findPurchase(targetId);
    if (!item) {
      selectionValidation = ['Закупка не найдена'];
      renderSupplierComparisonSelection();
      return;
    }
    let payload;
    selectionInProgress = true;
    renderSupplierComparisonSelection();
    try {
      if (!selectionComparison) throw new Error('Сравнение поставщиков не загружено');
      if (selectionComparison.status === 'selected') {
        throw new Error('Выбор уже отправлен; повторный выбор требует подтверждения');
      } else if (selectionComparison.status !== 'sent') {
        throw new Error('Менеджер ещё не отправил сравнение поставщиков');
      }
      const selectedOffers = collectSupplierComparisonSelections();
      const mapping = state.actualFields || {};
      const fieldDefs = state.fieldDefs || {};
      const stageId =
        typeof global.getStageIdByName === 'function'
          ? global.getStageIdByName('согласование условий') ||
            global.getStageIdByName('согласование')
          : null;
      if (!stageId) throw new Error('Не найдена стадия «Согласование условий»');
      const latestItem = await readFreshPurchase(targetId);
      const comparisonField = mapping.supplierComparison;
      const latestComparisonRaw = comparisonField
        ? model().normalizeCrmValue(latestItem[comparisonField])
        : '';
      if (String(latestComparisonRaw || '') !== String(selectionOriginalComparisonRaw || '')) {
        throw new Error(
          'Конфликт: сравнение было изменено другим пользователем; обновите страницу',
        );
      }
      if (selectionBaseline && selectionBaseline.stageId !== latestItem.stageId) {
        throw new Error('Конфликт: стадия закупки уже изменена; выбор не отправлен');
      }
      const stageName = String(
        (state.spStages &&
          state.spStages[latestItem.stageId] &&
          state.spStages[latestItem.stageId].name) ||
          '',
      )
        .toLowerCase()
        .replace(/ё/g, 'е');
      if (!stageName.includes('корректировк')) {
        throw new Error('Конфликт: закупка уже не находится в стадии корректировки');
      }
      const needOtherSuppliersField = mapping.needOtherSuppliers;
      if (
        needOtherSuppliersField &&
        selectionBaseline &&
        !jsonEqual(latestItem[needOtherSuppliersField], selectionBaseline[needOtherSuppliersField])
      ) {
        throw new Error('Конфликт: запрос на рассмотрение поставщиков был изменён');
      }
      const protectedKeys = [
        'detailName',
        'detailPurpose',
        'detailPrice',
        'detailQty',
        'detailLink',
        'detailSupplier',
        'amountProduct',
      ].map((key) => mapping[key]);
      if (mapping.contractConcluded) protectedKeys.push(mapping.contractConcluded);
      protectedKeys.filter(Boolean).forEach((crmKey) => {
        if (selectionBaseline && !jsonEqual(latestItem[crmKey], selectionBaseline[crmKey])) {
          throw new Error(`Конфликт: поле ${crmKey} было изменено другим пользователем`);
        }
      });
      if (selectionBaseline && !jsonEqual(latestItem.stageId, selectionBaseline.stageId)) {
        throw new Error('Конфликт: стадия закупки была изменена');
      }

      const required = model()
        .createSupplierComparisonTemplate(latestItem, mapping, targetId)
        .items.map((group) => Number(group.sourceIndex));
      required.forEach((sourceIndex) => {
        if (!selectedOffers.some((entry) => Number(entry.sourceIndex) === sourceIndex)) {
          throw new Error(`Нет выбранного поставщика для позиции ${sourceIndex + 1}`);
        }
      });
      payload = model().buildSupplierComparisonCrmUpdate(
        latestItem,
        selectionComparison,
        selectedOffers,
        mapping,
        fieldDefs,
        stageId,
        state.currentUser ? state.currentUser.ID : null,
      );
      item = latestItem;
      // Ensure any invalid selected offer is rejected before any CRM request.
      // buildSupplierComparisonCrmUpdate performs full validation.
    } catch (err) {
      selectionValidation = [err.message || 'Некорректный выбор'];
      if (typeof global.showToast === 'function') global.showToast(selectionValidation[0], 'error');
      if (typeof global.logAction === 'function') global.logAction(selectionValidation[0], 'error');
      selectionInProgress = false;
      renderSupplierComparisonSelection();
      return;
    }

    try {
      await crmUpdatePurchase(targetId, payload.fields);
    } catch (err) {
      selectionValidation = [err.message || 'Не удалось обновить закупку'];
      if (typeof global.showToast === 'function') global.showToast(selectionValidation[0], 'error');
      if (typeof global.logAction === 'function') global.logAction(selectionValidation[0], 'error');
      selectionInProgress = false;
      renderSupplierComparisonSelection();
      return;
    }

    Object.keys(payload.fields).forEach((key) => {
      if (key === 'stageId') item.stageId = payload.fields[key];
      else item[key] = payload.fields[key];
    });
    if (typeof global.render === 'function') global.render();

    let recipientId = null;
    if (payload.comparison.requestedBy != null && payload.comparison.requestedBy !== '') {
      const rawRequestedBy = Array.isArray(payload.comparison.requestedBy)
        ? payload.comparison.requestedBy[0]
        : payload.comparison.requestedBy;
      recipientId = parseInt(rawRequestedBy, 10) || null;
    }
    if (!recipientId && typeof global.resolveDeptHeadId === 'function') {
      recipientId = parseInt(global.resolveDeptHeadId(item, true), 10) || null;
    }

    let notificationOk = false;
    if (recipientId) {
      notificationOk = await repeatedApprovalNotification(recipientId, item);
      if (!notificationOk && typeof global.logAction === 'function') {
        global.logAction('Данные обновлены, но уведомление экономисту не отправлено', 'error');
      }
    } else if (typeof global.logAction === 'function') {
      global.logAction(
        'Данные обновлены, но не определён экономист для повторного согласования',
        'error',
      );
    }

    const groupNotificationOk = await groupApprovalNotification(item);
    if (!groupNotificationOk && typeof global.logAction === 'function') {
      global.logAction('Данные обновлены, но групповое уведомление не отправлено', 'error');
    }

    closeSupplierComparisonSelection();
    if (typeof global.showToast === 'function') {
      if (notificationOk && groupNotificationOk) {
        global.showToast('Данные отправлены на повторное согласование');
      } else {
        const failed = [];
        if (!notificationOk) failed.push('уведомление экономисту');
        if (!groupNotificationOk) failed.push('групповое уведомление');
        global.showToast(
          `Данные обновлены и стадия изменена, но не отправлено: ${failed.join(', ')}`,
          'error',
        );
      }
    }
    if (typeof global.loadAllData === 'function') global.loadAllData();
  }

  const api = {
    openSupplierComparison,
    openSupplierComparisonModal,
    openSupplierComparisonView,
    closeSupplierComparison,
    cancelSupplierComparison,
    saveSupplierComparison,
    sendSupplierComparison,
    openSupplierComparisonSelection,
    submitSupplierComparisonSelection,
    closeSupplierComparisonSelection,
    persistSupplierComparison,
    renderSupplierComparisonTable,
    renderSupplierComparisonCharts,
    renderSupplierComparisonModal: renderComparisonModal,
    collectSupplierComparisonFromEditor,
    formatComparisonTotal,
    formatComparisonPercent,
    findPurchase,
    chartInvalidReason,
    fieldInvalidReason,
    buildChartRows,
    sortChartRows,
    computeDelta,
    deltaText,
    verdictText,
    coverageSummary,
    summaryForComparison,
    summaryText,
    summaryKpis,
    kpiText,
    buildComparisonSections,
    buildSupplierSummaryRows,
    buildSupplierAnalytics,
    normalizeModalTab,
    EDITOR_FIELDS,
    MODAL_TABS,
    matchesSectionSearch,
    materializeSelections,
    countInvalidOffers,
    actionState,
    scaleForTotal,
    pluralizeRu,
    positionsCountText,
    selectionCounterText,
    offerDisplayName,
    inputAriaLabel,
    offerBadges,
    contractLabel,
    sectionHasContract,
    sectionHasSelection,
    sectionNeedsAttention,
    normalizeSectionFilter,
    sectionMatchesFilter,
    filterComparisonSections,
    filterCounts,
    SECTION_FILTERS,
    DEFAULT_SECTION_FILTER,
    FOOTER_LABELS,
    MODAL_ID,
  };

  if (typeof global !== 'undefined') {
    global.openSupplierComparison = openSupplierComparison;
    global.openSupplierComparisonModal = openSupplierComparisonModal;
    global.openSupplierComparisonView = openSupplierComparisonView;
    global.closeSupplierComparison = closeSupplierComparison;
    global.cancelSupplierComparison = cancelSupplierComparison;
    global.saveSupplierComparison = saveSupplierComparison;
    global.sendSupplierComparison = sendSupplierComparison;
    global.openSupplierComparisonSelection = openSupplierComparisonSelection;
    global.submitSupplierComparisonSelection = submitSupplierComparisonSelection;
    global.closeSupplierComparisonSelection = closeSupplierComparisonSelection;
    global.renderSupplierComparisonTable = renderSupplierComparisonTable;
    global.renderSupplierComparisonCharts = renderSupplierComparisonCharts;
  }
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
