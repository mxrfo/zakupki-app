// js/logic/settings/absence.js — Вкладка "Отсутствия" и общие инструменты админки

/* global isUserAccountActive, lastAbsenceCheckError, lastAbsenceCheckSummary, matchesAdminSearch */

let absenceSearchQuery = '';
let absenceFilter = 'all';
let adminSearchQuery = '';
let absenceCheckRunning = false;

const ADMIN_REQUIRED_CRM_FIELDS = [
  'manager',
  'deptHead',
  'approver',
  'taskVyborSotr',
  'taskSbor',
  'taskZagruz',
  'delegateHistory',
  'combinedDir',
  'postponeDate',
  'detailSupplier',
  'section',
  'direction',
  'creator',
  'comment',
  'fileInvoice',
  'deadlineZakup',
  'deadlinePay',
];

function textMatch(text, query) {
  if (typeof matchesAdminSearch === 'function') return matchesAdminSearch(text, query);
  return String(text || '')
    .trim()
    .toLowerCase()
    .replace(/ё/g, 'е')
    .includes(
      String(query || '')
        .trim()
        .toLowerCase()
        .replace(/ё/g, 'е'),
    );
}

function isActiveUser(user) {
  return typeof isUserAccountActive === 'function'
    ? isUserAccountActive(user)
    : user.ACTIVE !== false;
}

function getUsersDirectory() {
  const directory = typeof window !== 'undefined' ? window.allUsersDirectory : null;
  if (Array.isArray(directory) && directory.length) return directory;
  return typeof allUsers === 'object' && Array.isArray(allUsers) ? allUsers : [];
}

function buildAbsenceRowSearchText(user, deptName) {
  if (typeof window !== 'undefined' && typeof window.buildUserSearchText === 'function')
    return window.buildUserSearchText(user, deptName);
  if (!user) return '';
  return [user.LAST_NAME, user.NAME, user.SECOND_NAME, deptName, user.ID]
    .filter((part) => part !== undefined && part !== null && part !== '')
    .join(' ');
}

function getUserLoadError() {
  return typeof window.getLastUserLoadError === 'function' ? window.getLastUserLoadError() : '';
}

function getUserLoadInfo() {
  return typeof window.getLastUserLoadInfo === 'function' ? window.getLastUserLoadInfo() : null;
}

function formatLoadProgress(loaded, total) {
  if (typeof window.formatUserLoadProgress === 'function')
    return window.formatUserLoadProgress(loaded, total);
  return total ? loaded + ' из ' + total : String(loaded || 0);
}

function makeAdminButton(label, className, onClick) {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = (className || 'btn btn-sm') + ' admin-quick-action';
  button.textContent = label;
  button.addEventListener('click', onClick);
  return button;
}

function safeAdminRender(name, renderer) {
  try {
    renderer();
  } catch (e) {
    if (typeof logAction === 'function')
      logAction(name + ': ' + (e && e.message ? e.message : String(e)), 'error');
  }
}

function renderAdminHealth() {
  safeAdminRender('Ошибка блока состояния админки', renderAdminHealthInner);
}

