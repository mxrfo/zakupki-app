// js/logic/settings/deps.js — Вкладка "Связи списков" и управление справочником CRM

function syncDepsCatalogControls() {
  const secDef = fieldDefs[actualFields.section];
  const dirDef = fieldDefs[actualFields.direction];
  const bindSelect = document.getElementById('deps-bind-section');
  if (bindSelect) {
    const prevVal = bindSelect.value;
    bindSelect.innerHTML = '';
    const emptyOpt = document.createElement('option');
    emptyOpt.value = '';
    emptyOpt.textContent = 'Без привязки к разделу';
    bindSelect.appendChild(emptyOpt);
    if (secDef && Array.isArray(secDef.items)) {
      secDef.items.forEach(function (sec) {
        const opt = document.createElement('option');
        opt.value = String(sec.ID);
        opt.textContent = 'К разделу: ' + String(sec.VALUE || '');
        bindSelect.appendChild(opt);
      });
    }
    if (prevVal) bindSelect.value = prevVal;
  }

  const allowChk = document.getElementById('set-allow-mgr-catalog');
  if (allowChk && typeof settings === 'object' && settings) {
    allowChk.checked = Boolean(settings.allowManagersCatalogCreate);
  }

  const statusEl = document.getElementById('deps-worker-status');
  if (statusEl) {
    const st =
      typeof window.getLastWorkerCatalogStatus === 'function'
        ? window.getLastWorkerCatalogStatus()
        : null;
    if (st && st.webhookConfigured) {
      statusEl.textContent = 'Worker: готов для менеджеров';
      statusEl.className = 'deps-worker-status is-ok';
    } else {
      statusEl.textContent = 'Worker: нужен секрет BITRIX_WEBHOOK_URL для менеджеров';
      statusEl.className = 'deps-worker-status is-warn';
    }
  }

  const dirManageEl = document.getElementById('deps-directions-manage');
  if (dirManageEl) {
    dirManageEl.innerHTML = '';
    const dirItems = dirDef && Array.isArray(dirDef.items) ? dirDef.items : [];
    const header = document.createElement('div');
    header.className = 'deps-dir-registry__head';
    header.textContent =
      'Направления в CRM (' + dirItems.length + ') — нажмите ×, чтобы удалить пункт из CRM:';
    dirManageEl.appendChild(header);

    const tags = document.createElement('div');
    tags.className = 'deps-dir-registry__tags';
    if (!dirItems.length) {
      const empty = document.createElement('span');
      empty.className = 'deps-dir-registry__empty';
      empty.textContent = 'Нет направлений в CRM';
      tags.appendChild(empty);
    } else {
      const canDeleteLast = dirItems.length > 1;
      dirItems.forEach(function (dir) {
        const dirId = String(dir.ID);
        const dirLabel = String(dir.VALUE || '');
        const tag = document.createElement('span');
        tag.className = 'deps-dir-tag';

        const txt = document.createElement('span');
        txt.className = 'deps-dir-tag__label';
        txt.textContent = dirLabel;
        tag.appendChild(txt);

        if (canDeleteLast) {
          const delBtn = document.createElement('button');
          delBtn.type = 'button';
          delBtn.className = 'deps-dir-tag__del';
          delBtn.textContent = '×';
          delBtn.title = 'Удалить направление «' + dirLabel + '» из CRM';
          delBtn.setAttribute('aria-label', 'Удалить направление ' + dirLabel);
          delBtn.addEventListener('click', function () {
            handleAdminDeleteCatalog('direction', dirId, dirLabel, delBtn);
          });
          tag.appendChild(delBtn);
        }
        tags.appendChild(tag);
      });
    }
    dirManageEl.appendChild(tags);
  }
}

