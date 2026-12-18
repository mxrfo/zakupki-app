// js/api/core.js — Глобальные переменные и утилиты BX24 API

let b24Ready = false;
var deleteInProgress = {};
var urlParamsProcessed = false;
var lastHandledItemId = '';

const BX24_REQUEST_TIMEOUT_MS = 30000;

function bx24CallWithTimeout(method, params, callback, timeoutMs) {
  let settled = false;
  const timer = setTimeout(function () {
    if (settled) return;
    settled = true;
    if (typeof callback === 'function') callback(null, 'timeout');
  }, timeoutMs || BX24_REQUEST_TIMEOUT_MS);

  BX24.callMethod(method, params, function (res) {
    if (settled) return;
    settled = true;
    clearTimeout(timer);
    if (typeof callback === 'function') callback(res, null);
  });
}

function bx24BatchWithTimeout(params, callback, timeoutMs) {
  let settled = false;
  const timer = setTimeout(function () {
    if (settled) return;
    settled = true;
    if (typeof callback === 'function') callback(null, 'timeout');
  }, timeoutMs || BX24_REQUEST_TIMEOUT_MS);

  BX24.callBatch(params, function (res) {
    if (settled) return;
    settled = true;
    clearTimeout(timer);
    if (typeof callback === 'function') callback(res, null);
  });
}

function isValidBitrixPortalHost(hostname) {
  const host = String(hostname || '')
    .trim()
    .toLowerCase();
  if (!host || host.indexOf('cdn') !== -1) return false;
  if (/^[a-z0-9-]+(?:\.[a-z0-9-]+)*\.bitrix24\.[a-z.]{2,}$/i.test(host)) return true;
  try {
    if (
      typeof window !== 'undefined' &&
      window.location &&
      window.location.hostname &&
      host === String(window.location.hostname).toLowerCase()
    ) {
      return true;
    }
  } catch (e) {}
  return false;
}

function normalizeBitrixPortalOrigin(raw) {
  const s = String(raw || '').trim();
  if (!s) return '';
  try {
    const withScheme = /^https?:\/\//i.test(s) ? s : 'https://' + s;
    const u = new URL(withScheme);
    if (u.protocol !== 'https:' || u.username || u.password) return '';
    if (!isValidBitrixPortalHost(u.hostname)) return '';
    return u.origin;
  } catch (e) {
    return '';
  }
}

function getPortalDomain() {
  if (window.__portalDomain) return window.__portalDomain;
  try {
    if (typeof BX24 !== 'undefined' && typeof BX24.getDomain === 'function') {
      const origin = normalizeBitrixPortalOrigin(BX24.getDomain());
      if (origin) {
        window.__portalDomain = origin;
        return origin;
      }
    }
  } catch (e) {}
  try {
    const m = window.location.search.match(/[?&]DOMAIN=([^&]+)/);
    if (m) {
      const origin = normalizeBitrixPortalOrigin(decodeURIComponent(m[1]));
      if (origin) {
        window.__portalDomain = origin;
        return origin;
      }
    }
  } catch (e) {}
  try {
    if (document.referrer) {
      const origin = normalizeBitrixPortalOrigin(document.referrer);
      if (origin) {
        window.__portalDomain = origin;
        return origin;
      }
    }
  } catch (e) {}
  const locOrigin = normalizeBitrixPortalOrigin(window.location.origin);
  if (locOrigin) {
    window.__portalDomain = locOrigin;
    return locOrigin;
  }
  return '';
}

function buildAppLink(action, itemId, tab) {
  const domain = getPortalDomain();
  if (!domain || !itemId) return '';
  const clientId = (settings.clientId || '').trim();
  const tabSuffix = tab ? '&params[tab]=' + encodeURIComponent(tab) : '';
  if (clientId)
    return (
      domain +
      '/marketplace/view/' +
      encodeURIComponent(clientId) +
      '/?params[action]=' +
      encodeURIComponent(action) +
      '&params[id]=' +
      encodeURIComponent(itemId) +
      tabSuffix
    );
  return domain + '/crm/smartprocess/' + ENTITY_TYPE_ID + '/item/' + itemId + '/';
}

function formatCreatedDate(v) {
  if (!v) return '—';
  try {
    const d = new Date(v);
    if (!isNaN(d.getTime())) return d.toLocaleDateString('ru-RU');
  } catch (e) {}
  return '—';
}

function formatDeadline(v) {
  if (!v) return 'не указан';
  const s = String(v);
  const m = s.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (m) return m[3] + '.' + m[2] + '.' + m[1];
  try {
    const d = new Date(s);
    if (!isNaN(d.getTime())) return d.toLocaleDateString('ru-RU');
  } catch (e) {}
  return s;
}

function greetUser(userId) {
  const n = typeof userNames !== 'undefined' && userNames[userId] ? userNames[userId] : 'коллега';
  return '[USER=' + parseInt(userId) + ']' + n + '[/USER]';
}

