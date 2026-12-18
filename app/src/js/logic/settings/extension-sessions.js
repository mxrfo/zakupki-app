(function () {
  'use strict';

  var _sessionsLoading = false;

  function _origin() {
    if (
      typeof window !== 'undefined' &&
      typeof window.CAPTURE_BRIDGE_ORIGIN === 'string' &&
      window.CAPTURE_BRIDGE_ORIGIN
    ) {
      return window.CAPTURE_BRIDGE_ORIGIN;
    }
    return 'https://zakupki-proxy.artemgvardin1.workers.dev';
  }

  function _setMeta(text) {
    var el = document.getElementById('extension-sessions-meta');
    if (el) el.textContent = text || '';
  }

  function _setContainer(nodeOrText, isError) {
    var container = document.getElementById('extension-sessions-container');
    if (!container) return;
    container.innerHTML = '';
    if (typeof nodeOrText === 'string') {
      var p = document.createElement('p');
      p.className = 'field-hint';
      if (isError) p.style.color = '#b91c1c';
      p.textContent = nodeOrText;
      container.appendChild(p);
      return;
    }
    if (nodeOrText) container.appendChild(nodeOrText);
  }

  function _formatTs(ts) {
    if (typeof ts !== 'number' || !Number.isFinite(ts) || ts <= 0) return '—';
    try {
      return new Date(ts).toLocaleString('ru-RU');
    } catch (e) {
      return '—';
    }
  }

  function _textCell(value) {
    var td = document.createElement('td');
    td.textContent = value == null || value === '' ? '—' : String(value);
    return td;
  }

  function _buildTable(sessions) {
    var table = document.createElement('table');
    table.className = 'settings-table';
    var thead = document.createElement('thead');
    var headRow = document.createElement('tr');
    ['Код', 'Пользователь', 'Портал', 'Приложение', 'Расширение', 'Статус'].forEach(
      function (label) {
        var th = document.createElement('th');
        th.textContent = label;
        headRow.appendChild(th);
      },
    );
    thead.appendChild(headRow);
    table.appendChild(thead);

    var tbody = document.createElement('tbody');
    sessions.forEach(function (s) {
      var tr = document.createElement('tr');

      tr.appendChild(_textCell(s && s.codeMasked));

      var user = '';
      if (s && s.userName) user = String(s.userName);
      if (s && s.userId) user = user ? user + ' (' + String(s.userId) + ')' : String(s.userId);
      tr.appendChild(_textCell(user));

      tr.appendChild(_textCell(s && s.portal));
      tr.appendChild(_textCell(_formatTs(s && s.appLastSeen)));

      var ext = _formatTs(s && s.extensionLastSeen);
      var extDetails = [];
      if (s && s.installIdShort) extDetails.push(String(s.installIdShort));
      if (s && s.extensionVersion) extDetails.push('v' + String(s.extensionVersion));
      if (extDetails.length) ext = ext + ' (' + extDetails.join(', ') + ')';
      tr.appendChild(_textCell(ext));

      var statusTd = document.createElement('td');
      var badge = document.createElement('span');
      var active = !!(s && s.active);
      badge.className = 'fs-badge ' + (active ? 'ok' : 'missing');
      badge.textContent = active ? 'активна' : 'нет связи';
      statusTd.appendChild(badge);
      tr.appendChild(statusTd);

      tbody.appendChild(tr);
    });
    table.appendChild(tbody);
    return table;
  }

  async function renderExtensionSessions() {
    var container = document.getElementById('extension-sessions-container');
    if (!container) return;
    if (_sessionsLoading) return;
    _sessionsLoading = true;
    _setMeta('Загрузка...');
    _setContainer('Загрузка...');

    var controller = null;
    var timer = null;
    try {
      var res;
      if (typeof window !== 'undefined' && typeof window.zakupkiWorkerFetch === 'function') {
        res = await window.zakupkiWorkerFetch(
          '/relay/sessions',
          {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({}),
          },
          10000,
        );
      } else {
        if (typeof AbortController !== 'undefined') controller = new AbortController();
        if (controller)
          timer = setTimeout(function () {
            try {
              controller.abort();
            } catch (e) {}
          }, 10000);

        var authHeaders =
          typeof window !== 'undefined' && typeof window.getWorkerAuthHeaders === 'function'
            ? window.getWorkerAuthHeaders()
            : {};
        res = await fetch(_origin() + '/relay/sessions', {
          method: 'POST',
          headers: Object.assign({ 'Content-Type': 'application/json' }, authHeaders || {}),
          body: JSON.stringify({}),
          signal: controller ? controller.signal : undefined,
        });
      }
      var data = null;
      try {
        data = await res.json();
      } catch (e) {
        data = null;
      }

      if (!res.ok || !data || data.ok !== true || !Array.isArray(data.sessions)) {
        throw new Error('bad response');
      }

      if (data.sessions.length === 0) {
        _setContainer('Пока нет данных о сессиях');
        _setMeta('0 сессий');
        return;
      }

      _setContainer(_buildTable(data.sessions));
      _setMeta(data.sessions.length + ' сесс.');
    } catch (e) {
      _setContainer('Не удалось загрузить сессии', true);
      _setMeta('Ошибка');
      console.debug('[extension-sessions] load failed');
    } finally {
      if (timer) clearTimeout(timer);
      _sessionsLoading = false;
    }
  }

  function refreshExtensionSessions() {
    _sessionsLoading = false;
    return renderExtensionSessions();
  }

  window.renderExtensionSessions = renderExtensionSessions;
  window.refreshExtensionSessions = refreshExtensionSessions;
})();