function renderAdminHealthInner() {
  const panel = document.querySelector('.admin-panel[data-panel="main"]');
  if (!panel) return;
  let box = panel.querySelector('.admin-health');
  if (!box) {
    box = document.createElement('section');
    box.className = 'admin-health';
    box.setAttribute('aria-label', 'Состояние настройки');
    panel.prepend(box);
  }

  const mapping = settings.mapping || {};
  const definitions = typeof fieldDefs === 'object' && fieldDefs ? fieldDefs : {};
  const missing = ADMIN_REQUIRED_CRM_FIELDS.filter(
    (key) => !mapping[key] || !definitions[mapping[key]],
  );
  const users = typeof allUsers === 'object' && Array.isArray(allUsers) ? allUsers : [];
  const activeUsers = users.filter(isActiveUser);
  const unavailable = Array.isArray(settings.unavailableUsers) ? settings.unavailableUsers : [];
  const userLoadError = getUserLoadError();
  const stages =
    typeof spStagesSorted === 'object' && Array.isArray(spStagesSorted) ? spStagesSorted : [];
  const summary = typeof lastAbsenceCheckSummary === 'object' ? lastAbsenceCheckSummary : null;

  const title = document.createElement('div');
  title.className = 'admin-health__title';
  title.textContent = 'Состояние настройки';

  const grid = document.createElement('div');
  grid.className = 'admin-health__grid';

  const absenceBar = document.createElement('div');
  absenceBar.className = 'admin-health__bar';
  const absenceFill = document.createElement('div');
  absenceFill.className = 'admin-health__bar-fill';
  const absencePct = activeUsers.length
    ? Math.round((unavailable.length / activeUsers.length) * 100)
    : 0;
  absenceFill.style.width = Math.min(100, absencePct) + '%';
  absenceBar.appendChild(absenceFill);

  const stageStrip = document.createElement('div');
  stageStrip.className = 'admin-health__strip';
  stageStrip.setAttribute('aria-hidden', 'true');
  stages.forEach((stage) => {
    const info = (typeof spStages === 'object' && spStages && spStages[stage.id]) || {};
    const seg = document.createElement('span');
    seg.className = 'admin-health__seg';
    seg.style.backgroundColor = /^#[0-9a-f]{3}(?:[0-9a-f]{3})?$/i.test(info.color || '')
      ? info.color
      : '#94a3b8';
    stageStrip.appendChild(seg);
  });

  const checks = [
    {
      label: 'Поля CRM',
      value:
        ADMIN_REQUIRED_CRM_FIELDS.length -
        missing.length +
        ' / ' +
        ADMIN_REQUIRED_CRM_FIELDS.length,
      ok: missing.length === 0,
      hint: missing.length ? 'Не сопоставлены: ' + missing.slice(0, 4).join(', ') : 'Сопоставлены',
    },
    {
      label: 'Сотрудники',
      value: String(activeUsers.length),
      ok: activeUsers.length > 0,
      hint: userLoadError
        ? 'Ошибка загрузки: ' + userLoadError
        : 'Активные сотрудники портала (неактивные не загружаются)',
    },
    {
      label: 'Отсутствуют',
      value: String(unavailable.length),
      ok: true,
      hint: summary ? 'Из ' + summary.total + ' проверенных' : 'Проверка ещё не выполнялась',
      extra: activeUsers.length ? absenceBar : null,
    },
    {
      label: 'Стадии',
      value: String(stages.length),
      ok: stages.length > 0,
      hint: stages.length ? 'Загружены из CRM' : 'Обновите справочники',
      extra: stages.length ? stageStrip : null,
    },
    {
      label: 'Чат-бот',
      value: settings.botId ? 'ID задан' : 'Не настроен',
      ok: !!settings.botId,
      hint: settings.botId ? 'Нужна проверка доставки' : 'Можно настроить во вкладке «Чат-бот»',
    },
  ];

  checks.forEach((check) => {
    const item = document.createElement('div');
    item.className = 'admin-health__item ' + (check.ok ? 'is-ok' : 'is-attention');
    const label = document.createElement('span');
    label.className = 'admin-health__label';
    label.textContent = check.label;
    const value = document.createElement('strong');
    value.textContent = check.value;
    const hint = document.createElement('small');
    hint.textContent = check.hint;
    if (check.extra) item.append(label, value, hint, check.extra);
    else item.append(label, value, hint);
    grid.appendChild(item);
  });

  box.replaceChildren(title, grid);
}

function renderAdminQuickActions() {
  safeAdminRender('Ошибка быстрых действий админки', renderAdminQuickActionsInner);
}

function renderAdminQuickActionsInner() {
  const panel = document.querySelector('.admin-panel[data-panel="main"]');
  if (!panel || panel.querySelector('.admin-quick-actions')) return;
  const box = document.createElement('section');
  box.className = 'admin-quick-actions';
  const title = document.createElement('h3');
  title.textContent = 'Быстрые действия';
  const list = document.createElement('div');
  list.className = 'admin-quick-actions__list';

  list.append(
    makeAdminButton('Обновить справочники Б24', 'btn btn-sm btn-primary', function () {
      if (!window.confirm('Обновить справочники? Несохранённые изменения формы будут потеряны.'))
        return;
      try {
        localStorage.removeItem(CACHE_KEY);
      } catch (e) {
        if (typeof logAction === 'function')
          logAction('Ошибка сброса cache справочников B24', 'error');
      }
      window.location.reload();
    }),
    makeAdminButton('Проверить настройку CRM', 'btn btn-sm', function () {
      renderMappingSettings();
      renderFieldsStatus();
      switchAdminTab('crm');
    }),
    makeAdminButton('Проверить отсутствия', 'btn btn-sm', function () {
      switchAdminTab('absence');
      runManualAbsenceCheck();
    }),
    makeAdminButton('Тест чат-бота', 'btn btn-sm', function () {
      switchAdminTab('bot');
      if (typeof testBotSend === 'function') testBotSend();
    }),
    makeAdminButton('Открыть логи', 'btn btn-sm', function () {
      switchAdminTab('logs');
    }),
  );
  box.append(title, list);
  panel.insertBefore(box, panel.querySelector(':scope > .flex-row-wrap'));
}