function renderListDependencies() {
  syncDepsCatalogControls();
  const container = document.getElementById('list-dependencies-container');
  if (!container) return;
  container.innerHTML = '';
  const secDef = fieldDefs[actualFields.section];
  const dirDef = fieldDefs[actualFields.direction];
  if (!secDef || !secDef.items || !dirDef || !dirDef.items) {
    container.innerHTML = '<p class="empty-note">Не найдены поля "Раздел" или "Направление"</p>';
    return;
  }
  const canDeleteSection = secDef.items.length > 1;
  const fragment = document.createDocumentFragment();
  secDef.items.forEach((sec) => {
    const secId = String(sec.ID);
    const secLabel = String(sec.VALUE || '');
    const checkedDirs = (settings.listDependencies && settings.listDependencies[secId]) || [];

    const block = document.createElement('div');
    block.className = 'dep-block';

    const title = document.createElement('div');
    title.className = 'dep-title';

    const titleText = document.createElement('span');
    titleText.textContent = 'Раздел: ' + secLabel;
    title.appendChild(titleText);

    const actions = document.createElement('div');
    actions.className = 'dep-title__actions';

    const quickAdd = document.createElement('button');
    quickAdd.type = 'button';
    quickAdd.className = 'dep-title__add';
    quickAdd.textContent = '+ Направление сюда';
    quickAdd.addEventListener('click', function () {
      const bindSelect = document.getElementById('deps-bind-section');
      const dirInput = document.getElementById('deps-new-direction');
      if (bindSelect) bindSelect.value = secId;
      if (dirInput) dirInput.focus();
    });
    actions.appendChild(quickAdd);

    if (canDeleteSection) {
      const delSecBtn = document.createElement('button');
      delSecBtn.type = 'button';
      delSecBtn.className = 'dep-title__del';
      delSecBtn.title = 'Удалить раздел «' + secLabel + '» из CRM';
      delSecBtn.setAttribute('aria-label', 'Удалить раздел ' + secLabel);
      delSecBtn.textContent = 'Удалить';
      delSecBtn.addEventListener('click', function () {
        handleAdminDeleteCatalog('section', secId, secLabel, delSecBtn);
      });
      actions.appendChild(delSecBtn);
    }

    title.appendChild(actions);
    block.appendChild(title);

    const list = document.createElement('div');
    list.className = 'dep-list';

    dirDef.items.forEach((dir) => {
      const isChecked = checkedDirs.includes(String(dir.ID));
      const label = document.createElement('label');
      label.className = 'dep-chip' + (isChecked ? ' selected' : '');

      const input = document.createElement('input');
      input.type = 'checkbox';
      input.className = 'dir-dep-check';
      input.setAttribute('data-sec', secId);
      input.value = String(dir.ID);
      input.checked = isChecked;

      const text = document.createTextNode(String(dir.VALUE || ''));

      label.appendChild(input);
      label.appendChild(text);
      list.appendChild(label);
    });

    block.appendChild(list);
    fragment.appendChild(block);
  });
  container.appendChild(fragment);
}

async function handleAdminAddCatalog(kind, btn) {
  if (typeof window.addCatalogEntry !== 'function') {
    showToast('Модуль каталога не загружен', 'error');
    return;
  }
  const isSection = kind === 'section';
  const input = document.getElementById(isSection ? 'deps-new-section' : 'deps-new-direction');
  const bindSelect = !isSection ? document.getElementById('deps-bind-section') : null;
  const value = input ? input.value.trim() : '';
  if (!value) {
    showToast(isSection ? 'Введите название раздела' : 'Введите название направления', 'error');
    if (input) input.focus();
    return;
  }
  const bindToSectionId = bindSelect ? bindSelect.value : '';
  const prevLabel = btn ? btn.textContent : '';
  if (btn) {
    btn.disabled = true;
    btn.textContent = 'Сохранение…';
  }
  try {
    const res = await window.addCatalogEntry({
      kind: kind,
      value: value,
      bindToSectionId: bindToSectionId,
      forceBind: Boolean(bindToSectionId),
    });
    if (input) input.value = '';
    if (res && res.alreadyExists) {
      showToast(
        'Такой пункт уже есть в CRM' + (bindToSectionId ? ' (привязка обновлена)' : ''),
        'info',
      );
    } else {
      showToast(
        (isSection ? 'Раздел «' : 'Направление «') + value + '» добавлен(о) в CRM',
        'success',
      );
    }
  } catch (err) {
    showToast(err && err.message ? err.message : 'Ошибка добавления в CRM', 'error');
  } finally {
    if (btn) {
      btn.disabled = false;
      btn.textContent = prevLabel;
    }
  }
}

async function handleAdminDeleteCatalog(kind, itemId, label, btn) {
  if (typeof window.deleteCatalogEntry !== 'function') {
    showToast('Модуль каталога не загружен', 'error');
    return;
  }
  const noun = kind === 'section' ? 'раздел' : 'направление';
  const promptText =
    'Удалить ' +
    noun +
    ' «' +
    (label || itemId) +
    '» из справочника CRM? У уже созданных закупок текстовые поля не изменятся, но выбрать этот пункт заново будет нельзя.';
  if (typeof window.confirm === 'function' && !window.confirm(promptText)) {
    return;
  }
  const prevText = btn ? btn.textContent : '';
  if (btn) {
    btn.disabled = true;
    btn.textContent = '…';
  }
  try {
    await window.deleteCatalogEntry({ kind: kind, itemId: itemId });
    showToast(
      (kind === 'section' ? 'Раздел «' : 'Направление «') + label + '» удалён из CRM',
      'info',
    );
  } catch (err) {
    showToast(err && err.message ? err.message : 'Ошибка удаления из CRM', 'error');
    if (btn) {
      btn.disabled = false;
      btn.textContent = prevText;
    }
  }
}

async function handleDepsSyncClick(btn) {
  if (typeof window.syncCatalogFromCrm !== 'function') return;
  const prevLabel = btn ? btn.textContent : '';
  if (btn) {
    btn.disabled = true;
    btn.textContent = 'Синхронизация…';
  }
  try {
    await window.syncCatalogFromCrm({ notify: true });
    syncDepsCatalogControls();
  } finally {
    if (btn) {
      btn.disabled = false;
      btn.textContent = prevLabel;
    }
  }
}

window.renderListDependencies = renderListDependencies;
window.syncDepsCatalogControls = syncDepsCatalogControls;
window.handleAdminAddCatalog = handleAdminAddCatalog;
window.handleAdminDeleteCatalog = handleAdminDeleteCatalog;
window.handleDepsSyncClick = handleDepsSyncClick;
