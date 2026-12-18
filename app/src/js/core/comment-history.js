// js/core/comment-history.js — Поэтапные комментарии, история правок и декодирование сущностей

(function (global) {
  'use strict';

  const MAX_HISTORY_BYTES = 56000;
  const LONG_COMMENT_CHAR_LIMIT = 140;
  const LONG_COMMENT_LINE_LIMIT = 2;

  const NAMED_ENTITIES = {
    amp: '&',
    lt: '<',
    gt: '>',
    quot: '"',
    apos: "'",
    nbsp: ' ',
    laquo: '«',
    raquo: '»',
    ndash: '–',
    mdash: '—',
  };

  function decodeHtmlEntities(text) {
    if (text === null || text === undefined) return '';
    return String(text).replace(/&(#x[0-9a-fA-F]+|#\d+|[a-zA-Z]+);/g, function (match, body) {
      if (body.charAt(0) === '#') {
        const isHex = body.charAt(1) === 'x' || body.charAt(1) === 'X';
        const numStr = isHex ? body.slice(2) : body.slice(1);
        const code = parseInt(numStr, isHex ? 16 : 10);
        if (!Number.isFinite(code) || code <= 0 || code > 0x10ffff) return match;
        // Запрещаем управляющие символы, кроме tab/newline/CR
        if (code < 0x20 && code !== 0x09 && code !== 0x0a && code !== 0x0d) return match;
        // Запрещаем суррогаты
        if (code >= 0xd800 && code <= 0xdfff) return match;
        try {
          return String.fromCodePoint(code);
        } catch {
          return match;
        }
      }
      const key = body.toLowerCase();
      return Object.prototype.hasOwnProperty.call(NAMED_ENTITIES, key)
        ? NAMED_ENTITIES[key]
        : match;
    });
  }

  function cleanCommentText(text) {
    if (text === null || text === undefined) return '';
    const stripped = String(text).replace(/<[^>]*>/g, '');
    const decoded = decodeHtmlEntities(stripped);
    return decoded
      .replace(/\r\n?/g, '\n')
      .split('\n')
      .map(function (line) {
        return line.replace(/[ \t]+/g, ' ').trim();
      })
      .join('\n')
      .replace(/\n{3,}/g, '\n\n')
      .trim();
  }

  function utf8ByteLength(str) {
    const s = String(str || '');
    if (typeof TextEncoder !== 'undefined') {
      return new TextEncoder().encode(s).length;
    }
    if (typeof globalThis !== 'undefined' && typeof globalThis.Buffer !== 'undefined') {
      return globalThis.Buffer.byteLength(s, 'utf8');
    }
    let bytes = 0;
    for (let i = 0; i < s.length; i += 1) {
      const code = s.charCodeAt(i);
      if (code < 0x80) bytes += 1;
      else if (code < 0x800) bytes += 2;
      else if (code >= 0xd800 && code <= 0xdbff) {
        bytes += 4;
        i += 1;
      } else bytes += 3;
    }
    return bytes;
  }

  function isLongComment(text, opts) {
    const normalized = cleanCommentText(text);
    if (!normalized) return false;
    const maxChars =
      opts && Number.isFinite(Number(opts.maxChars)) && Number(opts.maxChars) > 0
        ? Number(opts.maxChars)
        : LONG_COMMENT_CHAR_LIMIT;
    const maxLines =
      opts && Number.isFinite(Number(opts.maxLines)) && Number(opts.maxLines) > 0
        ? Number(opts.maxLines)
        : LONG_COMMENT_LINE_LIMIT;
    if (normalized.length > maxChars) return true;
    const lines = normalized.split('\n');
    return lines.length > maxLines;
  }

  function normalizeUserId(user) {
    if (!user) return '';
    const raw = typeof user === 'object' ? user.ID || user.id || '' : user;
    const s = String(raw || '').trim();
    return s;
  }

  function canEditCommentEntry(entry, currentUser, opts) {
    if (!entry || entry.isLegacy) return false;
    const options = opts || {};
    const allowAdmin = Boolean(
      options.allowAdminEdit ||
      (currentUser && typeof currentUser === 'object' && currentUser.allowAdminEdit),
    );
    const isAdmin = Boolean(
      options.isAdmin || (currentUser && typeof currentUser === 'object' && currentUser.isAdmin),
    );
    if (allowAdmin && isAdmin) return true;
    const authorId = String(entry.authorId || '').trim();
    const userId = normalizeUserId(currentUser);
    return Boolean(authorId && userId && authorId === userId);
  }

  function emptyState() {
    return { version: 1, syncedComment: '', entries: [] };
  }

  function normalizeRevision(rev) {
    if (!rev || typeof rev !== 'object') return null;
    const text = cleanCommentText(rev.text);
    if (!text) return null;
    return {
      text,
      editedAt: String(rev.editedAt || ''),
      editedBy: String(rev.editedBy || ''),
      editedByName: String(rev.editedByName || ''),
    };
  }

  function normalizeEntry(entry, idx) {
    if (!entry || typeof entry !== 'object') return null;
    const text = cleanCommentText(entry.text);
    if (!text) return null;
    const revisions = Array.isArray(entry.revisions)
      ? entry.revisions.map(normalizeRevision).filter(Boolean)
      : [];
    const createdAt = String(entry.createdAt || '');
    return {
      id: String(entry.id || `c_norm_${idx}`),
      stageId: String(entry.stageId || ''),
      stageCode: String(entry.stageCode || ''),
      stageName: String(entry.stageName || ''),
      action: String(entry.action || 'manual'),
      authorId: String(entry.authorId || ''),
      authorName: String(entry.authorName || ''),
      text,
      createdAt,
      updatedAt: String(entry.updatedAt || createdAt),
      revisions,
    };
  }

  function unwrapCrmValue(raw) {
    if (Array.isArray(raw)) {
      const first = raw.find((v) => v !== null && v !== undefined && String(v).trim() !== '');
      return first !== undefined ? first : '';
    }
    return raw;
  }

  function readCommentHistory(raw) {
    const unwrapped = unwrapCrmValue(raw);
    if (unwrapped === null || unwrapped === undefined || String(unwrapped).trim() === '') {
      return { ok: true, value: emptyState(), error: null };
    }
    let parsed = unwrapped;
    if (typeof unwrapped === 'string') {
      try {
        parsed = JSON.parse(unwrapped);
      } catch (err) {
        return { ok: false, value: emptyState(), error: err.message || 'Invalid JSON' };
      }
    }
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return { ok: false, value: emptyState(), error: 'Invalid structure' };
    }
    const entries = Array.isArray(parsed.entries)
      ? parsed.entries.map(normalizeEntry).filter(Boolean)
      : [];
    const syncedComment = cleanCommentText(parsed.syncedComment || '');
    return {
      ok: true,
      value: {
        version: 1,
        syncedComment,
        entries,
      },
      error: null,
    };
  }

  function cloneState(state) {
    return {
      version: 1,
      syncedComment: cleanCommentText(state && state.syncedComment ? state.syncedComment : ''),
      entries: Array.isArray(state && state.entries)
        ? state.entries.map(function (entry) {
            return {
              id: String(entry.id || ''),
              stageId: String(entry.stageId || ''),
              stageCode: String(entry.stageCode || ''),
              stageName: String(entry.stageName || ''),
              action: String(entry.action || 'manual'),
              authorId: String(entry.authorId || ''),
              authorName: String(entry.authorName || ''),
              text: cleanCommentText(entry.text),
              createdAt: String(entry.createdAt || ''),
              updatedAt: String(entry.updatedAt || entry.createdAt || ''),
              revisions: Array.isArray(entry.revisions)
                ? entry.revisions.map(function (r) {
                    return {
                      text: cleanCommentText(r.text),
                      editedAt: String(r.editedAt || ''),
                      editedBy: String(r.editedBy || ''),
                      editedByName: String(r.editedByName || ''),
                    };
                  })
                : [],
            };
          })
        : [],
    };
  }

  function serializeCommentHistory(state, maxBytes) {
    const limit = Number(maxBytes) > 0 ? Number(maxBytes) : MAX_HISTORY_BYTES;
    const copy = cloneState(state);
    let json = JSON.stringify(copy);
    if (utf8ByteLength(json) <= limit) return json;

    // 1. Сначала подрезаем самые старые revisions от старых записей к новым
    for (let i = 0; i < copy.entries.length && utf8ByteLength(json) > limit; i += 1) {
      while (copy.entries[i].revisions.length > 0 && utf8ByteLength(json) > limit) {
        copy.entries[i].revisions.shift();
        json = JSON.stringify(copy);
      }
    }

    // 2. Если всё ещё превышает лимит — удаляем самые старые entries, оставляя последнюю запись
    while (copy.entries.length > 1 && utf8ByteLength(json) > limit) {
      copy.entries.shift();
      json = JSON.stringify(copy);
    }

    return json;
  }

  function makeEntryId(nowIso) {
    const ts = nowIso ? Date.parse(nowIso) : Date.now();
    const safeTs = Number.isFinite(ts) ? ts : Date.now();
    const rand = Math.random().toString(36).slice(2, 6);
    return `c_${safeTs}_${rand}`;
  }

  function buildLegacyEntry(item, text, opts) {
    const options = opts || {};
    const stageId = String((item && item.stageId) || '');
    const stageMeta =
      typeof options.getStageMeta === 'function' ? options.getStageMeta(stageId, item) || {} : {};
    const authorId = item && item.updatedBy ? String(item.updatedBy) : '';
    const userNames = options.userNames || {};
    const authorName =
      (authorId && userNames[authorId]) || (authorId ? `Пользователь #${authorId}` : 'Система');
    const ts = String((item && item.updatedTime) || '');
    return {
      id: 'legacy_current',
      isLegacy: true,
      stageId,
      stageCode: String(stageMeta.code || ''),
      stageName: String(stageMeta.name || ''),
      action: 'legacy',
      authorId,
      authorName,
      text,
      createdAt: ts,
      updatedAt: ts,
      revisions: [],
    };
  }

  function resolvePurchaseComments(item, opts) {
    const options = opts || {};
    const commentField = options.commentField || '';
    const historyField = options.historyField || '';
    const rawHistory = historyField && item ? unwrapCrmValue(item[historyField]) : '';
    const rawPlain = commentField && item ? unwrapCrmValue(item[commentField]) : '';
    const plainText = cleanCommentText(rawPlain);
    const parsed = readCommentHistory(rawHistory);
    const entries = parsed.value.entries.slice();
    const stageId = String((item && item.stageId) || '');

    // Случай 1: истории нет, но есть старый текст в ufCrm17_COMM
    if (!entries.length) {
      if (!plainText) {
        return {
          current: null,
          history: [],
          allEntries: [],
          hasExternalLegacy: false,
          historyCount: 0,
          hasAny: false,
        };
      }
      const legacy = buildLegacyEntry(item, plainText, options);
      return {
        current: legacy,
        history: [],
        allEntries: [legacy],
        hasExternalLegacy: false,
        historyCount: 0,
        hasAny: true,
      };
    }

    // Проверка на внешнюю правку ufCrm17_COMM (в карточке Б24 или импортом)
    const synced = parsed.value.syncedComment;
    const hasExternalLegacy = Boolean(plainText && synced !== plainText);

    if (hasExternalLegacy) {
      const externalEntry = buildLegacyEntry(item, plainText, options);
      const historyNewestFirst = entries.slice().reverse();
      return {
        current: externalEntry,
        history: historyNewestFirst,
        allEntries: [externalEntry].concat(historyNewestFirst),
        hasExternalLegacy: true,
        historyCount: historyNewestFirst.length,
        hasAny: true,
      };
    }

    // Обычный режим: ищем самую свежую запись для текущей стадии
    let currentIdx = -1;
    for (let i = entries.length - 1; i >= 0; i -= 1) {
      if (String(entries[i].stageId) === stageId) {
        currentIdx = i;
        break;
      }
    }

    const current = currentIdx >= 0 ? entries[currentIdx] : null;
    const history = entries
      .filter(function (_e, idx) {
        return idx !== currentIdx;
      })
      .reverse();
    const allEntries = entries.slice().reverse();
    const currentRevisions =
      current && Array.isArray(current.revisions) ? current.revisions.length : 0;
    const historyCount = history.length + currentRevisions;

    return {
      current,
      history,
      allEntries,
      hasExternalLegacy: false,
      historyCount,
      hasAny: Boolean(current || history.length),
    };
  }

  function appendStageComment(rawHistory, legacyPlainText, payload) {
    const info = payload || {};
    const text = cleanCommentText(info.text);
    if (!text) {
      return { ok: false, error: 'Комментарий не может быть пустым' };
    }

    const parsed = readCommentHistory(rawHistory);
    const state = cloneState(parsed.value);
    const plain = cleanCommentText(unwrapCrmValue(legacyPlainText) || '');
    const nowIso = String(info.now || new Date().toISOString());

    // Сохраняем старый или изменённый извне текст из ufCrm17_COMM как legacy-запись, чтобы не потерять его
    const shouldSeedLegacy = plain && (state.entries.length === 0 || state.syncedComment !== plain);
    if (shouldSeedLegacy) {
      const lm = info.legacyMeta || {};
      state.entries.push({
        id: makeEntryId(lm.createdAt || nowIso) + '_leg',
        stageId: String(lm.stageId || info.stageId || ''),
        stageCode: String(lm.stageCode || info.stageCode || ''),
        stageName: String(lm.stageName || info.stageName || ''),
        action: 'legacy',
        authorId: String(lm.authorId || ''),
        authorName: String(lm.authorName || 'Система'),
        text: plain,
        createdAt: String(lm.createdAt || ''),
        updatedAt: String(lm.createdAt || ''),
        revisions: [],
      });
    }

    const entry = {
      id: makeEntryId(nowIso),
      stageId: String(info.stageId || ''),
      stageCode: String(info.stageCode || ''),
      stageName: String(info.stageName || ''),
      action: String(info.action || 'manual'),
      authorId: String(info.authorId || ''),
      authorName: String(info.authorName || ''),
      text,
      createdAt: nowIso,
      updatedAt: nowIso,
      revisions: [],
    };
    state.entries.push(entry);
    state.syncedComment = text;

    const serialized = serializeCommentHistory(state);
    return {
      ok: true,
      history: readCommentHistory(serialized).value,
      entry,
      serialized,
      syncedComment: text,
    };
  }

  function editCommentEntry(
    rawHistory,
    entryId,
    newText,
    editor,
    currentStageId,
    nowOverride,
    currentPlainText,
  ) {
    const cleaned = cleanCommentText(newText);
    if (!cleaned) {
      return {
        ok: false,
        changed: false,
        shouldSyncPlainComment: false,
        error: 'Комментарий не может быть пустым',
      };
    }

    const parsed = readCommentHistory(rawHistory);
    const state = cloneState(parsed.value);
    const targetIdx = state.entries.findIndex(function (e) {
      return String(e.id) === String(entryId);
    });
    if (targetIdx < 0) {
      return {
        ok: false,
        changed: false,
        shouldSyncPlainComment: false,
        error: 'Комментарий не найден',
      };
    }

    const target = state.entries[targetIdx];
    if (!canEditCommentEntry(target, editor)) {
      return {
        ok: false,
        changed: false,
        shouldSyncPlainComment: false,
        error: 'Редактировать комментарий может только его автор',
      };
    }

    if (target.text === cleaned) {
      return {
        ok: true,
        changed: false,
        history: state,
        entry: target,
        serialized: serializeCommentHistory(state),
        shouldSyncPlainComment: false,
        syncedComment: state.syncedComment,
      };
    }

    const nowIso = String(nowOverride || new Date().toISOString());
    const editorId = normalizeUserId(editor);
    const editorName =
      editor && typeof editor === 'object'
        ? String(
            editor.name ||
              [editor.NAME, editor.LAST_NAME].filter(Boolean).join(' ').trim() ||
              target.authorName ||
              '',
          )
        : target.authorName || '';

    target.revisions.push({
      text: target.text,
      editedAt: nowIso,
      editedBy: editorId,
      editedByName: editorName,
    });
    target.text = cleaned;
    target.updatedAt = nowIso;

    // Проверяем, является ли эта запись активным комментарием текущей стадии
    // и не была ли ufCrm17_COMM изменена извне (чтобы правка истории не затёрла внешнюю правку)
    const curStage = String(currentStageId || '');
    let activeIdx = -1;
    for (let i = state.entries.length - 1; i >= 0; i -= 1) {
      if (String(state.entries[i].stageId) === curStage) {
        activeIdx = i;
        break;
      }
    }
    const externalPlain = cleanCommentText(unwrapCrmValue(currentPlainText) || '');
    const hasExternalEdit = Boolean(externalPlain && state.syncedComment !== externalPlain);
    const shouldSyncPlainComment = activeIdx === targetIdx && !hasExternalEdit;
    if (shouldSyncPlainComment) {
      state.syncedComment = cleaned;
    }

    const serialized = serializeCommentHistory(state);
    return {
      ok: true,
      changed: true,
      history: readCommentHistory(serialized).value,
      entry: target,
      serialized,
      shouldSyncPlainComment,
      syncedComment: state.syncedComment,
    };
  }

  const api = {
    MAX_HISTORY_BYTES,
    LONG_COMMENT_CHAR_LIMIT,
    LONG_COMMENT_LINE_LIMIT,
    decodeHtmlEntities,
    cleanCommentText,
    utf8ByteLength,
    isLongComment,
    canEditCommentEntry,
    readCommentHistory,
    serializeCommentHistory,
    resolvePurchaseComments,
    appendStageComment,
    editCommentEntry,
  };

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  }
  if (global) {
    global.CommentHistory = api;
  }
})(typeof window !== 'undefined' ? window : globalThis);