function ensureAdminSearch() {
  const modalBody = document.querySelector('#modal-settings .modal-body');
  if (!modalBody || document.getElementById('admin-settings-search')) return;
  const tabs = modalBody.querySelector('.admin-tabs');
  const wrapper = document.createElement('div');
  wrapper.className = 'admin-search';
  const label = document.createElement('label');
  label.htmlFor = 'admin-settings-search';
  label.textContent = 'Найти настройку';
  const input = document.createElement('input');
  input.id = 'admin-settings-search';
  input.name = 'admin-settings-search';
  input.type = 'search';
  input.placeholder = 'Поле, отдел, сотрудник или стадия…';
  input.autocomplete = 'off';
  input.value = adminSearchQuery;
  input.addEventListener('input', function () {
    adminSearchQuery = input.value;
    applyAdminSearch();
  });
  input.addEventListener('keydown', function (event) {
    if (event.key === 'Escape') {
      input.value = '';
      adminSearchQuery = '';
      applyAdminSearch();
    }
  });
  wrapper.append(label, input);
  if (tabs) modalBody.insertBefore(wrapper, tabs);
  else modalBody.prepend(wrapper);

  const noResults = document.createElement('p');
  noResults.id = 'admin-search-no-results';
  noResults.className = 'empty-note admin-search__empty';
  noResults.setAttribute('aria-live', 'polite');
  noResults.textContent = 'Ничего не найдено. Попробуйте другое название или код поля.';
  noResults.hidden = true;
  if (tabs) tabs.insertAdjacentElement('afterend', noResults);
  else modalBody.prepend(noResults);
}

function getAdminPanels() {
  return Array.from(document.querySelectorAll('#modal-settings .admin-panel'));
}

function getAdminSearchItems(root) {
  const selector = [
    '.form-group',
    '.map-item',
    '.field-status-row',
    '.user-row',
    '.settings-table tbody tr',
    '.dep-block',
    '.bot-stat',
    '.admin-section',
    '.admin-health__item',
    '.admin-quick-action',
  ].join(',');
  return Array.from((root || document).querySelectorAll(selector)).filter(
    (item) => !item.parentElement || !item.parentElement.closest(selector),
  );
}

function getAdminPanelLabel(panel) {
  const tab = document.querySelector(
    '.admin-tab[data-tab="' + (panel.getAttribute('data-panel') || '') + '"]',
  );
  return tab ? tab.textContent.trim() : panel.getAttribute('data-panel') || '';
}

function getAdminItemSearchText(item, panelLabel) {
  const parts = [item.textContent || '', panelLabel || ''];
  item.querySelectorAll('input, select, textarea, button').forEach((control) => {
    parts.push(
      control.getAttribute('placeholder') || '',
      control.getAttribute('aria-label') || '',
      control.getAttribute('title') || '',
      control.getAttribute('data-key') || '',
      control.getAttribute('data-uid') || '',
      control.getAttribute('name') || '',
      control.id || '',
      control.value || '',
    );
    if (control.tagName === 'SELECT') {
      control.querySelectorAll('option').forEach((option) => parts.push(option.textContent || ''));
    }
  });
  return parts.join(' ');
}

