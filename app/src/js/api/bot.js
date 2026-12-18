// js/api/bot.js — Чат-бот уведомлений (imbot.v2)

const BOT_NAME = 'Закупки · Приложение';
const GROUP_CHAT_TITLE = 'Закупки · Уведомления';
const BOT_CODE = 'purchase_app_bot';
var lastBotStatus = { botId: '', chatId: '', result: '', ts: 0 };

const BOT_REQUEST_TIMEOUT_MS = 15000;
const BOT_RETRY_ON_429_MS = 5000;
const DEDUP_TTL_MS = 30 * 24 * 60 * 60 * 1000; // 30 дней

function callIfFn(v) {
  if (typeof v === 'function') {
    try {
      return v();
    } catch (e) {
      return '';
    }
  }
  return v;
}

function describeError(res) {
  try {
    const e = res.error();
    if (!e) return 'Код ошибки: UNKNOWN';
    let code = 'UNKNOWN',
      desc = '';
    if (typeof e === 'string') {
      code = e;
    } else if (typeof e === 'object') {
      let src = e;
      if (typeof e.getError === 'function') {
        try {
          src = e.getError() || e;
        } catch (_) {}
      } else if (e.ex && typeof e.ex === 'object') {
        src = e.ex;
      }
      code = callIfFn(src.error) || callIfFn(src.code) || 'UNKNOWN';
      desc = callIfFn(src.error_description) || callIfFn(src.description) || '';
    }
    if (!desc) desc = callIfFn(res.error_description) || '';
    if (typeof desc === 'function') desc = callIfFn(desc) || '';
    const raw = 'Код ошибки: ' + code + (desc ? ' | ' + desc : '');
    return typeof sanitizeErrorText === 'function' ? sanitizeErrorText(raw) : raw;
  } catch (_) {
    return 'Код ошибки: UNKNOWN';
  }
}

function getBotHandlerUrl() {
  const saved = (settings.botHandler || '').trim();
  if (saved) return saved;
  return window.location.href.split('?')[0].split('#')[0];
}

function hashStr(s) {
  let h = 0;
  const str = String(s || '');
  for (let i = 0; i < str.length; i++) {
    h = (Math.imul(h, 31) + str.charCodeAt(i)) | 0;
  }
  return 'h' + (h >>> 0);
}

// ✅ FIX: дедупликация — TTL 30 дней, старые записи чистятся
function checkDedup(key) {
  if (!key) return false;
  const k = 'b24_dk_ok_' + key;
  try {
    const ts = parseInt(localStorage.getItem(k) || '0', 10);
    if (Date.now() - ts < 10 * 60 * 1000) {
      logAction('Дубль успешного уведомления ' + key + ' пропущен', 'info');
      return true;
    }
  } catch (e) {}
  return false;
}

// ✅ FIX: TTL для markDedupSuccess + очистка старых записей
function markDedupSuccess(key) {
  if (!key) return;
  const k = 'b24_dk_ok_' + key;
  try {
    localStorage.setItem(k, String(Date.now()));
    // Очистка старых записей (>30 дней) — защита от QuotaExceededError
    const keys = Object.keys(localStorage).filter((kk) => kk.indexOf('b24_dk_ok_') === 0);
    const now = Date.now();
    for (const kk of keys) {
      const v = parseInt(localStorage.getItem(kk) || '0', 10);
      if (v && now - v > DEDUP_TTL_MS) {
        localStorage.removeItem(kk);
      }
    }
  } catch (e) {}
}

function extractBotId(b) {
  if (!b) return null;
  const id =
    b.ID || b.id || (b.bot && (b.bot.ID || b.bot.id)) || b.botId || (b.bot && b.bot.BOT_ID);
  return id ? parseInt(id) : null;
}

function extractDialogId(d) {
  if (!d) return null;
  const chatData = d.chat || d;
  return chatData.dialogId || chatData.id || d.dialogId || d.CHAT_ID || d.id || null;
}

