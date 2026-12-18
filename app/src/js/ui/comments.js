// js/ui/comments.js — Единый блок комментариев (2D-карточка + детали), редактирование и модалка истории

/* global NovaIcons */

(function (global) {
  'use strict';

  const collapseState = new Map();
  let activeHistoryPurchaseId = null;
  let activeHistoryEditId = null;
  let boundGlobalEvents = false;

  const ACTION_LABELS = {
    send_to_work: 'Отправка в работу',
    approve_terms: 'Согласование условий',
    send_to_rework: 'Отправка на доработку',
    reject_terms: 'Отклонение условий',
    approve_invoice: 'Утверждение счёта',
    reject_invoice: 'Отклонение счёта',
    confirm_payment: 'Подтверждение оплаты',
    confirm_receipt: 'Подтверждение получения',
    mark_delivery_arrived: 'Прибытие доставки',
    remove_postpone: 'Снятие отложки',
    manual: 'Комментарий',
    legacy: 'Импорт / предыдущая запись',
  };

  function svgIcon(name, size) {
    if (typeof NovaIcons !== 'undefined' && typeof NovaIcons.icon === 'function') {
      return NovaIcons.icon(name, size || 14);
    }
    return '';
  }

  function hasHistoryFieldMapped() {
    return Boolean(
      typeof actualFields !== 'undefined' &&
      actualFields.commentHistory &&
      typeof fieldDefs !== 'undefined' &&
      fieldDefs[actualFields.commentHistory],
    );
  }

  function hasPlainCommentFieldMapped() {
    return Boolean(
      typeof actualFields !== 'undefined' &&
      actualFields.comment &&
      typeof fieldDefs !== 'undefined' &&
      fieldDefs[actualFields.comment],
    );
  }

  function formatDateShort(iso) {
    if (!iso) return '';
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return '';
    return d.toLocaleDateString('ru-RU');
  }

  function formatDateTime(iso) {
    if (!iso) return '—';
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return '—';
    return d.toLocaleString('ru-RU', {
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  }

  function resolveStageMeta(stageId, item) {
    const id = String(stageId || (item && item.stageId) || '');
    const stageObj =
      typeof spStages !== 'undefined' && spStages && spStages[id] ? spStages[id] : null;
    if (typeof getNovaStageMeta === 'function') {
      const fake = item && String(item.stageId) === id ? item : { stageId: id };
      const meta = getNovaStageMeta(fake);
      if (meta) {
        return {
          code: String(meta.code || ''),
          name: String((stageObj && stageObj.name) || meta.label || ''),
          color: /^#[0-9a-f]{3,8}$/i.test(String(meta.color || ''))
            ? String(meta.color)
            : 'var(--st-01)',
        };
      }
    }
    return {
      code: '',
      name: String((stageObj && stageObj.name) || ''),
      color:
        stageObj && /^#[0-9a-f]{6}$/i.test(String(stageObj.color || ''))
          ? String(stageObj.color)
          : 'var(--st-01)',
    };
  }

  function getCurrentActor() {
    const user = typeof currentUser !== 'undefined' ? currentUser : null;
    const id = user && (user.ID || user.id) ? String(user.ID || user.id) : '';
    const namesMap = typeof userNames !== 'undefined' && userNames ? userNames : {};
    const nameFromUser =
      user && (user.NAME || user.LAST_NAME)
        ? [user.NAME, user.LAST_NAME].filter(Boolean).join(' ').trim()
        : '';
    const name = (id && namesMap[id]) || nameFromUser || (id ? `Пользователь #${id}` : 'Система');
    return { ID: id, id, name };
  }

  function getResolvedForItem(item) {
    if (!item || typeof CommentHistory === 'undefined') {
      return {
        current: null,
        history: [],
        allEntries: [],
        hasExternalLegacy: false,
        historyCount: 0,
        hasAny: false,
      };
    }
    return CommentHistory.resolvePurchaseComments(item, {
      commentField: typeof actualFields !== 'undefined' ? actualFields.comment : '',
      historyField: typeof actualFields !== 'undefined' ? actualFields.commentHistory : '',
      userNames: typeof userNames !== 'undefined' ? userNames : {},
      getStageMeta: (sid, it) => resolveStageMeta(sid, it),
    });
  }

  function collapseKey(context, purchaseId) {
    return `${context}:${String(purchaseId)}`;
  }

  function getCommentCollapseOpts() {
    const s = typeof settings !== 'undefined' && settings ? settings : {};
    return {
      maxChars: Number(s.commentCollapseChars) > 0 ? Number(s.commentCollapseChars) : 140,
      maxLines: Number(s.commentCollapseLines) > 0 ? Number(s.commentCollapseLines) : 2,
    };
  }

  function getCommentEditPermissionOpts() {
    const s = typeof settings !== 'undefined' && settings ? settings : {};
    return {
      isAdmin: typeof currentRole !== 'undefined' && currentRole === 'admin',
      allowAdminEdit: s.allowAdminEditComments === true,
    };
  }

  function isCommentCollapsed(context, purchaseId, text) {
    const key = collapseKey(context, purchaseId);
    if (collapseState.has(key)) return Boolean(collapseState.get(key));
    return (
      typeof CommentHistory !== 'undefined' &&
      CommentHistory.isLongComment(text, getCommentCollapseOpts())
    );
  }

  function toggleCommentCollapse(context, purchaseId, currentText) {
    const key = collapseKey(context, purchaseId);
    const next = !isCommentCollapsed(context, purchaseId, currentText);
    collapseState.set(key, next);
    return next;
  }

  function renderCommentBlock(item, opts) {
    if (!item) return '';
    const options = opts || {};
    const context = options.context === 'card' ? 'card' : 'view';
    const purchaseId = escapeHtml(String(item.id));
    const resolved = getResolvedForItem(item);
    const stageMeta = resolveStageMeta(item.stageId, item);
    const stageCode = options.stageCode || stageMeta.code || 'ST-01';
    const accent = options.stageColor || stageMeta.color || 'var(--st-01)';
    const accentStyle = ` style="--comment-accent: ${escapeHtml(accent)}"`;
    const historyMapped = hasHistoryFieldMapped();
    const user = typeof currentUser !== 'undefined' ? currentUser : null;

    // Нет комментария на текущем этапе
    if (!resolved.current) {
      if (context === 'card') {
        if (!resolved.historyCount) return '';
        return `<div class="pm-comment pm-comment--card pm-comment--stub" data-comment-box data-comment-context="card" data-purchase-id="${purchaseId}"${accentStyle}>
          <div class="pm-comment__head">
            <span class="pm-comment__label">Комментарии прошлых этапов</span>
            <span class="pm-comment__controls">
              <button class="pm-comment__icon-btn pm-comment__history-btn" type="button" data-comment-history="${purchaseId}" title="История комментариев" aria-label="Открыть историю комментариев (${resolved.historyCount})">${svgIcon('history', 13)}<span class="pm-comment__count">${resolved.historyCount}</span></button>
            </span>
          </div>
        </div>`;
      }

      // context === 'view'
      if (!resolved.historyCount) {
        return `<div class="pm-comment pm-comment--view pm-comment--empty" data-comment-box data-comment-context="view" data-purchase-id="${purchaseId}"${accentStyle}>
          <div class="pm-comment__empty-row">
            <button class="pm-comment__add-link" type="button" data-comment-add="${purchaseId}">${svgIcon('plus', 13)}<span>Добавить комментарий</span></button>
          </div>
          <div class="pm-comment__editor-slot" data-comment-editor-slot hidden></div>
        </div>`;
      }

      return `<div class="pm-comment pm-comment--view pm-comment--stub" data-comment-box data-comment-context="view" data-purchase-id="${purchaseId}"${accentStyle}>
        <div class="pm-comment__head">
          <span class="pm-comment__label">Комментария на ${escapeHtml(stageCode)} нет</span>
          <span class="pm-comment__controls">
            <button class="pm-comment__icon-btn pm-comment__history-btn" type="button" data-comment-history="${purchaseId}" title="История комментариев" aria-label="Открыть историю комментариев (${resolved.historyCount})">${svgIcon('history', 13)}<span class="pm-comment__count">${resolved.historyCount}</span></button>
            <button class="pm-comment__icon-btn" type="button" data-comment-add="${purchaseId}" title="Добавить комментарий" aria-label="Добавить комментарий на текущем этапе">${svgIcon('plus', 13)}</button>
          </span>
        </div>
        <div class="pm-comment__editor-slot" data-comment-editor-slot hidden></div>
      </div>`;
    }

    // Есть комментарий на текущем этапе (структурированный или legacy)
    const entry = resolved.current;
    const authorName =
      entry.authorName ||
      (entry.authorId && typeof userNames !== 'undefined' && userNames[entry.authorId]) ||
      (entry.authorId ? `Пользователь #${entry.authorId}` : 'Система');
    const dateStr = formatDateShort(entry.updatedAt || entry.createdAt);
    const entryStageCode = entry.stageCode || stageCode;
    const metaParts = [entryStageCode];
    if (dateStr) metaParts.push(dateStr);
    const isEdited = Array.isArray(entry.revisions) && entry.revisions.length > 0;
    const canEdit =
      historyMapped &&
      typeof CommentHistory !== 'undefined' &&
      CommentHistory.canEditCommentEntry(entry, user, getCommentEditPermissionOpts());
    const isLong =
      typeof CommentHistory !== 'undefined' &&
      CommentHistory.isLongComment(entry.text, getCommentCollapseOpts());
    const collapsed = isCommentCollapsed(context, item.id, entry.text);
    const collapseModeClass = collapsed
      ? isLong
        ? 'is-collapsed'
        : 'is-collapsed is-collapsed--short'
      : '';
    const toggleLabel = collapsed ? 'Развернуть' : 'Свернуть';
    const toggleIcon = collapsed ? 'chevron-down' : 'chevron-up';

    const historyBtnHtml =
      resolved.historyCount > 0
        ? `<button class="pm-comment__icon-btn pm-comment__history-btn" type="button" data-comment-history="${purchaseId}" title="История комментариев и правок" aria-label="История комментариев (${resolved.historyCount})">${svgIcon('history', 13)}<span class="pm-comment__count">${resolved.historyCount}</span></button>`
        : '';
    const editBtnHtml = canEdit
      ? `<button class="pm-comment__icon-btn" type="button" data-comment-edit="${escapeHtml(entry.id)}" data-purchase-id="${purchaseId}" title="Редактировать комментарий" aria-label="Редактировать комментарий">${svgIcon('edit', 13)}</button>`
      : '';
    const addBtnHtml =
      context === 'view'
        ? `<button class="pm-comment__icon-btn" type="button" data-comment-add="${purchaseId}" title="Добавить новый комментарий на текущем этапе" aria-label="Добавить комментарий">${svgIcon('plus', 13)}</button>`
        : '';
    const collapseBtnHtml = `<button class="pm-comment__icon-btn pm-comment__toggle-btn" type="button" data-comment-toggle="${purchaseId}" data-comment-context="${context}" aria-expanded="${String(!collapsed)}" title="${toggleLabel}" aria-label="${toggleLabel}">${svgIcon(toggleIcon, 13)}</button>`;

    const expandHintHtml =
      collapsed && isLong
        ? `<button class="pm-comment__more-btn" type="button" data-comment-toggle="${purchaseId}" data-comment-context="${context}">Развернуть</button>`
        : '';

    return `<div class="pm-comment pm-comment--${context} ${collapseModeClass}" data-comment-box data-comment-context="${context}" data-purchase-id="${purchaseId}" data-entry-id="${escapeHtml(entry.id)}"${accentStyle}>
      <div class="pm-comment__head">
        <span class="pm-comment__label">Комментарий · <strong class="pm-comment__author">${escapeHtml(authorName)}</strong>${isEdited ? ' <span class="pm-comment__edited" title="Комментарий редактировался">изм.</span>' : ''}</span>
        <span class="pm-comment__right">
          <span class="pm-comment__meta">${escapeHtml(metaParts.join(' · '))}</span>
          <span class="pm-comment__controls">${historyBtnHtml}${editBtnHtml}${addBtnHtml}${collapseBtnHtml}</span>
        </span>
      </div>
      <div class="pm-comment__body" data-comment-body>
        <p class="pm-comment__text">${escapeHtml(entry.text)}</p>
        ${expandHintHtml}
      </div>
      <div class="pm-comment__editor-slot" data-comment-editor-slot hidden></div>
    </div>`;
  }

  function fetchFreshItem(purchaseId) {
    return new Promise((resolve) => {
      if (typeof bx24CallWithTimeout !== 'function') {
        resolve(null);
        return;
      }
      bx24CallWithTimeout(
        'crm.item.get',
        { entityTypeId: ENTITY_TYPE_ID, id: purchaseId },
        function (res, errKind) {
          if (errKind || !res || (typeof res.error === 'function' && res.error())) {
            resolve(null);
            return;
          }
          const data = typeof res.data === 'function' ? res.data() : null;
          resolve((data && data.item) || data || null);
        },
        15000,
      );
    });
  }

  function updateItemFields(purchaseId, fields) {
    return new Promise((resolve) => {
      if (typeof bx24CallWithTimeout !== 'function') {
        resolve({ ok: false, error: 'BX24 недоступен' });
        return;
      }
      bx24CallWithTimeout(
        'crm.item.update',
        { entityTypeId: ENTITY_TYPE_ID, id: purchaseId, fields },
        function (res, errKind) {
          if (errKind === 'timeout') {
            resolve({ ok: false, error: 'Превышено время ожидания ответа CRM' });
            return;
          }
          if (!res || (typeof res.error === 'function' && res.error())) {
            const msg =
              typeof getApiErrorMessage === 'function'
                ? getApiErrorMessage(res)
                : 'Ошибка сохранения';
            resolve({ ok: false, error: msg });
            return;
          }
          resolve({ ok: true });
        },
        20000,
      );
    });
  }

  async function buildActionCommentFields(item, commentText, opts) {
    const options = opts || {};
    const cleaned =
      typeof CommentHistory !== 'undefined'
        ? CommentHistory.cleanCommentText(commentText)
        : String(commentText || '').trim();
    if (!cleaned) return {};

    const out = {};
    const commentField = hasPlainCommentFieldMapped() ? actualFields.comment : '';
    const historyField = hasHistoryFieldMapped() ? actualFields.commentHistory : '';

    if (commentField) out[commentField] = cleaned;
    if (!historyField || typeof CommentHistory === 'undefined') return out;

    let sourceItem = options.latestItem || null;
    if (!sourceItem && item && item.id) {
      sourceItem = await fetchFreshItem(item.id);
      if (!sourceItem) {
        if (typeof logAction === 'function') {
          logAction(
            `Не удалось прочитать свежую историю комментариев для закупки №${item.id}, используется локальный кэш`,
            'warning',
          );
        }
        sourceItem = item;
      }
    }
    if (!sourceItem) sourceItem = item || {};

    const targetStageId = String(
      options.targetStageId || sourceItem.stageId || (item && item.stageId) || '',
    );
    const stageMeta = resolveStageMeta(targetStageId, sourceItem);
    const legacyStageMeta = resolveStageMeta(sourceItem.stageId, sourceItem);
    const permOpts = getCommentEditPermissionOpts();
    const actor = Object.assign({}, getCurrentActor(), permOpts);
    const namesMap = typeof userNames !== 'undefined' && userNames ? userNames : {};
    const legacyAuthorId = sourceItem.updatedBy ? String(sourceItem.updatedBy) : '';
    const legacyAuthorName =
      (legacyAuthorId && namesMap[legacyAuthorId]) ||
      (legacyAuthorId ? `Пользователь #${legacyAuthorId}` : 'Система');

    const res = CommentHistory.appendStageComment(
      sourceItem[historyField] || '',
      commentField ? sourceItem[commentField] || '' : '',
      {
        stageId: targetStageId,
        stageCode: stageMeta.code,
        stageName: stageMeta.name,
        action: options.action || 'manual',
        authorId: actor.id,
        authorName: actor.name,
        text: cleaned,
        legacyMeta: {
          stageId: String(sourceItem.stageId || ''),
          stageCode: legacyStageMeta.code,
          stageName: legacyStageMeta.name,
          authorId: legacyAuthorId,
          authorName: legacyAuthorName,
          createdAt: String(sourceItem.updatedTime || ''),
        },
      },
    );

    if (res.ok) {
      out[historyField] = res.serialized;
      if (commentField) out[commentField] = res.syncedComment;
    }
    return out;
  }

  function findLocalItem(purchaseId) {
    if (typeof items === 'undefined' || !Array.isArray(items)) return null;
    return items.find((i) => String(i.id) === String(purchaseId)) || null;
  }

  function refreshCommentViews(purchaseId) {
    const item = findLocalItem(purchaseId);
    if (!item || typeof document === 'undefined') return;

    // 1. Обновляем все совпадающие 2D-карточки (включая реальную и .carousel__clone)
    const cardEls =
      typeof document.querySelectorAll === 'function'
        ? document.querySelectorAll(`.purchase-card[data-id="${String(purchaseId)}"]`)
        : [];
    const meta = resolveStageMeta(item.stageId, item);
    const newCardHtml = renderCommentBlock(item, {
      context: 'card',
      stageColor: meta.color,
      stageCode: meta.code,
      stageName: meta.name,
    });
    Array.prototype.forEach.call(cardEls, function (cardEl) {
      const novaCard = cardEl && cardEl.querySelector ? cardEl.querySelector('.nova-card') : null;
      if (!novaCard) return;
      const existingBox = novaCard.querySelector('[data-comment-box][data-comment-context="card"]');
      if (existingBox) {
        if (newCardHtml) {
          existingBox.outerHTML = newCardHtml;
        } else {
          existingBox.remove();
        }
      } else if (newCardHtml) {
        const actionsEl = novaCard.querySelector('.purchase-card__actions');
        if (actionsEl) {
          actionsEl.insertAdjacentHTML('afterend', newCardHtml);
        } else {
          novaCard.insertAdjacentHTML('beforeend', newCardHtml);
        }
      }
      // На клонах карусели интерактивные элементы не должны попадать в Tab-порядок
      if (typeof cardEl.closest === 'function' && cardEl.closest('.carousel__clone')) {
        const cloneControls = novaCard.querySelectorAll(
          '[data-comment-box] button, [data-comment-box] a, [data-comment-box] textarea',
        );
        Array.prototype.forEach.call(cloneControls, function (ctrl) {
          ctrl.tabIndex = -1;
        });
      }
    });

    // 2. Обновляем открытую шторку детального просмотра
    const viewModal = document.getElementById('modal-view');
    if (
      viewModal &&
      viewModal.style.display === 'flex' &&
      String(typeof activePurchaseId !== 'undefined' ? activePurchaseId : '') === String(purchaseId)
    ) {
      const viewBox = document.querySelector(
        '#view-body [data-comment-box][data-comment-context="view"]',
      );
      const meta = resolveStageMeta(item.stageId, item);
      const newViewHtml = renderCommentBlock(item, {
        context: 'view',
        stageColor: meta.color,
        stageCode: meta.code,
        stageName: meta.name,
      });
      if (viewBox) {
        viewBox.outerHTML = newViewHtml;
      } else if (typeof openViewModal === 'function') {
        openViewModal(item.id);
      }
    }

    // 3. Обновляем открытую модалку истории, если она открыта для этой закупки
    const histModal = document.getElementById('modal-comment-history');
    if (
      histModal &&
      histModal.style.display === 'flex' &&
      String(activeHistoryPurchaseId) === String(purchaseId)
    ) {
      renderHistoryModal(item);
    }
  }

  async function saveNewStageComment(purchaseId, rawText) {
    if (!hasHistoryFieldMapped()) {
      if (typeof showToast === 'function') {
        showToast('Настройте поле «История комментариев (JSON)» в Настройки → Поля CRM', 'warning');
      }
      return false;
    }
    const item = findLocalItem(purchaseId);
    if (!item) {
      if (typeof showToast === 'function') showToast('Закупка не найдена', 'error');
      return false;
    }
    const cleaned = CommentHistory.cleanCommentText(rawText);
    if (!cleaned) {
      if (typeof showToast === 'function') showToast('Комментарий не может быть пустым', 'error');
      return false;
    }

    const freshItem = await fetchFreshItem(item.id);
    if (!freshItem) {
      if (typeof showToast === 'function') {
        showToast('Не удалось загрузить актуальные данные закупки из CRM', 'error');
      }
      return false;
    }

    const fields = await buildActionCommentFields(item, cleaned, {
      targetStageId: freshItem.stageId || item.stageId,
      action: 'manual',
      latestItem: freshItem,
    });
    if (!Object.keys(fields).length) return false;

    const saveRes = await updateItemFields(item.id, fields);
    if (!saveRes.ok) {
      if (typeof showToast === 'function') {
        showToast('Ошибка сохранения комментария: ' + (saveRes.error || ''), 'error');
      }
      return false;
    }

    Object.keys(fields).forEach((k) => {
      item[k] = fields[k];
    });
    if (freshItem.stageId) item.stageId = freshItem.stageId;
    if (typeof showToast === 'function') showToast('Комментарий добавлен', 'success');
    refreshCommentViews(item.id);
    return true;
  }

  async function saveEditedComment(purchaseId, entryId, rawText) {
    if (!hasHistoryFieldMapped()) {
      if (typeof showToast === 'function') {
        showToast('Настройте поле «История комментариев (JSON)» в Настройки → Поля CRM', 'warning');
      }
      return false;
    }
    const item = findLocalItem(purchaseId);
    if (!item) {
      if (typeof showToast === 'function') showToast('Закупка не найдена', 'error');
      return false;
    }

    const freshItem = await fetchFreshItem(item.id);
    if (!freshItem) {
      if (typeof showToast === 'function') {
        showToast('Не удалось загрузить актуальные данные закупки из CRM', 'error');
      }
      return false;
    }

    const historyField = actualFields.commentHistory;
    const commentField = hasPlainCommentFieldMapped() ? actualFields.comment : '';
    const permOpts = getCommentEditPermissionOpts();
    const actor = Object.assign({}, getCurrentActor(), permOpts);
    const stageId = String(freshItem.stageId || item.stageId || '');
    const editRes = CommentHistory.editCommentEntry(
      freshItem[historyField] || '',
      entryId,
      rawText,
      actor,
      stageId,
      undefined,
      commentField ? freshItem[commentField] || '' : '',
    );

    if (!editRes.ok) {
      if (typeof showToast === 'function')
        showToast(editRes.error || 'Не удалось сохранить', 'error');
      return false;
    }
    if (!editRes.changed) {
      if (String(activeHistoryEditId) === String(entryId)) activeHistoryEditId = null;
      refreshCommentViews(item.id);
      return true;
    }

    const fields = { [historyField]: editRes.serialized };
    if (editRes.shouldSyncPlainComment && commentField) {
      fields[commentField] = editRes.syncedComment;
    }

    const saveRes = await updateItemFields(item.id, fields);
    if (!saveRes.ok) {
      if (typeof showToast === 'function') {
        showToast('Ошибка сохранения комментария: ' + (saveRes.error || ''), 'error');
      }
      return false;
    }

    Object.keys(fields).forEach((k) => {
      item[k] = fields[k];
    });
    if (String(activeHistoryEditId) === String(entryId)) activeHistoryEditId = null;
    if (typeof showToast === 'function') showToast('Комментарий обновлён', 'success');
    refreshCommentViews(item.id);
    return true;
  }

  function buildEditorHtml(opts) {
    const mode = opts.mode === 'edit' ? 'edit' : 'add';
    const purchaseId = escapeHtml(String(opts.purchaseId));
    const entryIdAttr = opts.entryId ? ` data-entry-id="${escapeHtml(String(opts.entryId))}"` : '';
    const placeholder =
      mode === 'edit' ? 'Отредактируйте комментарий…' : 'Введите комментарий для текущего этапа…';
    const value = escapeHtml(opts.initialText || '');
    return `<div class="pm-comment__editor" data-comment-editor data-editor-mode="${mode}" data-purchase-id="${purchaseId}"${entryIdAttr}>
      <textarea class="pm-comment__textarea" data-comment-input rows="3" placeholder="${placeholder}">${value}</textarea>
      <div class="pm-comment__editor-actions">
        <span class="pm-comment__editor-hint">Ctrl+Enter — сохранить</span>
        <div class="pm-comment__editor-btns">
          <button class="pm-comment__btn pm-comment__btn--ghost" type="button" data-comment-cancel>${svgIcon('x', 13)}<span>Отмена</span></button>
          <button class="pm-comment__btn pm-comment__btn--primary" type="button" data-comment-save>${svgIcon('check', 13)}<span>Сохранить</span></button>
        </div>
      </div>
    </div>`;
  }

  function openInlineEditor(boxEl, opts) {
    if (!boxEl) return;
    if (!hasHistoryFieldMapped()) {
      if (typeof showToast === 'function') {
        showToast('Настройте поле «История комментариев (JSON)» в Настройки → Поля CRM', 'warning');
      }
      return;
    }
    const slot = boxEl.querySelector('[data-comment-editor-slot]');
    if (!slot) return;
    const body = boxEl.querySelector('[data-comment-body]');
    if (opts.mode === 'edit' && body) body.hidden = true;
    slot.innerHTML = buildEditorHtml(opts);
    slot.hidden = false;
    boxEl.classList.add('is-editing');
    const textarea = slot.querySelector('[data-comment-input]');
    if (textarea) {
      textarea.focus();
      try {
        textarea.setSelectionRange(textarea.value.length, textarea.value.length);
      } catch {}
    }
  }

  function closeInlineEditor(editorEl) {
    if (!editorEl) return;
    const boxEl = editorEl.closest('[data-comment-box]');
    if (boxEl) {
      const slot = boxEl.querySelector('[data-comment-editor-slot]');
      const body = boxEl.querySelector('[data-comment-body]');
      if (slot) {
        slot.innerHTML = '';
        slot.hidden = true;
      }
      if (body) body.hidden = false;
      boxEl.classList.remove('is-editing');
      return;
    }
    // Если редактор внутри модалки истории
    if (editorEl.closest('#modal-comment-history')) {
      activeHistoryEditId = null;
      const item = findLocalItem(activeHistoryPurchaseId);
      if (item) renderHistoryModal(item);
    }
  }

  function renderHistoryModal(item) {
    const titleEl = document.getElementById('comment-history-title');
    const bodyEl = document.getElementById('comment-history-body');
    if (!bodyEl) return;

    if (titleEl) {
      titleEl.textContent = `История комментариев · Закупка №${item.id}`;
    }

    const resolved = getResolvedForItem(item);
    const list = resolved.allEntries || [];
    const currentId = resolved.current ? String(resolved.current.id) : '';
    const user = typeof currentUser !== 'undefined' ? currentUser : null;
    const historyMapped = hasHistoryFieldMapped();

    if (!list.length) {
      bodyEl.innerHTML =
        '<p class="ch-empty">У этой закупки пока нет сохранённых комментариев.</p>';
      return;
    }

    const itemsHtml = list
      .map((entry) => {
        const meta = resolveStageMeta(entry.stageId, item);
        const stageCode = entry.stageCode || meta.code || 'ST-01';
        const stageName = entry.stageName || meta.name || '';
        const stageLabel = stageName ? `${stageCode} · ${stageName}` : stageCode;
        const authorName =
          entry.authorName ||
          (entry.authorId && typeof userNames !== 'undefined' && userNames[entry.authorId]) ||
          (entry.authorId ? `Пользователь #${entry.authorId}` : 'Система');
        const isCurrent = String(entry.id) === currentId && !entry.isLegacy;
        const canEdit =
          historyMapped &&
          typeof CommentHistory !== 'undefined' &&
          CommentHistory.canEditCommentEntry(entry, user, getCommentEditPermissionOpts());
        const isEditingThis =
          activeHistoryEditId && String(activeHistoryEditId) === String(entry.id);
        const actionLabel = ACTION_LABELS[entry.action] || '';
        const revisions = Array.isArray(entry.revisions) ? entry.revisions.slice().reverse() : [];

        const revisionsHtml = revisions.length
          ? `<details class="ch-revisions">
              <summary class="ch-revisions__summary">${svgIcon('history', 12)}<span>История правок (${revisions.length})</span></summary>
              <ol class="ch-revisions__list">
                ${revisions
                  .map(
                    (rev) => `<li class="ch-revisions__item">
                      <span class="ch-revisions__meta">${escapeHtml(formatDateTime(rev.editedAt))}</span>
                      <p class="ch-revisions__text">${escapeHtml(rev.text)}</p>
                    </li>`,
                  )
                  .join('')}
              </ol>
            </details>`
          : '';

        return `<article class="ch-entry${isCurrent ? ' is-current' : ''}" style="--comment-accent: ${escapeHtml(meta.color)}" data-history-entry-id="${escapeHtml(entry.id)}">
          <div class="ch-entry__head">
            <div class="ch-entry__stage">
              <span class="ch-entry__dot" aria-hidden="true"></span>
              <span class="ch-entry__stage-label">${escapeHtml(stageLabel)}</span>
              ${isCurrent ? '<span class="ch-entry__badge">Текущий этап</span>' : ''}
              ${entry.isLegacy ? '<span class="ch-entry__badge ch-entry__badge--muted">Архив</span>' : ''}
            </div>
            <div class="ch-entry__right">
              <span class="ch-entry__date">${escapeHtml(formatDateTime(entry.updatedAt || entry.createdAt))}</span>
              ${
                canEdit && !isEditingThis
                  ? `<button class="pm-comment__icon-btn" type="button" data-history-edit="${escapeHtml(entry.id)}" title="Редактировать свой комментарий" aria-label="Редактировать комментарий">${svgIcon('edit', 13)}</button>`
                  : ''
              }
            </div>
          </div>
          <div class="ch-entry__sub">
            <strong class="ch-entry__author">${escapeHtml(authorName)}</strong>
            ${actionLabel ? `<span class="ch-entry__action">${escapeHtml(actionLabel)}</span>` : ''}
          </div>
          ${
            isEditingThis
              ? buildEditorHtml({
                  mode: 'edit',
                  purchaseId: item.id,
                  entryId: entry.id,
                  initialText: entry.text,
                })
              : `<p class="ch-entry__text">${escapeHtml(entry.text)}</p>`
          }
          ${revisionsHtml}
        </article>`;
      })
      .join('');

    bodyEl.innerHTML = `<div class="ch-list">${itemsHtml}</div>`;
    if (activeHistoryEditId) {
      const textarea = bodyEl.querySelector('[data-comment-input]');
      if (textarea) {
        textarea.focus();
        try {
          textarea.setSelectionRange(textarea.value.length, textarea.value.length);
        } catch {}
      }
    }
  }

  function openCommentHistoryModal(purchaseId, openerEl) {
    const item = findLocalItem(purchaseId);
    if (!item) {
      if (typeof showToast === 'function') showToast('Закупка не найдена', 'error');
      return;
    }
    activeHistoryPurchaseId = String(item.id);
    activeHistoryEditId = null;
    renderHistoryModal(item);
    if (typeof openModal === 'function') {
      openModal('modal-comment-history', openerEl);
    } else {
      const overlay = document.getElementById('modal-comment-history');
      if (overlay) overlay.style.display = 'flex';
    }
  }

  function closeCommentHistoryModal() {
    activeHistoryEditId = null;
    if (typeof closeModal === 'function') {
      closeModal('modal-comment-history');
    } else {
      const overlay = document.getElementById('modal-comment-history');
      if (overlay) overlay.style.display = 'none';
    }
  }

  async function handleEditorSave(saveBtn) {
    const editorEl = saveBtn.closest('[data-comment-editor]');
    if (!editorEl) return;
    const input = editorEl.querySelector('[data-comment-input]');
    const text = input ? input.value : '';
    const mode = editorEl.getAttribute('data-editor-mode');
    const purchaseId = editorEl.getAttribute('data-purchase-id');
    const entryId = editorEl.getAttribute('data-entry-id');

    const buttons = editorEl.querySelectorAll('button');
    buttons.forEach((b) => {
      b.disabled = true;
    });
    try {
      const ok =
        mode === 'edit' && entryId
          ? await saveEditedComment(purchaseId, entryId, text)
          : await saveNewStageComment(purchaseId, text);
      if (ok) {
        activeHistoryEditId = null;
        closeInlineEditor(editorEl);
      }
    } finally {
      buttons.forEach((b) => {
        b.disabled = false;
      });
    }
  }

  function bindGlobalListeners() {
    if (boundGlobalEvents || typeof document === 'undefined') return;
    boundGlobalEvents = true;

    document.addEventListener('click', function (event) {
      const target = event.target;
      if (!target || typeof target.closest !== 'function') return;

      // Клик внутри блока комментария на 2D-карточке не должен открывать шторку просмотра
      const cardCommentBox = target.closest('[data-comment-box][data-comment-context="card"]');
      if (cardCommentBox) {
        event.stopPropagation();
      }

      const toggleBtn = target.closest('[data-comment-toggle]');
      if (toggleBtn) {
        event.preventDefault();
        event.stopPropagation();
        const pid = toggleBtn.getAttribute('data-comment-toggle');
        const ctx = toggleBtn.getAttribute('data-comment-context') || 'view';
        const item = findLocalItem(pid);
        const resolved = item ? getResolvedForItem(item) : null;
        const text = resolved && resolved.current ? resolved.current.text : '';
        toggleCommentCollapse(ctx, pid, text);
        refreshCommentViews(pid);
        return;
      }

      const histBtn = target.closest('[data-comment-history]');
      if (histBtn) {
        event.preventDefault();
        event.stopPropagation();
        openCommentHistoryModal(histBtn.getAttribute('data-comment-history'), histBtn);
        return;
      }

      const addBtn = target.closest('[data-comment-add]');
      if (addBtn) {
        event.preventDefault();
        event.stopPropagation();
        const pid = addBtn.getAttribute('data-comment-add');
        const box = addBtn.closest('[data-comment-box]');
        openInlineEditor(box, { mode: 'add', purchaseId: pid, initialText: '' });
        return;
      }

      const editBtn = target.closest('[data-comment-edit]');
      if (editBtn) {
        event.preventDefault();
        event.stopPropagation();
        const entryId = editBtn.getAttribute('data-comment-edit');
        const pid = editBtn.getAttribute('data-purchase-id');
        const item = findLocalItem(pid);
        const resolved = item ? getResolvedForItem(item) : null;
        const initialText =
          resolved && resolved.current && String(resolved.current.id) === String(entryId)
            ? resolved.current.text
            : '';
        const box = editBtn.closest('[data-comment-box]');
        openInlineEditor(box, {
          mode: 'edit',
          purchaseId: pid,
          entryId,
          initialText,
        });
        return;
      }

      const histEditBtn = target.closest('[data-history-edit]');
      if (histEditBtn) {
        event.preventDefault();
        event.stopPropagation();
        activeHistoryEditId = histEditBtn.getAttribute('data-history-edit');
        const item = findLocalItem(activeHistoryPurchaseId);
        if (item) renderHistoryModal(item);
        return;
      }

      const cancelBtn = target.closest('[data-comment-cancel]');
      if (cancelBtn) {
        event.preventDefault();
        event.stopPropagation();
        closeInlineEditor(cancelBtn.closest('[data-comment-editor]'));
        return;
      }

      const saveBtn = target.closest('[data-comment-save]');
      if (saveBtn) {
        event.preventDefault();
        event.stopPropagation();
        handleEditorSave(saveBtn);
        return;
      }

      const closeHistBtn = target.closest('[data-comment-history-close]');
      if (closeHistBtn) {
        event.preventDefault();
        event.stopPropagation();
        closeCommentHistoryModal();
        return;
      }

      // Клик по подложке #modal-comment-history закрывает только её
      if (target.id === 'modal-comment-history') {
        closeCommentHistoryModal();
      }
    });

    // Capture-фаза для Escape в активном inline-редакторе — не даём закрыть родительскую модалку
    document.addEventListener(
      'keydown',
      function (event) {
        const target = event.target;
        if (!target || typeof target.closest !== 'function') return;
        const editor = target.closest('[data-comment-editor]');
        if (!editor) return;

        if (event.key === 'Escape') {
          event.preventDefault();
          event.stopPropagation();
          closeInlineEditor(editor);
          return;
        }
        if (event.key === 'Enter' && (event.ctrlKey || event.metaKey)) {
          event.preventDefault();
          event.stopPropagation();
          const saveBtn = editor.querySelector('[data-comment-save]');
          if (saveBtn && !saveBtn.disabled) handleEditorSave(saveBtn);
        }
      },
      true,
    );
  }

  bindGlobalListeners();

  global.PurchaseCommentsUI = {
    renderCommentBlock,
    buildActionCommentFields,
    openCommentHistoryModal,
    closeCommentHistoryModal,
    saveNewStageComment,
    saveEditedComment,
    isCommentCollapsed,
    toggleCommentCollapse,
    refreshCommentViews,
  };
  global.openCommentHistoryModal = openCommentHistoryModal;
  global.closeCommentHistoryModal = closeCommentHistoryModal;
})(typeof window !== 'undefined' ? window : globalThis);