function applyAdminSearch() {
  const query = adminSearchQuery.trim();
  let items = getAdminSearchItems(document.getElementById('modal-settings'));
  const noResults = document.getElementById('admin-search-no-results');
  if (!query) {
    items.forEach((item) => {
      item.hidden = false;
    });
    if (noResults) noResults.hidden = true;
    applyAbsenceFilters();
    return;
  }

  const panels = getAdminPanels();
  const matchingPanels = panels.filter((panel) => {
    const panelLabel = getAdminPanelLabel(panel);
    if (textMatch(panelLabel, query)) return true;
    return getAdminSearchItems(panel).some((item) =>
      textMatch(getAdminItemSearchText(item, panelLabel), query),
    );
  });

  if (!matchingPanels.length) {
    items.forEach((item) => {
      item.hidden = true;
    });
    if (noResults) noResults.hidden = false;
    return;
  }

  const targetPanel = matchingPanels[0];
  const targetName = targetPanel.getAttribute('data-panel');
  const panelLabel = getAdminPanelLabel(targetPanel);
  const panelMatches = textMatch(panelLabel, query);
  switchAdminTab(targetName);
  items = getAdminSearchItems(document.getElementById('modal-settings'));

  const targetPanelAfterRender = getAdminPanels().find(
    (panel) => panel.getAttribute('data-panel') === targetName,
  );
  const targetItems = getAdminSearchItems(targetPanelAfterRender || targetPanel);
  const matchingItems = targetItems.filter((item) =>
    textMatch(getAdminItemSearchText(item, panelLabel), query),
  );
  items.forEach((item) => {
    item.hidden = true;
  });
  (panelMatches ? targetItems : matchingItems).forEach((item) => {
    item.hidden = false;
  });
  if (noResults) noResults.hidden = true;
}

function applyAbsenceFilters() {
  const container = document.getElementById('unavailable-users-container');
  if (!container) return;
  const query = absenceSearchQuery.trim();
  const rows = Array.from(container.querySelectorAll('.user-row'));
  let visible = 0;
  rows.forEach((row) => {
    const checkbox = row.querySelector('.unavail-check');
    const absent = !!(checkbox && checkbox.checked);
    const active = row.dataset.active !== 'false';
    const stateMatch =
      absenceFilter === 'all' || (absenceFilter === 'absent' ? absent : active && !absent);
    const queryMatch = textMatch(row.dataset.search || row.textContent, query);
    row.hidden = !(stateMatch && queryMatch);
    if (!row.hidden) visible++;
  });
  const count = document.getElementById('absence-result-count');
  if (count) {
    count.textContent = visible + ' из ' + rows.length;
    const loadInfo = getUserLoadInfo();
    count.title =
      loadInfo && loadInfo.loading
        ? 'Загрузка справочника: ' + formatLoadProgress(loadInfo.loaded, loadInfo.total)
        : '';
  }
  const empty = container.querySelector('.absence-filter-empty');
  if (empty) empty.hidden = visible > 0 || rows.length === 0;
}

function renderAbsenceMeta() {
  safeAdminRender('Ошибка статуса проверки отсутствий', renderAbsenceMetaInner);
}

function ensureAbsenceConfigHints() {
  const panel = document.querySelector('.admin-panel[data-panel="absence"]');
  if (!panel || panel.dataset.absenceHintsReady === 'true') return;

  const config = panel.querySelector('.absence-config');
  if (config) {
    config.classList.add('absence-config--structured');

    let note = config.querySelector('.absence-config__note');
    if (!note) {
      note = document.createElement('p');
      note.className = 'field-hint absence-config__note';
      note.id = 'absence-config-note';
      note.textContent =
        'Основные источники отсутствия уже учитываются автоматически: статус Bitrix24 «Отсутствует» (absent) и график отсутствий UF_ABSENCE. Дополнительное UF-поле нужно только если в вашем портале используется отдельный статус/поле.';
      config.parentNode.insertBefore(note, config);
    }

    let title = panel.querySelector('.absence-config__title');
    if (!title) {
      title = document.createElement('div');
      title.className = 'absence-config__title';
      title.textContent = 'Дополнительный источник (опционально)';
      config.parentNode.insertBefore(title, note);
    }

    const fieldInput = document.getElementById('set-absence-field');
    const valuesInput = document.getElementById('set-absence-values');
    const fieldGroup = fieldInput ? fieldInput.closest('.form-group') : null;
    const valuesGroup = valuesInput ? valuesInput.closest('.form-group') : null;

    function ensureHint(group, className, text) {
      if (!group || group.querySelector('.' + className)) return;
      const hint = document.createElement('div');
      hint.className = 'field-hint ' + className;
      hint.textContent = text;
      group.appendChild(hint);
    }

    ensureHint(
      fieldGroup,
      'absence-config__hint-field',
      'Пример: UF_DEPARTMENT_HEAD_ABSENT. Оставьте пустым, если хватает Bitrix24 absent + UF_ABSENCE.',
    );
    ensureHint(
      valuesGroup,
      'absence-config__hint-values',
      'Сравнение по подстроке, без учёта регистра. Пример: отпуск, больничный, командировка.',
    );
  }

  panel.dataset.absenceHintsReady = 'true';
}

