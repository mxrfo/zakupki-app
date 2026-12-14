(function (global) {
  'use strict';

  const MODAL_ID = 'modal-supplier-comparison';
  const FIELD_LABELS = {
    name: 'Наименование',
    purpose: 'Цель',
    price: 'Цена с НДС за единицу',
    qty: 'Количество',
    link: 'Ссылка',
    supplier: 'Поставщик',
    contractConcluded: 'Договор заключён',
  };
  const TEXT_FIELDS = ['name', 'purpose', 'price', 'qty', 'link', 'supplier', 'contractConcluded'];
  const FOOTER_LABELS = {
    cancel: 'Отмена',
    save: 'Сохранить',
    send: 'Отправить данные',
  };

  let activeId = null;
  let activeMode = 'edit';
  let activeComparison = null;
  let openedComparisonRaw = '';
  let operationInProgress = false;
  let validationErrors = [];
  let offerSequence = 0;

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
    let sumChosen = 0;
    let sumMinimum = 0;
    groups.forEach((group) => {
      const selection = chosen.find(
        (entry) => Number(entry.sourceIndex) === Number(group.sourceIndex),
      );
      const rows = buildChartRows(group.offers, selection ? selection.offerId : null);
      const valid = rows.filter((row) => row.valid);
      if (valid.length) sumMinimum += Math.min(...valid.map((row) => Number(row.total)));
      const selectedRow = rows.find((row) => row.selected && row.valid);
      if (selectedRow) {
        selected += 1;
        sumChosen += Number(selectedRow.total);
      }
    });
    const potential = selected > 0 ? Math.max(0, sumChosen - sumMinimum) : 0;
    return {
      positions: groups.length,
      selected,
      sumChosen,
      sumMinimum,
      potential,
      text: `Выбрано ${selected} из ${groups.length}`,
    };
  }

  function summaryText(summary) {
    const info = summary || {};
    const parts = [`Выбрано ${info.selected || 0} из ${info.positions || 0}`];
    if (info.selected) parts.push(`Сумма: ${formatComparisonTotal(info.sumChosen)}`);
    if (info.potential > 0) parts.push(`Потенциал: ${formatComparisonTotal(info.potential)}`);
    else if (!info.selected && info.positions) {
      parts.push(`Минимум: ${formatComparisonTotal(info.sumMinimum)}`);
    }
    return parts.join(' · ');
  }

  function makeInput(field, type, value, readOnly, sourceIndex, offerId, labelText) {
    const input = document.createElement('input');
    input.type = type;
    input.value = value == null ? '' : String(value);
    input.disabled = readOnly;
    input.dataset.scField = field;
    input.dataset.sourceIndex = String(sourceIndex);
    input.dataset.offerId = offerId;
    input.setAttribute('aria-label', `${labelText} — вариант ${offerId}`);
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
    const validation = model().readSupplierComparison(comparison);
    if (!validation.ok) {
      const fragment = document.createDocumentFragment();
      fragment.appendChild(makeElement('p', 'sc-validation', validation.error));
      return fragment;
    }
    const readOnly = opts.readOnly === true;
    const fragment = document.createDocumentFragment();
    const items = comparison && Array.isArray(comparison.items) ? comparison.items : [];
    if (!items.length) {
      fragment.appendChild(makeElement('p', 'sc-empty', 'Нет позиций для сравнения'));
      return fragment;
    }

    items.forEach((group, groupIndex) => {
      const section = makeElement('section', 'sc-group');
      section.dataset.sourceIndex = String(group.sourceIndex);
      const groupBodyId = `sc-group-body-${group.sourceIndex}`;
      const heading = makeElement('div', 'sc-group__heading');
      const titleWrap = makeElement('h3', 'sc-group__title', '');
      const toggle = makeElement('button', 'sc-group__toggle', '');
      toggle.type = 'button';
      toggle.dataset.scToggle = '';
      toggle.dataset.sourceIndex = String(group.sourceIndex);
      toggle.setAttribute('aria-expanded', 'true');
      toggle.setAttribute('aria-controls', groupBodyId);
      toggle.appendChild(makeElement('span', 'sc-group__index', `Позиция ${groupIndex + 1}`));
      toggle.appendChild(
        makeElement('strong', 'sc-group__name', group.sourceName || 'Без названия'),
      );
      const toggleMark = makeElement('span', 'sc-group__toggle-mark', '−');
      toggleMark.setAttribute('aria-hidden', 'true');
      toggle.appendChild(toggleMark);
      titleWrap.appendChild(toggle);
      heading.appendChild(titleWrap);
      section.appendChild(heading);

      const groupBody = makeElement('div', 'sc-group__body');
      groupBody.id = groupBodyId;

      const currentQty = group.offers && group.offers.length ? group.offers[0].qty : '';
      if (currentQty !== '' && currentQty != null) {
        groupBody.appendChild(
          makeElement('p', 'sc-group__hint', `Количество в варианте: ${currentQty}`),
        );
      }

      const wrap = makeElement('div', 'supplier-comparison__table-wrap sc-table-wrap');
      const table = makeElement('table', 'sc-table');
      table.classList.add('supplier-comparison__table');
      const thead = document.createElement('thead');
      const headRow = document.createElement('tr');
      Object.values(FIELD_LABELS).forEach((label) => {
        const th = makeElement('th', '', label);
        th.scope = 'col';
        headRow.appendChild(th);
      });
      const totalHead = makeElement('th', '', 'Итого');
      totalHead.scope = 'col';
      headRow.appendChild(totalHead);
      const actionsHead = makeElement('th', '', 'Действия');
      actionsHead.scope = 'col';
      headRow.appendChild(actionsHead);
      thead.appendChild(headRow);
      table.appendChild(thead);

      const tbody = document.createElement('tbody');
      const offers = Array.isArray(group.offers) ? group.offers : [];
      if (!offers.length) {
        const tr = document.createElement('tr');
        const td = makeElement('td', 'sc-empty', 'Нет вариантов');
        td.colSpan = Object.keys(FIELD_LABELS).length + 2;
        tr.appendChild(td);
        tbody.appendChild(tr);
      } else {
        offers.forEach((offer) => {
          const tr = document.createElement('tr');
          tr.dataset.scOffer = '';
          tr.dataset.sourceIndex = String(group.sourceIndex);
          tr.dataset.offerId = String(offer.id || '');
          tr.dataset.offerLabel = String(offer.supplier || offer.name || '');
          if (draftInvalidReason(offer)) tr.classList.add('is-invalid');

          TEXT_FIELDS.forEach((field) => {
            const td = document.createElement('td');
            td.dataset.label = FIELD_LABELS[field];
            const type =
              field === 'contractConcluded' ? 'checkbox' : field === 'link' ? 'url' : 'text';
            const input = makeInput(
              field,
              type,
              field === 'contractConcluded' ? offer.contractConcluded === true : offer[field],
              readOnly,
              group.sourceIndex,
              String(offer.id || ''),
              FIELD_LABELS[field],
            );
            td.appendChild(input);
            tr.appendChild(td);
          });

          const totalTd = makeElement('td', 'sc-total-cell', '');
          totalTd.dataset.scTotal = '';
          totalTd.dataset.label = 'Итого';
          totalTd.appendChild(
            makeElement(
              'span',
              'sc-total-cell__value',
              formatComparisonTotal(model().offerTotal(offer)),
            ),
          );
          const noteId = `sc-note-${group.sourceIndex}-${String(offer.id || '').replace(
            /[^A-Za-z0-9_-]/g,
            '-',
          )}`;
          const note = makeElement('span', 'sc-total-cell__note', draftInvalidReason(offer));
          note.id = noteId;
          totalTd.appendChild(note);
          tr.appendChild(totalTd);
          tr.querySelectorAll('[data-sc-field="price"], [data-sc-field="qty"]').forEach((input) => {
            input.setAttribute('aria-describedby', noteId);
            const reason = fieldInvalidReason(offer, input.dataset.scField);
            if (reason) input.setAttribute('aria-invalid', 'true');
          });

          const actionsTd = document.createElement('td');
          actionsTd.dataset.label = 'Действия';
          if (!readOnly) {
            const removeButton = makeElement('button', 'btn btn-sm sc-remove', 'Удалить');
            removeButton.type = 'button';
            removeButton.dataset.scRemove = '';
            removeButton.dataset.sourceIndex = String(group.sourceIndex);
            removeButton.dataset.offerId = String(offer.id || '');
            actionsTd.appendChild(removeButton);
          }
          tr.appendChild(actionsTd);
          tbody.appendChild(tr);
        });
      }
      table.appendChild(tbody);
      wrap.appendChild(table);
      groupBody.appendChild(wrap);

      if (!readOnly) {
        const addButton = makeElement('button', 'btn btn-sm sc-add', '+ Добавить вариант');
        addButton.type = 'button';
        addButton.dataset.scAdd = '';
        addButton.dataset.sourceIndex = String(group.sourceIndex);
        groupBody.appendChild(addButton);
      }
      section.appendChild(groupBody);
      fragment.appendChild(section);
    });
    return fragment;
  }

  function renderSupplierComparisonCharts(comparison, selectedOffers) {
    const fragment = document.createDocumentFragment();
    const validation = model().readSupplierComparison(comparison);
    if (!validation.ok) {
      fragment.appendChild(makeElement('p', 'sc-validation', validation.error));
      return fragment;
    }
    const items = comparison && Array.isArray(comparison.items) ? comparison.items : [];
    const selections = Array.isArray(selectedOffers) ? selectedOffers : [];
    if (!items.length) {
      fragment.appendChild(makeElement('p', 'sc-empty', 'Нет данных для графика'));
      return fragment;
    }

    items.forEach((group, groupIndex) => {
      const sourceIndex = Number(group.sourceIndex);
      const selection = selections.find((entry) => Number(entry.sourceIndex) === sourceIndex);
      fragment.appendChild(
        renderChartSection(group, groupIndex, selection ? selection.offerId : null),
      );
    });
    return fragment;
  }

  function chartBadges(row) {
    const badges = [];
    if (row.minimum) badges.push(['sc-badge--best', 'Минимум']);
    if (row.selected) badges.push(['sc-badge--selected', 'Выбрано']);
    if (row.onlyOption) badges.push(['sc-badge--single', 'Единственный вариант']);
    if (row.samePrice && !row.minimum) badges.push(['sc-badge--same', 'Одинаковая цена']);
    if (!row.valid) badges.push(['sc-badge--invalid', row.invalidReason || 'Некорректно']);
    return badges;
  }

  function renderContractBadge(concluded) {
    return makeElement(
      'span',
      'sc-contract ' + (concluded ? 'sc-contract--yes' : 'sc-contract--no'),
      concluded ? 'Договор: да' : 'Договор: нет',
    );
  }

  function fillChartMeta(container, row) {
    container.replaceChildren();
    chartBadges(row).forEach(([modifier, text]) => {
      container.appendChild(makeElement('span', `sc-badge ${modifier}`, text));
    });
    container.appendChild(renderContractBadge(row.contractConcluded));
  }

  function renderChartRow(row, minimum, max) {
    const rowEl = makeElement('div', 'sc-chart-row', '');
    rowEl.dataset.scChartRow = '';
    rowEl.dataset.offerId = row.offerId;
    if (row.minimum) rowEl.classList.add('sc-chart-row--min');
    if (row.selected) rowEl.classList.add('sc-chart-row--selected');
    if (!row.valid) rowEl.classList.add('sc-chart-row--invalid');
    if (row.valid && Number(row.total) === 0) rowEl.classList.add('sc-chart-row--zero');
    if (row.onlyOption) rowEl.classList.add('sc-chart-row--single');

    const label = makeElement('div', 'sc-chart-row__label', row.label);
    label.title = row.label;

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
    const wrap = makeElement('div', 'sc-coverage');
    const head = makeElement('div', 'sc-coverage__head');
    head.appendChild(makeElement('span', 'sc-coverage__label', 'Покрытие'));
    head.appendChild(makeElement('span', 'sc-coverage__value', coverage.text));
    const track = makeElement('div', 'sc-coverage__track');
    const fill = makeElement('div', 'sc-coverage__fill');
    fill.style.setProperty(
      '--sc-scale',
      String(coverage.total > 0 ? coverage.valid / coverage.total : 0),
    );
    track.appendChild(fill);
    wrap.appendChild(head);
    wrap.appendChild(track);
    if (coverage.reasons.length) {
      wrap.appendChild(makeElement('p', 'sc-coverage__reasons', coverage.reasons.join(' · ')));
    }
    return wrap;
  }

  function renderDotPlot(rows) {
    const valid = (Array.isArray(rows) ? rows : []).filter((row) => row.valid);
    if (valid.length < 5) return null;
    const totals = valid.map((row) => Number(row.total));
    const minimum = Math.min(...totals);
    const maximum = Math.max(...totals);
    const wrap = makeElement('div', 'sc-dotplot');
    wrap.setAttribute('role', 'img');
    wrap.setAttribute(
      'aria-label',
      `Распределение итогов: ${valid.length} вариантов, минимум ${formatComparisonTotal(minimum)}`,
    );
    const track = makeElement('div', 'sc-dotplot__track');
    valid.forEach((row, index) => {
      const dot = makeElement('span', 'sc-dotplot__dot', '');
      const position =
        maximum === minimum ? 50 : ((Number(row.total) - minimum) / (maximum - minimum)) * 100;
      dot.style.left = `${position}%`;
      dot.style.setProperty('--sc-stack', String(index % 3));
      if (row.minimum) dot.classList.add('sc-dotplot__dot--min');
      if (row.selected) dot.classList.add('sc-dotplot__dot--selected');
      dot.title = `${row.label}: ${formatComparisonTotal(row.total)}`;
      dot.setAttribute('aria-label', dot.title);
      track.appendChild(dot);
    });
    const minLine = makeElement('span', 'sc-dotplot__min-line', '');
    track.appendChild(minLine);
    const axis = makeElement('div', 'sc-dotplot__axis');
    axis.appendChild(makeElement('span', '', formatComparisonTotal(minimum)));
    axis.appendChild(makeElement('span', '', formatComparisonTotal(maximum)));
    wrap.appendChild(track);
    wrap.appendChild(axis);
    return wrap;
  }

  function renderChartSection(group, groupIndex, selectedOfferId) {
    const section = makeElement('section', 'sc-chart', '');
    section.dataset.sourceIndex = String(group.sourceIndex);
    const title = makeElement('h3', 'sc-chart__title', '');
    title.appendChild(makeElement('span', 'sc-chart__index', `Позиция ${groupIndex + 1}`));
    title.appendChild(makeElement('span', 'sc-chart__name', group.sourceName || 'Без названия'));
    section.appendChild(title);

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

    const verdict = makeElement('p', 'sc-verdict', verdictText(rows, selectedOfferId));
    if (!validRows.length) verdict.classList.add('sc-verdict--invalid');
    else if (rows.some((row) => row.selected && row.minimum)) {
      verdict.classList.add('sc-verdict--best');
    }
    section.appendChild(verdict);
    section.appendChild(renderChartCoverage(rows));
    const dotPlot = renderDotPlot(rows);
    if (dotPlot) section.appendChild(dotPlot);

    const list = makeElement('div', 'sc-chart-list', '');
    rows.forEach((row) => list.appendChild(renderChartRow(row, minimum, max)));
    section.appendChild(list);
    return section;
  }

  function renderOverallSummary(comparison, selections, id) {
    const block = makeElement('div', 'sc-total', '');
    if (id) block.id = id;
    fillOverallSummary(block, comparison, selections);
    return block;
  }

  function fillOverallSummary(block, comparison, selections) {
    if (!block) return;
    block.replaceChildren();
    const summary = summaryForComparison(comparison, selections);
    const main = makeElement('div', 'sc-total__main');
    main.appendChild(makeElement('span', 'sc-total__label', 'Сводка по позициям'));
    main.appendChild(makeElement('strong', 'sc-total__value', summary.text));
    block.appendChild(main);
    const meta = makeElement('div', 'sc-total__meta');
    if (summary.selected) {
      meta.appendChild(
        makeElement('span', 'sc-total__sum', `Сумма: ${formatComparisonTotal(summary.sumChosen)}`),
      );
    }
    if (summary.potential > 0) {
      meta.appendChild(
        makeElement(
          'span',
          'sc-total__potential',
          `Потенциал: ${formatComparisonTotal(summary.potential)}`,
        ),
      );
    } else if (!summary.selected && summary.positions) {
      meta.appendChild(
        makeElement(
          'span',
          'sc-total__minimum',
          `Минимум: ${formatComparisonTotal(summary.sumMinimum)}`,
        ),
      );
    }
    block.appendChild(meta);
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

  function renderComparisonModalContent() {
    const overlay = ensureModal();
    const body = overlay.querySelector('#supplier-comparison-body');
    const footer = overlay.querySelector('#supplier-comparison-footer');
    body.replaceChildren();
    footer.replaceChildren();
    if (!activeComparison) return;

    const readOnly = activeMode === 'view';
    const item = findPurchase(activeId);
    const purchaseInfo = makeElement('div', 'sc-purchase-info');
    const title = clean(item && item.title) || `Закупка №${activeId}`;
    const shortDesc =
      typeof global.getShortDesc === 'function'
        ? global.getShortDesc(item || {})
        : item && item[state.actualFields && state.actualFields.shortDesc];
    purchaseInfo.appendChild(makeElement('h3', 'sc-purchase-title', title));
    if (shortDesc) purchaseInfo.appendChild(makeElement('p', 'sc-purchase-desc', clean(shortDesc)));
    body.appendChild(purchaseInfo);

    body.appendChild(
      makeElement(
        'p',
        'sc-instructions',
        readOnly
          ? 'Просмотр сохранённого сравнения. Изменения не вносятся.'
          : 'Добавьте варианты поставщиков. Цена — с НДС за единицу; итого = цена × количество.',
      ),
    );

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

    const chartRegion = makeElement('div', 'sc-chart-region');
    chartRegion.id = 'supplier-comparison-charts';
    chartRegion.appendChild(
      renderSupplierComparisonCharts(activeComparison, activeComparison.selectedOffers || []),
    );
    body.appendChild(chartRegion);

    body.appendChild(
      renderOverallSummary(
        activeComparison,
        activeComparison.selectedOffers || [],
        'supplier-comparison-summary',
      ),
    );

    const tableRegion = makeElement('div', 'sc-table-region');
    tableRegion.id = 'supplier-comparison-table-region';
    tableRegion.appendChild(
      renderSupplierComparisonTable(activeComparison, { readOnly, validationErrors }),
    );
    body.appendChild(tableRegion);

    function footerButton(label, className, handler) {
      const button = makeElement('button', `btn ${className}`, label);
      button.type = 'button';
      button.disabled = operationInProgress;
      button.addEventListener('click', handler);
      footer.appendChild(button);
      return button;
    }

    footerButton(FOOTER_LABELS.cancel, '', cancelSupplierComparison);
    if (!readOnly) {
      footerButton(FOOTER_LABELS.save, '', () => saveSupplierComparison(activeId));
      const sendButton = footerButton(FOOTER_LABELS.send, 'btn-primary', () => {
        if (typeof global.sendSupplierComparison === 'function')
          return global.sendSupplierComparison(activeId);
        showError('Отправка данных пока недоступна');
      });
      sendButton.dataset.scSend = '';
      const saveButton = Array.from(footer.querySelectorAll('button')).find(
        (button) => button.textContent === FOOTER_LABELS.save,
      );
      if (saveButton) saveButton.dataset.scSave = '';
    }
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
    if (chartRegion) {
      if (reorder) {
        chartRegion.replaceChildren(renderSupplierComparisonCharts(current, selections));
      } else {
        const groups = Array.isArray(current.items) ? current.items : [];
        groups.forEach((group, groupIndex) => {
          const section = chartRegion.querySelector(
            `.sc-chart[data-source-index="${group.sourceIndex}"]`,
          );
          if (!section) return;
          const selection = selections.find(
            (entry) => Number(entry.sourceIndex) === Number(group.sourceIndex),
          );
          patchChartSection(section, group, groupIndex, selection ? selection.offerId : null);
        });
      }
    }
    fillOverallSummary(document.getElementById('supplier-comparison-summary'), current, selections);
  }

  function patchChartSection(section, group, groupIndex, selectedOfferId) {
    const rows = buildChartRows(group.offers, selectedOfferId);
    const rowEls = Array.from(section.querySelectorAll('[data-sc-chart-row]'));
    if (!rows.length || rowEls.length !== rows.length) {
      section.replaceWith(renderChartSection(group, groupIndex, selectedOfferId));
      return;
    }
    const validRows = rows.filter((row) => row.valid);
    const minimum = validRows.length
      ? Math.min(...validRows.map((row) => Number(row.total)))
      : null;
    const max = validRows.length ? Math.max(...validRows.map((row) => Number(row.total))) : 0;
    rows.forEach((row) => {
      const rowEl = rowEls.find((element) => element.dataset.offerId === row.offerId);
      if (!rowEl) return;
      rowEl.classList.toggle('sc-chart-row--min', row.minimum);
      rowEl.classList.toggle('sc-chart-row--selected', row.selected);
      rowEl.classList.toggle('sc-chart-row--invalid', !row.valid);
      rowEl.classList.toggle('sc-chart-row--zero', row.valid && Number(row.total) === 0);
      rowEl.classList.toggle('sc-chart-row--single', row.onlyOption);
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
    const coverage = section.querySelector('.sc-coverage');
    if (coverage) coverage.replaceWith(renderChartCoverage(rows));
    const existingDot = section.querySelector('.sc-dotplot');
    const nextDot = renderDotPlot(rows);
    if (existingDot && nextDot) existingDot.replaceWith(nextDot);
    else if (existingDot && !nextDot) existingDot.remove();
    else if (!existingDot && nextDot) {
      const list = section.querySelector('.sc-chart-list');
      if (list) section.insertBefore(nextDot, list);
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

  function updateOfferTotal(row) {
    if (!row) return;
    const offer = readOfferFromRow(row);
    const total = model().offerTotal(offer);
    const totalCell = row.querySelector('[data-sc-total]');
    if (totalCell) {
      const value = totalCell.querySelector('.sc-total-cell__value');
      if (value) value.textContent = formatComparisonTotal(total);
      const note = totalCell.querySelector('.sc-total-cell__note');
      if (note) note.textContent = draftInvalidReason(offer);
    }
    const active = draftInvalidReason(offer) !== '';
    row.classList.toggle('is-invalid', active);
    ['price', 'qty'].forEach((field) => {
      const input = row.querySelector(`[data-sc-field="${field}"]`);
      if (!input) return;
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
      if (!target || !target.dataset || !target.dataset.scField) return;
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
      const toggleButton = target.closest('[data-sc-toggle]');
      if (toggleButton) {
        event.preventDefault();
        const controlled = document.getElementById(toggleButton.getAttribute('aria-controls'));
        const expanded = toggleButton.getAttribute('aria-expanded') === 'true';
        toggleButton.setAttribute('aria-expanded', String(!expanded));
        if (controlled) controlled.hidden = expanded;
        const mark = toggleButton.querySelector('.sc-group__toggle-mark');
        if (mark) mark.textContent = expanded ? '+' : '−';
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

  function openSupplierComparison(id, mode) {
    const selectedMode = mode === 'view' ? 'view' : 'edit';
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
      renderComparisonModal();
      if (typeof global.openModal === 'function') global.openModal(MODAL_ID);
      else ensureModal().style.display = 'flex';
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

  function selectionForSource(sourceIndex, offers) {
    const existing = selectionSelectedOffers.find(
      (entry) => Number(entry.sourceIndex) === Number(sourceIndex),
    );
    if (existing) {
      const chosen = offers.find((offer) => String(offer.id) === String(existing.offerId));
      if (chosen && isValidChosenOffer(chosen)) return String(chosen.id);
    }
    const cheapest = cheapestValidOffer(offers);
    if (cheapest) return String(cheapest.id);
    const firstValid = offers.find(isValidChosenOffer);
    return firstValid ? String(firstValid.id) : '';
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
    return overlay;
  }

  function renderSupplierComparisonSelection() {
    const overlay = ensureSelectionModal();
    const body = overlay.querySelector('#supplier-comparison-selection-body');
    const footer = overlay.querySelector('#supplier-comparison-selection-footer');
    body.replaceChildren();
    footer.replaceChildren();
    if (!selectionComparison) return;

    body.appendChild(
      makeElement(
        'p',
        'sc-instructions',
        'Выберите одного поставщика по каждой позиции. После подтверждения закупка будет отправлена на повторное согласование.',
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
    const chartRegion = makeElement('div', 'sc-chart-region');
    chartRegion.appendChild(
      renderSupplierComparisonCharts(selectionComparison, selectionSelectedOffers),
    );
    body.appendChild(chartRegion);
    body.appendChild(
      renderOverallSummary(
        selectionComparison,
        selectionSelectedOffers,
        'supplier-comparison-selection-summary',
      ),
    );

    const form = document.createElement('div');
    form.className = 'sc-group';
    selectionComparison.items.forEach((group, groupIndex) => {
      const sourceIndex = Number(group.sourceIndex);
      const section = makeElement('section', 'sc-chart');
      section.appendChild(
        makeElement(
          'h3',
          'sc-chart__title',
          `Позиция ${groupIndex + 1}: ${group.sourceName || ''}`,
        ),
      );
      const offers = Array.isArray(group.offers) ? group.offers : [];
      if (!offers.length)
        section.appendChild(makeElement('p', 'sc-badge sc-badge--invalid', 'Нет вариантов'));
      else {
        const select = document.createElement('select');
        select.dataset.scSelectGroup = String(sourceIndex);
        select.setAttribute('aria-label', `Поставщик для позиции ${groupIndex + 1}`);
        const placeholder = makeElement('option', '', 'Нет корректных вариантов');
        placeholder.value = '';
        select.appendChild(placeholder);
        offers.forEach((offer) => {
          const option = makeElement('option', '', optionLabel(offer));
          option.value = String(offer.id || '');
          option.disabled = !isValidChosenOffer(offer);
          const currentSelection = selectionForSource(sourceIndex, offers);
          option.selected = currentSelection === option.value;
          select.appendChild(option);
        });
        if (!offers.some(isValidChosenOffer)) placeholder.selected = true;
        section.appendChild(select);
      }
      form.appendChild(section);
    });
    body.appendChild(form);

    const cancelButton = makeElement('button', 'btn', 'Отмена');
    cancelButton.type = 'button';
    cancelButton.addEventListener('click', closeSupplierComparisonSelection);
    footer.appendChild(cancelButton);
    const confirmButton = makeElement('button', 'btn btn-primary', 'Подтвердить выбор');
    confirmButton.type = 'button';
    confirmButton.disabled = selectionInProgress;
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
      selectionValidation = [];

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
      if (typeof global.openModal === 'function') global.openModal(SELECTION_MODAL_ID);
      else overlayShow(SELECTION_MODAL_ID);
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
    scaleForTotal,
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