function normalizeDialogId(d) {
  const s = String(d || '');
  if (/^chat\d+$/i.test(s)) return 'chat' + s.replace(/^chat/i, '');
  if (/^\d+$/.test(s)) return 'chat' + s;
  return s;
}

/* ================= REST-ТРАНСПОРТ ДЛЯ imbot.v2 ================= */
function getRestDomain() {
  try {
    if (typeof BX24 !== 'undefined' && BX24.getDomain) {
      const raw = BX24.getDomain();
      if (typeof normalizeBitrixPortalOrigin === 'function') {
        const origin = normalizeBitrixPortalOrigin(raw);
        if (origin) return origin;
      } else if (raw && raw.indexOf('cdn') === -1 && raw.indexOf('bitrix24') !== -1) {
        return 'https://' + raw;
      }
    }
  } catch (e) {}
  try {
    if (window.__portalDomain) {
      if (typeof normalizeBitrixPortalOrigin === 'function') {
        const origin = normalizeBitrixPortalOrigin(window.__portalDomain);
        if (origin) return origin;
      } else {
        return window.__portalDomain;
      }
    }
  } catch (e) {}
  return '';
}

function getRestAuth() {
  try {
    const a = BX24.getAuth();
    if (a && a.access_token) return a;
  } catch (e) {}
  return null;
}

// ✅ FIX: auth только в body (не в URL), AbortController + timeout, обработка 429
function restImbotCall(method, payload, cb, _retried) {
  const done = function (r) {
    if (cb) cb(r);
  };
  const domain = getRestDomain();
  const auth = getRestAuth();

  if (!domain) {
    done({ ok: false, error: 'NO_DOMAIN', error_description: 'Не определён адрес портала' });
    return;
  }
  if (!auth || !auth.access_token) {
    if (!_retried && typeof BX24 !== 'undefined' && BX24.refreshAuth) {
      _retried = true;
      try {
        BX24.refreshAuth(function () {
          restImbotCall(method, payload, cb, true);
        });
        return;
      } catch (e) {
        done({
          ok: false,
          error: 'NO_AUTH_FOUND',
          error_description: 'Нет доступа к токену портала',
        });
        return;
      }
    }
    done({
      ok: false,
      error: 'NO_AUTH_FOUND',
      error_description: 'Приложение открыто без авторизации портала',
    });
    return;
  }

  // ✅ FIX: auth передаётся ТОЛЬКО в body, не в URL
  const body = Object.assign({}, payload, { auth: auth.access_token });
  const url = domain + '/rest/' + encodeURIComponent(method) + '.json';

  // ✅ AbortController + timeout
  const controller = new AbortController();
  const timer = setTimeout(function () {
    controller.abort();
  }, BOT_REQUEST_TIMEOUT_MS);

  fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
    signal: controller.signal,
  })
    .then(function (r) {
      clearTimeout(timer);
      // ✅ Обработка 429 — один retry
      if (r.status === 429 && !_retried) {
        return new Promise(function (resolve) {
          setTimeout(function () {
            restImbotCall(method, payload, cb, true);
            resolve(null);
          }, BOT_RETRY_ON_429_MS);
        });
      }
      return r
        .json()
        .catch(function () {
          return {};
        })
        .then(function (data) {
          return { status: r.status, data: data };
        });
    })
    .then(function (pack) {
      if (pack === null) return; // 429 retry уже запущен
      const data = pack.data || {};
      if (data && data.error) {
        const code = String(data.error);
        if (code === 'expired_token' && !_retried) {
          _retried = true;
          try {
            BX24.refreshAuth(function () {
              restImbotCall(method, payload, cb, true);
            });
            return;
          } catch (e) {}
        }
        done({
          ok: false,
          error: code,
          error_description: data.error_description || '',
          status: pack.status,
        });
        return;
      }
      done({
        ok: true,
        result: data && data.result !== undefined ? data.result : data,
        status: pack.status,
      });
    })
    .catch(function (err) {
      clearTimeout(timer);
      done({
        ok: false,
        error: err.name === 'AbortError' ? 'TIMEOUT' : 'NETWORK',
        error_description: String((err && err.message) || err),
      });
    });
}