function renderAbsenceMetaInner() {
  const meta = document.getElementById('absence-meta');
  if (!meta) return;
  meta.setAttribute('aria-live', 'polite');
  let checkedDate = '—';
  try {
    checkedDate = localStorage.getItem('b24_absence_check_date') || '—';
  } catch (e) {
    if (typeof logAction === 'function')
      logAction('Ошибка чтения даты проверки отсутствий', 'error');
  }

  const summary = typeof lastAbsenceCheckSummary === 'object' ? lastAbsenceCheckSummary : null;
  const unavailable = Array.isArray(settings.unavailableUsers) ? settings.unavailableUsers : [];
  const customField = (settings.absenceField || '').trim();
  const source = ['Bitrix24 absent', 'UF_ABSENCE', customField].filter(Boolean).join(' + ');
  const parts = ['Проверено: ' + checkedDate, 'сейчас отсутствуют: ' + unavailable.length];
  if (summary && typeof summary.total === 'number') parts.push('всего проверено: ' + summary.total);
  parts.push('источник: ' + source);
  if (typeof lastAbsenceCheckError === 'string' && lastAbsenceCheckError)
    parts.push('Ошибка: ' + lastAbsenceCheckError);
  const userLoadError = getUserLoadError();
  const loadInfo = getUserLoadInfo();
  if (loadInfo && loadInfo.loading) {
    parts.push('Загрузка сотрудников: ' + formatLoadProgress(loadInfo.loaded, loadInfo.total));
  } else if (userLoadError) {
    parts.push('Ошибка сотрудников: ' + userLoadError);
  } else if (loadInfo && loadInfo.complete === false) {
    parts.push(
      loadInfo.total !== null && loadInfo.loaded < loadInfo.total
        ? 'Bitrix24 вернул ' + loadInfo.loaded + ' из ' + loadInfo.total + ' сотрудников'
        : 'Список сотрудников неполный',
    );
  }
  meta.textContent = parts.join(' · ');
  const isError =
    (typeof lastAbsenceCheckError === 'string' && lastAbsenceCheckError !== '') ||
    (Boolean(userLoadError) && !(loadInfo && loadInfo.loading)) ||
    (loadInfo && !loadInfo.loading && loadInfo.complete === false);
  meta.classList.toggle('is-error', Boolean(isError));
}

function renderUnavailableUsers() {
  safeAdminRender('Ошибка списка отсутствующих сотрудников', renderUnavailableUsersInner);
}

