// js/logic/settings/bot.js — Вкладка "Чат-бот" в панели настроек

function renderBotStatus() {
  const box = document.getElementById('bot-status-box');
  if (!box) return;
  const botId = settings.botId || localStorage.getItem('b24_bot_id') || '—';
  const chatId =
    lastBotStatus.chatId || settings.chatId || localStorage.getItem('b24_group_chat_id') || '—';
  const res = lastBotStatus.result || 'нет данных';
  const ts = lastBotStatus.ts ? new Date(lastBotStatus.ts).toLocaleTimeString('ru-RU') : '—';
  const ok = /ok/.test(res);
  const handlerUrl = getBotHandlerUrl() || '—';

  box.innerHTML = `
    <div class="bot-stat"><span class="bot-stat-label">ID бота</span><span class="bot-stat-value">${escapeHtml(String(botId))}</span></div>
    <div class="bot-stat"><span class="bot-stat-label">Последний диалог</span><span class="bot-stat-value">${escapeHtml(String(chatId))}</span></div>
    <div class="bot-stat"><span class="bot-stat-label">Последняя доставка</span><span class="bot-stat-value ${ok ? 'bot-stat-value--ok' : 'bot-stat-value--bad'}">${escapeHtml(String(res))} @ ${escapeHtml(String(ts))}</span></div>
    <div class="bot-stat"><span class="bot-stat-label">Handler</span><span class="bot-stat-value text-word-break">${escapeHtml(String(handlerUrl))}</span></div>
  `;
  renderBotChats();
}

function resetBotChat() {
  if (!confirm('Сбросить диалоги бота? Приложение создаст новые при следующем уведомлении.'))
    return;
  if (typeof resetAutoChat === 'function') {
    resetAutoChat();
  } else {
    localStorage.removeItem('b24_group_chat_id');
    Object.keys(localStorage)
      .filter(function (k) {
        return k.indexOf('b24_bot_chat_') === 0;
      })
      .forEach(function (k) {
        localStorage.removeItem(k);
      });
  }
  Object.keys(localStorage)
    .filter(function (k) {
      return k.indexOf('b24_dk_') === 0;
    })
    .forEach(function (k) {
      localStorage.removeItem(k);
    });
  const el = document.getElementById('set-chatid');
  if (el) el.value = '';
  logAction('Диалоги бота сброшены. Перезагрузка...', 'info');
  showToast('Диалоги сброшены, перезагрузка...', 'success');
  setTimeout(function () {
    location.reload();
  }, 800);
}

// Тестовая отправка. dedupeBase содержит Date.now() — это КОРРЕКТНО для теста:
// пользователь должен иметь возможность отправить тестовое сообщение повторно,
// в отличие от бизнес-уведомлений, где дедуп предотвращает спам.
function testBotSend() {
  const uid = parseInt(currentUser.ID, 10);
  logAction('Тестовая отправка (личная) пользователю ' + uid + '...', 'info');
  notifyUserViaBot(
    uid,
    'Тестовое сообщение',
    'Проверка ЛИЧНОЙ ветки чат-бота «' +
      BOT_NAME +
      '». Если вы видите это в личном чате с ботом — личная доставка работает.',
    [{ text: '📋 Открыть приложение', url: buildAppLink('view', uid, 'my_requests') }],
    function (ok) {
      renderBotStatus();
      if (ok) showToast('Личное тестовое сообщение отправлено', 'success');
      else showToast('Личная доставка не удалась — см. логи', 'error');
    },
    'test_' + uid + '_' + Date.now(),
  );

  logAction('Тестовая отправка (групповой статус)...', 'info');
  notifyGroupStatus(
    'Тест группового чата',
    'Проверка СТАТУСНОЙ доставки в общий чат «' +
      GROUP_CHAT_TITLE +
      '». Если видите это здесь — групповая доставка работает.',
    [uid],
    function (okG) {
      renderBotStatus();
      if (okG) showToast('Групповой тестовый статус отправлен', 'success');
      else showToast('Групповая доставка не удалась — см. логи', 'error');
    },
    'test_group_' + uid + '_' + Date.now(),
  );
}