function mkRes(r) {
  return {
    error: function () {
      return r.ok ? false : { error: r.error, error_description: r.error_description };
    },
    data: function () {
      return r.ok ? r.result : r.data || null;
    },
  };
}

function scopeHint(code) {
  if (code === 'insufficient_scope')
    return '❌ У токена приложения нет scope "imbot". Карточка интеграции → права → "Чат-боты 2.0", пересохранить, обновить страницу.';
  if (code === 'NO_AUTH_FOUND')
    return '❌ Портал не принял авторизацию imbot.v2. Проверьте scope "imbot" и перезагрузите приложение.';
  if (code === 'BOT_OWNERSHIP_ERROR')
    return '❌ Бот принадлежит другому приложению. Перерегистрирую бота текущим приложением...';
  return '';
}

/* ================= БОТ ================= */
let botInFlight = false;
let botQueue = [];

function drainBotQueue(id) {
  const q = botQueue.slice();
  botQueue = [];
  q.forEach(function (cb) {
    cb(id);
  });
}

function getOrCreateBotToken() {
  let t = '';
  try {
    t = localStorage.getItem('b24_bot_token') || '';
  } catch (e) {}
  if (!t) {
    if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
      const bytes = new Uint8Array(16);
      crypto.getRandomValues(bytes);
      t =
        'pab_' +
        Array.from(bytes, function (b) {
          return b.toString(16).padStart(2, '0');
        }).join('');
    } else {
      t = 'pab_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 10);
    }
    try {
      localStorage.setItem('b24_bot_token', t);
    } catch (e) {}
  }
  return t;
}

function ensureBotName(botId) {
  if (localStorage.getItem('b24_bot_named_' + botId) === '1') return;
  restImbotCall(
    'imbot.v2.Bot.update',
    {
      botId: botId,
      fields: { properties: { name: BOT_NAME, workPosition: 'Система уведомлений по закупкам' } },
    },
    function (r) {
      if (r.ok) {
        localStorage.setItem('b24_bot_named_' + botId, '1');
        logAction('Имя бота обновлено на «' + BOT_NAME + '»', 'success');
      } else {
        logAction('Bot.update (имя): ' + (r.error || '') + ' — не критично', 'info');
      }
    },
  );
}

function tryRenameChat(botId, dialogId, newTitle) {
  if (!botId || !dialogId) return;
  restImbotCall(
    'imbot.v2.Chat.update',
    {
      botId: botId,
      dialogId: normalizeDialogId(dialogId),
      fields: { title: newTitle },
    },
    function (r) {
      if (r.ok) logAction('Чат ' + dialogId + ' переименован в "' + newTitle + '"', 'success');
    },
  );
}

function registerBotNew(cb) {
  const handler = getBotHandlerUrl();
  logAction('Регистрация бота (v2, JSON-rest)... handler=' + handler, 'info');
  restImbotCall(
    'imbot.v2.Bot.register',
    {
      fields: {
        code: BOT_CODE,
        type: 'bot',
        eventMode: 'fetch',
        handler: handler,
        botToken: getOrCreateBotToken(),
        properties: { name: BOT_NAME, workPosition: 'Система уведомлений по закупкам' },
      },
    },
    function (r) {
      const res = mkRes(r);
      if (res.error()) {
        logAction('Ошибка регистрации (v2): ' + describeError(res), 'error');
        const hint = scopeHint(r.error);
        if (hint) logAction(hint, 'error');
        registerBotV1(cb);
        return;
      }
      const botId = extractBotId(res.data());
      if (!botId) {
        logAction('Не удалось извлечь ID из ответа: ' + JSON.stringify(res.data()), 'error');
        return cb(null);
      }
      localStorage.setItem('b24_bot_id', botId);
      settings.botId = String(botId);
      saveSettingsToBoth();
      logAction('Бот зарегистрирован (v2), ID: ' + botId, 'success');
      ensureBotName(botId);
      cb(botId);
    },
  );
}