function renderUnavailableUsersInner() {
  const container = document.getElementById('unavailable-users-container');
  if (!container) return;

  ensureAdminSearch();
  renderAdminQuickActions();
  renderAdminHealth();
  ensureAbsenceConfigHints();
  container.replaceChildren();
  renderAbsenceMeta();

  let tools = document.getElementById('absence-tools');
  if (!tools) {
    tools = document.createElement('div');
    tools.id = 'absence-tools';
    tools.className = 'absence-tools';
    const searchLabel = document.createElement('label');
    searchLabel.htmlFor = 'absence-search';
    searchLabel.textContent = 'Найти сотрудника';
    const search = document.createElement('input');
    search.id = 'absence-search';
    search.name = 'absence-search';
    search.type = 'search';
    search.placeholder = 'ФИО, отдел, e-mail или ID…';
    search.autocomplete = 'off';
    search.addEventListener('input', function () {
      absenceSearchQuery = search.value;
      applyAbsenceFilters();
    });
    const filterLabel = document.createElement('label');
    filterLabel.htmlFor = 'absence-filter';
    filterLabel.textContent = 'Показать';
    const filter = document.createElement('select');
    filter.id = 'absence-filter';
    filter.name = 'absence-filter';
    [
      ['all', 'Всех сотрудников'],
      ['absent', 'Только отсутствующих'],
      ['available', 'Только присутствующих'],
    ].forEach(([value, label]) => {
      const option = document.createElement('option');
      option.value = value;
      option.textContent = label;
      filter.appendChild(option);
    });
    filter.addEventListener('change', function () {
      absenceFilter = filter.value;
      applyAbsenceFilters();
    });
    const count = document.createElement('span');
    count.id = 'absence-result-count';
    count.className = 'absence-result-count';
    count.setAttribute('aria-live', 'polite');
    tools.append(searchLabel, search, filterLabel, filter, count);
    container.parentNode.insertBefore(tools, container);
  }
  const search = document.getElementById('absence-search');
  const filter = document.getElementById('absence-filter');
  if (search) search.value = absenceSearchQuery;
  if (filter) filter.value = absenceFilter;

  const directory = getUsersDirectory();
  if (!directory.length) {
    const empty = document.createElement('p');
    empty.className = 'empty-note';
    const loadInfo = getUserLoadInfo();
    if (loadInfo && loadInfo.loading) {
      empty.textContent =
        'Загружаем список сотрудников: ' +
        formatLoadProgress(loadInfo.loaded, loadInfo.total) +
        '… Список обновится автоматически.';
    } else if (getUserLoadError()) {
      empty.textContent = 'Список не загружен. ' + getUserLoadError();
    } else {
      empty.textContent = 'Список не загружен';
    }
    container.appendChild(empty);
    renderAdminHealth();
    return;
  }

  const list = (settings.unavailableUsers || []).map(String);
  const fragment = document.createDocumentFragment();
  directory.forEach((u) => {
    const active = isActiveUser(u);
    const checked = list.includes(String(u.ID));
    const deptName = userDepts[u.ID] || '';
    const rowSearchText = buildAbsenceRowSearchText(u, deptName);

    const label = document.createElement('label');
    label.className = 'user-row' + (active ? '' : ' user-row--inactive');
    label.dataset.search = rowSearchText;
    label.dataset.active = active ? 'true' : 'false';

    const input = document.createElement('input');
    input.type = 'checkbox';
    input.className = 'unavail-check';
    input.setAttribute('data-uid', String(u.ID));
    input.checked = checked;
    input.disabled = !active;
    input.addEventListener('change', applyAbsenceFilters);

    const nameSpan = document.createElement('span');
    nameSpan.className = 'ur-name';
    // Справочник содержит только активных (серверный фильтр): суффиксов
    // про неактивность в списке больше нет.
    nameSpan.textContent = ((u.LAST_NAME || '') + ' ' + (u.NAME || '')).trim();

    const deptSpan = document.createElement('span');
    deptSpan.className = 'ur-dept';
    deptSpan.textContent = deptName || 'Без отдела';

    label.appendChild(input);
    label.appendChild(nameSpan);
    label.appendChild(deptSpan);
    fragment.appendChild(label);
  });

  container.appendChild(fragment);
  const noMatch = document.createElement('p');
  noMatch.className = 'empty-note absence-filter-empty';
  noMatch.textContent = 'Ничего не найдено. Измените запрос или фильтр.';
  noMatch.hidden = true;
  container.appendChild(noMatch);
  applyAbsenceFilters();
  renderAdminHealth();
}

function renderStageOverview() {
  safeAdminRender('Ошибка обзора стадий', renderStageOverviewInner);
}