function getDeptShort(item) {
  const deptId = String(
    Array.isArray(item[actualFields.dept])
      ? item[actualFields.dept][0]
      : item[actualFields.dept] || '',
  );
  const sn = settings.deptShortNames[deptId];
  if (sn) return sn;
  const d = departments.find((x) => String(x.ID) === deptId);
  return d ? d.NAME : '—';
}

function resolveCombinedDir(item) {
  let text = item[actualFields.combinedDir] || '';
  if (!text || text === '—') {
    const secName = getDisplayValue(item, actualFields.section, 'enum');
    const dirName = getDisplayValue(item, actualFields.direction, 'enum');
    const sec = secName && secName !== '—' ? secName : '';
    const dir = dirName && dirName !== '—' ? dirName : '';
    if (sec && dir) text = `${sec} / ${dir}`;
    else if (sec) text = sec;
    else text = '';
  }
  return text;
}

function getShortDesc(item) {
  try {
    return (
      (typeof cleanText === 'function'
        ? cleanText(item[actualFields.shortDesc])
        : item[actualFields.shortDesc] || '') ||
      item.title ||
      '—'
    );
  } catch (e) {
    return item.title || '—';
  }
}

function getCreatorInfo(item) {
  const creatorRaw = item[actualFields.creator];
  const creatorId = Array.isArray(creatorRaw) ? creatorRaw[0] : creatorRaw;
  const realId = creatorId || item.createdBy;
  return {
    id: realId,
    name: (realId && (userNames[realId] || realId)) || '—',
    dept: (realId && userDepts[realId]) || '—',
  };
}

function getMgrInfo(item) {
  const mgrId = Array.isArray(item[actualFields.manager])
    ? item[actualFields.manager][0]
    : item[actualFields.manager] || '';
  const name = mgrId ? userNames[mgrId] || mgrId : '—';
  const dept = mgrId ? userDepts[mgrId] || '—' : '—';
  return { id: mgrId, name, dept };
}

function buildTitle(kind, item) {
  return (
    kind +
    ' (Закупка отделом ' +
    getDeptShort(item) +
    ' №' +
    item.id +
    ' от ' +
    formatCreatedDate(item.createdTime) +
    ')'
  );
}

function resolveDeptHeadId(item, respectTestMode) {
  if (!item) return null;
  if (respectTestMode && isTestMode && currentUser) return parseInt(currentUser.ID);
  const headArr = Array.isArray(item[actualFields.deptHead])
    ? item[actualFields.deptHead]
    : item[actualFields.deptHead]
      ? [item[actualFields.deptHead]]
      : [];
  if (headArr.length > 0) {
    const id = parseInt(headArr[0]);
    if (id) return id;
  }
  const deptId = String(
    Array.isArray(item[actualFields.dept])
      ? item[actualFields.dept][0]
      : item[actualFields.dept] || '',
  );
  if (deptId && settings.deptHeads && settings.deptHeads[deptId]) {
    const id = parseInt(settings.deptHeads[deptId]);
    if (id) return id;
  }
  if (deptId) {
    const d = departments.find((x) => String(x.ID) === deptId);
    if (d && d.UF_HEAD) {
      const id = parseInt(d.UF_HEAD);
      if (id) return id;
    }
  }
  return null;
}

function sendBotNotification(userId, title, message, links, cb, dedupeBase) {
  notifyUserViaBot(userId, title, message, links, cb, dedupeBase);
}

function getWorkerAuthHeaders() {
  const headers = {};
  try {
    let host = '';
    if (typeof BX24 !== 'undefined' && typeof BX24.getDomain === 'function') {
      const origin = normalizeBitrixPortalOrigin(BX24.getDomain());
      if (origin) host = new URL(origin).hostname.toLowerCase();
    }
    if (!host) {
      const portalOrigin = getPortalDomain();
      if (portalOrigin) host = new URL(portalOrigin).hostname.toLowerCase();
    }
    let token = '';
    if (typeof BX24 !== 'undefined' && typeof BX24.getAuth === 'function') {
      const auth = BX24.getAuth();
      if (auth && auth.access_token) token = String(auth.access_token).trim();
    }
    if (host && token) {
      headers['X-Bitrix-Domain'] = host;
      headers['X-Bitrix-Auth'] = token;
    }
  } catch (e) {}
  return headers;
}

window.getPortalDomain = getPortalDomain;
window.getWorkerAuthHeaders = getWorkerAuthHeaders;
window.buildAppLink = buildAppLink;
window.formatCreatedDate = formatCreatedDate;
window.formatDeadline = formatDeadline;
window.greetUser = greetUser;
window.getDeptShort = getDeptShort;
window.resolveCombinedDir = resolveCombinedDir;
window.getShortDesc = getShortDesc;
window.getCreatorInfo = getCreatorInfo;
window.getMgrInfo = getMgrInfo;
window.buildTitle = buildTitle;
window.resolveDeptHeadId = resolveDeptHeadId;
window.sendBotNotification = sendBotNotification;