function registerBotV1(cb) {
  logAction('Резервная регистрация (v1)...', 'info');
  BX24.callMethod(
    'imbot.register',
    {
      CODE: BOT_CODE,
      TYPE: 'bot',
      NAME: BOT_NAME,
      FIRST_NAME: 'Закупки',
      LAST_NAME: 'Приложение',
      EVENT_HANDLER: getBotHandlerUrl(),
    },
    (resV1) => {
      if (resV1.error()) {
        logAction('Ошибка регистрации (v1): ' + describeError(resV1), 'error');
        cb(null);
        return;
      }
      const botIdV1 = resV1.data().user_id;
      localStorage.setItem('b24_bot_id', botIdV1);
      settings.botId = String(botIdV1);
      saveSettingsToBoth();
      logAction('Бот зарегистрирован (v1), ID: ' + botIdV1, 'success');
      cb(botIdV1);
    },
  );
}

function findBotViaList(done) {
  restImbotCall('imbot.v2.Bot.list', { fields: {} }, function (r) {
    const res = mkRes(r);
    if (res.error()) {
      logAction('imbot.v2.Bot.list: ' + describeError(res), 'info');
      return done(null);
    }
    const d = res.data();
    const arr = (d && (d.result || d)) || [];
    const list = Array.isArray(arr) ? arr : [];
    for (let i = 0; i < list.length; i++) {
      const b = list[i];
      const code = String(
        callIfFn(b.CODE) || callIfFn(b.code) || (b.properties && callIfFn(b.properties.code)) || '',
      );
      if (code === String(BOT_CODE)) {
        const id = extractBotId(b);
        if (id) return done(id);
      }
    }
    done(null);
  });
}

// ✅ FIX: botInFlight сбрасывается в finally — не зависает при исключении
function getBotId(cb) {
  const manual = (settings.botId || '').trim();
  if (manual) {
    const id = parseInt(manual);
    if (id) {
      localStorage.setItem('b24_bot_id', id);
      logAction('Использую ручной ID бота из настроек: ' + id, 'info');
      ensureBotName(id);
      return cb(id);
    }
  }
  const cachedBotId = localStorage.getItem('b24_bot_id');
  if (cachedBotId) {
    const id = parseInt(cachedBotId);
    ensureBotName(id);
    return cb(id);
  }
  if (botInFlight) {
    logAction('Бот уже создаётся — в очередь', 'info');
    botQueue.push(cb);
    return;
  }
  botInFlight = true;
  try {
    logAction('Поиск существующего бота (код: ' + BOT_CODE + ')...', 'info');
    findBotViaList(function (id) {
      try {
        if (id) {
          localStorage.setItem('b24_bot_id', id);
          settings.botId = String(id);
          saveSettingsToBoth();
          logAction('Найден бот через imbot.v2.Bot.list, ID: ' + id, 'success');
          ensureBotName(id);
          cb(id);
          drainBotQueue(id);
          return;
        }
        registerBotNew(function (newId) {
          cb(newId);
          drainBotQueue(newId);
        });
      } finally {
        botInFlight = false;
      }
    });
  } catch (e) {
    botInFlight = false;
    logAction('Ошибка getBotId: ' + e.message, 'error');
    cb(null);
  }
}

function forceCreateBot(cb) {
  cb = cb || function () {};
  logAction('Принудительная регистрация бота...', 'info');
  localStorage.removeItem('b24_bot_id');
  registerBotNew(function (botId) {
    if (botId) {
      lastBotStatus.botId = botId;
      logAction('Бот создан, ID: ' + botId, 'success');
      showToast('Бот создан, ID: ' + botId, 'success');
    } else showToast('Не удалось создать бота — см. логи', 'error');
    cb(botId);
  });
}

/* ================= ГРУППОВОЙ ЧАТ ================= */
let chatInFlight = false;
let chatQueue = [];

function drainChatQueue(id) {
  const q = chatQueue.slice();
  chatQueue = [];
  q.forEach(function (cb) {
    cb(id);
  });
}