function renderStageOverviewInner() {
  const container = document.getElementById('stages-mapping-container');
  if (!container) return;
  container.replaceChildren();
  const stages =
    typeof spStagesSorted === 'object' && Array.isArray(spStagesSorted) ? spStagesSorted : [];
  const intro = document.createElement('p');
  intro.className = 'field-hint';
  intro.textContent =
    'Текущие стадии: цвет CRM и токен Nova рядом. Изменение цвета CRM выполняется в Bitrix24; обзор read-only.';
  container.appendChild(intro);
  if (!stages.length) {
    const empty = document.createElement('p');
    empty.className = 'empty-note';
    empty.textContent = 'Стадии не загружены. Обновите справочники Б24.';
    container.appendChild(empty);
    return;
  }

  const currentItems = typeof items === 'object' && Array.isArray(items) ? items : [];
  const grid = document.createElement('div');
  grid.className = 'stage-overview';
  stages.forEach((stage) => {
    const info = (typeof spStages === 'object' && spStages && spStages[stage.id]) || {};
    const name = stage.name || info.name || stage.id;
    const color = /^#[0-9a-f]{3}(?:[0-9a-f]{3})?$/i.test(info.color || '') ? info.color : '#94a3b8';
    const count = currentItems.filter(
      (item) => String(item.stageId || '') === String(stage.id),
    ).length;
    const row = document.createElement('div');
    row.className = 'stage-overview__row';
    const swatch = document.createElement('span');
    swatch.className = 'stage-overview__swatch';
    swatch.style.backgroundColor = color;
    swatch.setAttribute('aria-hidden', 'true');
    swatch.title = 'Цвет CRM: ' + color;
    const title = document.createElement('strong');
    title.textContent = name;
    const meta = document.createElement('small');
    meta.textContent = count + ' закупок · CRM ' + color + ' · ' + stage.id;
    const text = document.createElement('div');
    text.append(title, meta);
    row.append(swatch, text);
    const novaMeta =
      typeof window !== 'undefined' &&
      window.NovaData &&
      typeof window.NovaData.getNovaStageMeta === 'function'
        ? window.NovaData.getNovaStageMeta({ stageId: stage.id })
        : null;
    if (novaMeta && /^#[0-9a-f]{3}(?:[0-9a-f]{3})?$/i.test(novaMeta.color || '')) {
      const tokenSwatch = document.createElement('span');
      tokenSwatch.className = 'stage-overview__swatch stage-overview__swatch--token';
      tokenSwatch.style.backgroundColor = novaMeta.color;
      tokenSwatch.setAttribute('aria-hidden', 'true');
      tokenSwatch.title = 'Токен Nova ' + novaMeta.code + ': ' + novaMeta.color;
      meta.textContent += ' · токен ' + novaMeta.color;
      row.insertBefore(tokenSwatch, text);
    }
    grid.appendChild(row);
  });
  container.appendChild(grid);
}

function ensureAdminEnhancements() {
  const stageTab = document.querySelector('.admin-tab[data-tab="stages"]');
  if (stageTab && stageTab.dataset.overviewBound !== 'true') {
    stageTab.addEventListener('click', renderStageOverview);
    stageTab.dataset.overviewBound = 'true';
  }
  const mainTab = document.querySelector('.admin-tab[data-tab="main"]');
  if (mainTab && mainTab.dataset.healthBound !== 'true') {
    mainTab.addEventListener('click', renderAdminHealth);
    mainTab.dataset.healthBound = 'true';
  }
}

function runManualAbsenceCheck() {
  if (absenceCheckRunning) return;
  const btn = document.getElementById('btn-absence-check');
  absenceCheckRunning = true;
  if (btn) {
    btn.disabled = true;
    btn.textContent = 'Проверка…';
  }
  let finished = false;
  function finishCheck(ok) {
    if (finished) return;
    finished = true;
    absenceCheckRunning = false;
    // Сброс кнопки — в finally-логике: ни ошибка рендера, ни исключение
    // в callback не оставляют кнопку вечно в «Проверка…».
    try {
      if (btn) {
        btn.disabled = false;
        btn.textContent = 'Проверить отсутствия сейчас';
      }
      renderUnavailableUsers();
      if (typeof showToast === 'function') {
        if (ok === false) showToast('Не удалось проверить отсутствия', 'error');
        else showToast('Проверка отсутствий выполнена', 'success');
      }
    } catch (e) {
      if (btn) {
        btn.disabled = false;
        btn.textContent = 'Проверить отсутствия сейчас';
      }
      if (typeof logAction === 'function')
        logAction(
          'Ошибка завершения проверки отсутствий: ' + (e && e.message ? e.message : String(e)),
          'error',
        );
    }
  }
  try {
    refreshUnavailableUsersForce(finishCheck, function (progress) {
      if (!btn || finished || !progress) return;
      const label = progress.phase === 'absent' ? 'Проверка absent…' : 'Проверка…';
      btn.textContent = label + ' ' + formatLoadProgress(progress.loaded, progress.total);
    });
  } catch (e) {
    if (typeof logAction === 'function')
      logAction(
        'Ошибка запуска проверки отсутствий: ' + (e && e.message ? e.message : String(e)),
        'error',
      );
    finishCheck(false);
  }
}

window.renderUnavailableUsers = renderUnavailableUsers;
window.runManualAbsenceCheck = runManualAbsenceCheck;
window.renderStageOverview = renderStageOverview;
window.renderAdminHealth = renderAdminHealth;

ensureAdminEnhancements();
if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', ensureAdminEnhancements);
} else {
  ensureAdminEnhancements();
}