// Реестр чатов бота: групповой чат из настроек/кэша и личные чаты из кэша
// этого браузера (ключи b24_bot_chat_<userId>). Чистая функция — тестируется отдельно.
function collectBotChatRows(storageSnapshot, groupChatId) {
  const rows = [];
  const groupId = groupChatId ? String(groupChatId).trim() : '';
  if (groupId && groupId !== '—') {
    rows.push({ kind: 'group', key: 'b24_group_chat_id', chatId: groupId, userId: '' });
  }
  Object.keys(storageSnapshot || {}).forEach((key) => {
    if (key.indexOf('b24_bot_chat_') !== 0) return;
    const chatId = String(storageSnapshot[key] || '').trim();
    if (!chatId) return;
    rows.push({
      kind: 'personal',
      key: key,
      chatId: chatId,
      userId: key.slice('b24_bot_chat_'.length),
    });
  });
  rows.sort((a, b) => {
    if (a.kind !== b.kind) return a.kind === 'group' ? -1 : 1;
    return String(a.userId).localeCompare(String(b.userId), 'ru', { numeric: true });
  });
  return rows;
}

function botChatUserLabel(userId) {
  const users = typeof allUsers === 'object' && Array.isArray(allUsers) ? allUsers : [];
  const found = users.find((u) => String(u.ID) === String(userId));
  if (found) {
    const name = [found.NAME, found.LAST_NAME].filter(Boolean).join(' ').trim();
    if (name) return name;
  }
  return 'ID ' + userId;
}

function deleteBotChatRow(kind, key) {
  const label = kind === 'group' ? 'групповой чат' : 'личный чат';
  if (
    !confirm(
      'Удалить ' +
        label +
        ' из реестра? Кэш будет сброшен, чат пересоздастся при следующем уведомлении.',
    )
  )
    return;
  try {
    localStorage.removeItem(key);
  } catch (e) {}
  if (kind === 'group') {
    if (settings) settings.chatId = '';
    const el = document.getElementById('set-chatid');
    if (el) el.value = '';
  }
  logAction('Чат бота удалён из реестра: ' + key, 'info');
  showToast('Чат удалён из реестра', 'success');
  renderBotStatus();
}

function renderBotChats() {
  const box = document.getElementById('bot-chats-container');
  if (!box) return;
  const snapshot = {};
  try {
    Object.keys(localStorage).forEach((key) => {
      if (key.indexOf('b24_bot_chat_') === 0) snapshot[key] = localStorage.getItem(key);
    });
  } catch (e) {}
  const chatIdInput = document.getElementById('set-chatid');
  const groupChatId =
    (chatIdInput && chatIdInput.value) ||
    (settings && settings.chatId) ||
    localStorage.getItem('b24_group_chat_id') ||
    '';
  const rows = collectBotChatRows(snapshot, groupChatId);

  box.replaceChildren();
  const title = document.createElement('div');
  title.className = 'bot-chats__title';
  title.textContent = 'Чаты бота (реестр этого браузера)';
  box.appendChild(title);

  const hint = document.createElement('p');
  hint.className = 'field-hint';
  hint.textContent =
    'Личные чаты берутся из кэша этого браузера. Удаление сбрасывает кэш — чат пересоздастся при следующем уведомлении; групповой дополнительно очищается в настройках (сохранится кнопкой «Сохранить»).';
  box.appendChild(hint);

  if (!rows.length) {
    const empty = document.createElement('p');
    empty.className = 'empty-note';
    empty.textContent = 'Чаты пока не созданы в этом браузере.';
    box.appendChild(empty);
    return;
  }

  const head = document.createElement('div');
  head.className = 'bot-chats__row bot-chats__row--head';
  ['Тип', 'Сотрудник', 'ID чата', ''].forEach((text) => {
    const cell = document.createElement('span');
    cell.textContent = text;
    head.appendChild(cell);
  });
  box.appendChild(head);

  rows.forEach((row) => {
    const line = document.createElement('div');
    line.className = 'bot-chats__row';
    const kind = document.createElement('span');
    kind.textContent = row.kind === 'group' ? 'Группа' : 'Личный';
    const who = document.createElement('span');
    who.className = 'bot-chats__who';
    who.textContent =
      row.kind === 'group'
        ? typeof GROUP_CHAT_TITLE !== 'undefined' && GROUP_CHAT_TITLE
          ? GROUP_CHAT_TITLE
          : 'Групповой чат'
        : botChatUserLabel(row.userId);
    const chatIdCell = document.createElement('span');
    chatIdCell.className = 'bot-chats__id';
    chatIdCell.textContent = row.chatId;
    const del = document.createElement('button');
    del.type = 'button';
    del.className = 'btn btn-sm btn-danger';
    del.textContent = 'Удалить';
    del.addEventListener('click', () => deleteBotChatRow(row.kind, row.key));
    line.append(kind, who, chatIdCell, del);
    box.appendChild(line);
  });
}

window.renderBotStatus = renderBotStatus;
window.resetBotChat = resetBotChat;
window.testBotSend = testBotSend;
window.renderBotChats = renderBotChats;