function createGroupChat(botId, seedUserIds, cb) {
  const userIds = [
    ...new Set(
      (seedUserIds || [])
        .map(function (x) {
          return parseInt(x);
        })
        .filter(Boolean),
    ),
  ];
  logAction(
    'Создание группового чата «' + GROUP_CHAT_TITLE + '» (userIds=[' + userIds.join(',') + '])...',
    'info',
  );
  restImbotCall(
    'imbot.v2.Chat.add',
    {
      botId: botId,
      fields: { title: GROUP_CHAT_TITLE, userIds: userIds },
    },
    function (r) {
      const res = mkRes(r);
      if (res.error()) {
        logAction('Ошибка imbot.v2.Chat.add: ' + describeError(res), 'error');
        const hint = scopeHint(r.error);
        if (hint) logAction(hint, 'error');
        return cb(null);
      }
      const chatId = extractDialogId(res.data());
      if (!chatId) {
        logAction('Не удалось извлечь ID чата: ' + JSON.stringify(res.data()), 'error');
        return cb(null);
      }
      const cid = normalizeDialogId(chatId);
      localStorage.setItem('b24_group_chat_id', cid);
      settings.chatId = cid;
      saveSettingsToBoth();
      lastBotStatus.chatId = cid;
      logAction('Групповой чат создан, ID: ' + cid, 'success');
      tryRenameChat(botId, cid, GROUP_CHAT_TITLE);
      cb(cid);
    },
  );
}

// ✅ FIX: chatInFlight сбрасывается в finally
function getGroupChatId(botId, seedUserIds, cb) {
  if (settings.chatId) {
    const cid = normalizeDialogId(settings.chatId);
    tryRenameChat(botId, cid, GROUP_CHAT_TITLE);
    logAction('Использую групповой чат: ' + cid, 'info');
    return cb(cid);
  }
  const cached = localStorage.getItem('b24_group_chat_id');
  if (cached) {
    const cid = normalizeDialogId(cached);
    tryRenameChat(botId, cid, GROUP_CHAT_TITLE);
    logAction('Использую групповой чат из localStorage: ' + cid, 'info');
    settings.chatId = cid;
    return cb(cid);
  }
  if (chatInFlight) {
    logAction('Чат уже создаётся — в очередь', 'info');
    chatQueue.push(cb);
    return;
  }
  chatInFlight = true;
  try {
    createGroupChat(botId, seedUserIds, function (chatId) {
      cb(chatId);
      drainChatQueue(chatId);
    });
  } catch (e) {
    logAction('Ошибка getGroupChatId: ' + e.message, 'error');
    cb(null);
  } finally {
    chatInFlight = false;
  }
}

function addUsersToChat(botId, chatId, userIds, cb) {
  cb = cb || function () {};
  const ids = [
    ...new Set(
      (userIds || [])
        .map(function (x) {
          return parseInt(x);
        })
        .filter(Boolean),
    ),
  ];
  if (!chatId || !ids.length) return cb();
  restImbotCall(
    'imbot.v2.Chat.User.add',
    {
      botId: botId,
      dialogId: normalizeDialogId(chatId),
      userIds: ids,
    },
    function (r) {
      const res = mkRes(r);
      if (res.error()) {
        logAction(
          'Chat.User.add (' +
            ids.join(',') +
            ' → ' +
            chatId +
            '): ' +
            describeError(res) +
            ' (продолжаем)',
          'info',
        );
      } else {
        logAction('В чат ' + chatId + ' добавлены: ' + ids.join(','), 'success');
      }
      cb();
    },
  );
}

/* ================= ОТПРАВКА СООБЩЕНИЙ ================= */
function buildKeyboard(botId, links) {
  const btns = [];
  (links || []).forEach(function (l) {
    if (!l || !l.url) return;
    if (btns.length) btns.push({ TYPE: 'NEWLINE' });
    btns.push({ TEXT: l.text, LINK: l.url, BG_COLOR_TOKEN: 'primary' });
  });
  return btns.length ? { BOT_ID: parseInt(botId), BUTTONS: btns } : null;
}

function botSendOnce(botId, dialogId, title, message, links, withKeyboard, cb) {
  const fields = { message: '[B]' + title + '[/B]\n' + message };
  if (withKeyboard) {
    const kb = buildKeyboard(botId, links);
    if (kb) fields.keyboard = kb;
  }
  restImbotCall(
    'imbot.v2.Chat.Message.send',
    {
      botId: botId,
      dialogId: normalizeDialogId(dialogId),
      fields: fields,
    },
    function (r) {
      if (r.ok) {
        logAction(
          'Сообщение отправлено в ' + dialogId + (withKeyboard ? '' : ' (без кнопок)'),
          'success',
        );
        return cb({ ok: true });
      }
      const code = String(r.error || '');
      logAction('Ошибка отправки в ' + dialogId + ': ' + describeError(mkRes(r)), 'error');
      const hint = scopeHint(code);
      if (hint) logAction(hint, 'error');
      if (code === 'PARAM_KEYBOARD_ERROR' && withKeyboard) {
        logAction('Повторяю отправку без клавиатуры...', 'info');
        return botSendOnce(botId, dialogId, title, message, links, false, cb);
      }
      let reason = 'other';
      if (/CHAT_NOT_FOUND|ACCESS_DENIED|PARAM_DIALOG|NOT_FOUND/i.test(code)) reason = 'chat';
      else if (
        /NO_AUTH|insufficient_scope|BOT_OWNERSHIP|NETWORK|NO_DOMAIN|expired_token/i.test(code)
      )
        reason = 'auth';
      cb({ ok: false, reason: reason, code: code });
    },
  );
}

/* ================= ЛИЧНАЯ ВЕТКА ================= */
function ensurePersonalChat(botId, userId, cb) {
  const key = 'b24_bot_chat_' + userId;
  const cached = localStorage.getItem(key);
  if (cached) {
    const cid = normalizeDialogId(cached);
    tryRenameChat(
      botId,
      cid,
      BOT_NAME +
        ': ' +
        (typeof userNames !== 'undefined' && userNames[userId]
          ? userNames[userId]
          : 'ID ' + userId),
    );
    return cb(cid);
  }
  const name =
    typeof userNames !== 'undefined' && userNames[userId] ? userNames[userId] : 'ID ' + userId;
  logAction('Создание личного чата с ' + name + '...', 'info');
  restImbotCall(
    'imbot.v2.Chat.add',
    {
      botId: botId,
      fields: { title: BOT_NAME + ': ' + name, userIds: [parseInt(userId)] },
    },
    function (r) {
      const res = mkRes(r);
      if (res.error()) {
        logAction('Ошибка создания личного чата: ' + describeError(res), 'error');
        return cb(null);
      }
      const dId = extractDialogId(res.data());
      if (!dId) {
        logAction('Не удалось извлечь ID личного чата', 'error');
        return cb(null);
      }
      const cid = normalizeDialogId(dId);
      localStorage.setItem(key, cid);
      logAction('Личный чат создан: ' + cid, 'success');
      cb(cid);
    },
  );
}

function deliverPersonal(botId, userId, title, message, links, cb) {
  function attempt(recreated) {
    ensurePersonalChat(botId, userId, function (cid) {
      if (!cid) return cb(false);
      botSendOnce(botId, cid, title, message, links, true, function (r) {
        if (r.ok) {
          lastBotStatus.chatId = cid;
          return cb(true);
        }
        if (r.reason === 'chat' && !recreated) {
          logAction('⚠ Личный чат ' + cid + ' битый — пересоздаю...', 'error');
          localStorage.removeItem('b24_bot_chat_' + userId);
          return attempt(true);
        }
        cb(false);
      });
    });
  }
  attempt(false);
}

function resetAutoChat() {
  localStorage.removeItem('b24_group_chat_id');
  settings.chatId = '';
  saveSettingsToBoth();
}

/* ================= РЕЗЕРВНАЯ ДОСТАВКА (im.notify) ================= */
function notifyViaImFallback(userId, title, message, links, cb) {
  logAction('Резервная доставка через im.notify пользователю ' + userId + '...', 'info');
  let text = '[B]' + title + '[/B]\n' + message;
  const firstLink = (links || []).find(function (l) {
    return l && l.url;
  });
  if (firstLink) text += '\n[URL=' + firstLink.url + ']' + firstLink.text + '[/URL]';
  BX24.callMethod('im.notify', { USER_ID: parseInt(userId), MESSAGE: text }, function (res) {
    if (res.error()) {
      logAction(
        'im.notify тоже не прошёл: ' + describeError(res) + ' — проверьте scope "im"',
        'error',
      );
      lastBotStatus.result = 'send fail (fallback too)';
      lastBotStatus.ts = Date.now();
      if (cb) cb(false);
      return;
    }
    logAction('Уведомление доставлено через im.notify', 'success');
    lastBotStatus.result = 'ok via im.notify';
    lastBotStatus.ts = Date.now();
    if (cb) cb(true);
  });
}

/* ================= ЛИЧНОЕ УВЕДОМЛЕНИЕ ================= */
function isBotNotificationSuppressed(channel, dedupeBase) {
  // Тестовые отправки из админки всегда проходят
  const dd = String(dedupeBase || '');
  if (dd.indexOf('test_') === 0) return false;
  const s = typeof settings !== 'undefined' && settings ? settings : {};
  if (s.notificationsSilentMode === true) return true;
  if (channel === 'personal' && s.personalNotificationsEnabled === false) return true;
  if (channel === 'group' && s.groupNotificationsEnabled === false) return true;
  return false;
}

function notifyUserViaBot(userId, title, message, links, cb, dedupeBase) {
  if (isBotNotificationSuppressed('personal', dedupeBase)) {
    logAction('Личное уведомление пропущено (настройки уведомлений)', 'info');
    if (cb) cb(true);
    return;
  }
  const fullKey = dedupeBase ? dedupeBase + '_' + hashStr(message) : '';
  if (checkDedup(fullKey)) {
    if (cb) cb(true);
    return;
  }
  getBotId(function (botId) {
    if (!botId) {
      logAction('Не удалось получить ID бота — резервная доставка', 'error');
      lastBotStatus.result = 'no bot';
      lastBotStatus.ts = Date.now();
      notifyViaImFallback(userId, title, message, links, cb);
      return;
    }
    lastBotStatus.botId = botId;
    deliverPersonal(botId, userId, title, message, links, function (ok) {
      if (ok) {
        markDedupSuccess(fullKey);
        lastBotStatus.result = 'ok personal';
        lastBotStatus.ts = Date.now();
        if (cb) cb(true);
      } else {
        logAction('❌ Личная доставка ботом не удалась — im.notify', 'error');
        notifyViaImFallback(userId, title, message, links, function (fallbackOk) {
          if (fallbackOk) markDedupSuccess(fullKey);
          if (cb) cb(fallbackOk);
        });
      }
    });
  });
}

/* ================= ГРУППОВОЙ СТАТУС ================= */
function notifyGroupStatus(title, message, userIds, cb, dedupeBase) {
  if (isBotNotificationSuppressed('group', dedupeBase)) {
    logAction('Групповое уведомление пропущено (настройки уведомлений)', 'info');
    if (cb) cb(true);
    return;
  }
  const fullKey = dedupeBase ? dedupeBase + '_' + hashStr(message) : '';
  if (checkDedup(fullKey)) {
    if (cb) cb(true);
    return;
  }
  getBotId(function (botId) {
    if (!botId) {
      logAction('Групповой статус пропущен: нет бота', 'error');
      if (cb) cb(false);
      return;
    }
    const ids = [
      ...new Set(
        (userIds || [])
          .map(function (x) {
            return parseInt(x);
          })
          .filter(Boolean),
      ),
    ];
    function attempt(recreated) {
      getGroupChatId(botId, recreated ? ids : null, function (cid) {
        if (!cid) {
          if (cb) cb(false);
          return;
        }
        addUsersToChat(botId, cid, ids, function () {
          botSendOnce(botId, cid, title, message, [], true, function (r) {
            if (r.ok) {
              markDedupSuccess(fullKey);
              lastBotStatus.chatId = cid;
              lastBotStatus.result = 'ok group @ ' + cid;
              lastBotStatus.ts = Date.now();
              if (cb) cb(true);
              return;
            }
            if (r.code === 'CHAT_NOT_FOUND' && !recreated) {
              logAction('⚠ Групповой чат ' + cid + ' не найден — пересоздаю...', 'error');
              resetAutoChat();
              return attempt(true);
            }
            lastBotStatus.result = 'group fail (' + r.code + ')';
            lastBotStatus.ts = Date.now();
            if (cb) cb(false);
          });
        });
      });
    }
    attempt(false);
  });
}

function forceCreateGroupChat(cb) {
  cb = cb || function () {};
  const uid = typeof currentUser !== 'undefined' && currentUser ? parseInt(currentUser.ID) : null;
  logAction('Принудительная проверка/создание группового чата...', 'info');
  getBotId(function (botId) {
    if (!botId) {
      showToast('Нет бота — сначала создайте бота', 'error');
      return cb(false);
    }
    const existing = settings.chatId || localStorage.getItem('b24_group_chat_id');
    const proceed = function (cid) {
      addUsersToChat(botId, cid, uid ? [uid] : [], function () {
        botSendOnce(
          botId,
          cid,
          'Проверка группового чата',
          'Это тестовое статусное сообщение. Если вы видите его в чате «' +
            GROUP_CHAT_TITLE +
            '» — групповая доставка работает.',
          [],
          true,
          function (r) {
            if (r.ok) {
              lastBotStatus.chatId = cid;
              lastBotStatus.result = 'ok group @ ' + cid;
              lastBotStatus.ts = Date.now();
              showToast('Групповой чат работает: ' + cid, 'success');
              logAction('Групповой чат подтверждён: ' + cid, 'success');
            } else {
              showToast('Чат ' + cid + ', но отправка не прошла — см. логи', 'error');
            }
            cb(r.ok);
          },
        );
      });
    };
    if (existing) {
      const cid = normalizeDialogId(existing);
      addUsersToChat(botId, cid, uid ? [uid] : [], function () {
        botSendOnce(
          botId,
          cid,
          'Проверка группового чата',
          'Тестовое статусное сообщение.',
          [],
          true,
          function (r) {
            if (r.ok) {
              lastBotStatus.chatId = cid;
              lastBotStatus.result = 'ok group @ ' + cid;
              lastBotStatus.ts = Date.now();
              showToast('Групповой чат работает: ' + cid, 'success');
              return cb(true);
            }
            if (r.code === 'CHAT_NOT_FOUND') {
              logAction('⚠ Сохранённый чат ' + cid + ' не найден — пересоздаю...', 'error');
              resetAutoChat();
              createGroupChat(botId, uid ? [uid] : [], function (newId) {
                if (!newId) {
                  showToast('Не удалось пересоздать групповой чат — см. логи', 'error');
                  return cb(false);
                }
                proceed(newId);
              });
              return;
            }
            showToast('Отправка не прошла (' + r.code + ') — см. логи', 'error');
            cb(false);
          },
        );
      });
    } else {
      createGroupChat(botId, uid ? [uid] : [], function (newId) {
        if (!newId) {
          showToast('Не удалось создать групповой чат — см. логи', 'error');
          return cb(false);
        }
        proceed(newId);
      });
    }
  });
}

function clearBotCache() {
  Object.keys(localStorage)
    .filter(function (k) {
      return k.indexOf('b24_bot_chat_') === 0 || k.indexOf('b24_dk_') === 0;
    })
    .forEach(function (k) {
      localStorage.removeItem(k);
    });
  logAction('Кэш личных чатов и дедупа сброшен (ID бота и группового чата сохранены)', 'info');
}

window.notifyUserViaBot = notifyUserViaBot;
window.notifyGroupStatus = notifyGroupStatus;
window.clearBotCache = clearBotCache;
