/* global THREE */
/* ============================================================
   scene3d.js — 3D-карусель логистических европоддонов с карго-боксом
   и OLED-экраном (электронная транспортная накладная).
   Реализация в стеке проекта: vanilla JS + Three.js + CSS
   (без React/Tailwind, чтобы сохранить сборку в один index.html).

   - ровно 5 видимых поддонов (VISIBLE_RANGE = 2);
   - деревянный европоддон, грузовой ящик, металлические уголки,
     стяжные ленты и пломба контроля вскрытия;
   - фронтальный OLED 1024×640;
   - ховер-интенты кнопок дока меняют баннер на экране;
   - качество адаптируется под слабое железо.
   ============================================================ */

(function () {
  'use strict';

  var SOFTWARE_RE = /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i;
  var VISIBLE_RANGE = 2;

  var CONTAINER = { W: 2.7, H: 1.45, D: 1.3, Y: -0.9286 };
  var BRAND_BLUE = '#003594';

  var SCREEN_W = 1024;
  var SCREEN_H = 640;

  var INTENT_COLORS = {
    approve: '#16a34a',
    rework: '#ff6d00',
    reject: '#dc2626',
    invoice: '',
    spin: '',
    details: '',
    edit: '',
  };

  var INTENT_TEXT = {
    approve: '▶ СОГЛАСОВАТЬ → СЛЕДУЮЩАЯ СТАДИЯ',
    rework: '↺ ОТПРАВИТЬ НА КОРРЕКТИРОВКУ (ST-04)',
    reject: '✕ ОТКЛОНИТЬ ЗАЯВКУ (ST-09)',
    spin: '↻ СМКА® · 360° ИНСПЕКЦИЯ НАБИВКИ',
    details: '▥ ДЕТАЛИ ЗАЯВКИ',
    edit: '✎ РЕДАКТИРОВАТЬ ДАННЫЕ',
  };

  var QUALITY = {
    software: {
      pixelRatio: 1,
      shadows: false,
      antialias: false,
      screenW: 512,
      aniso: 1,
      screws: false,
    },
    low: {
      pixelRatio: 1.5,
      shadows: false,
      antialias: false,
      screenW: 768,
      aniso: 2,
      screws: true,
    },
    high: {
      pixelRatio: 2,
      shadows: true,
      antialias: true,
      screenW: 1024,
      aniso: 8,
      screws: true,
    },
  };

  var state = {
    ready: false,
    available: false,
    software: false,
    quality: 'high',
    config: QUALITY.high,
    disposed: false,
    renderer: null,
    scene: null,
    camera: null,
    envTex: null,
    clock: null,
    frameId: 0,
    timeoutId: 0,
    scheduled: false,
    paused: false,
    width: 0,
    height: 0,
    dataVersion: 0,
    syncedVersion: -1,
    entries: [],
    itemMap: null,
    cassetteList: [],
    raycaster: null,
    pointer: { x: 0, y: 0 },
    pointerSmooth: { x: 0, y: 0 },
    isDragging: false,
    dragStartX: 0,
    dragStartY: 0,
    dragMoved: false,
    dragRotY: 0,
    dragRotX: 0,
    userDragYaw: 0,
    userDragPitch: 0,
    spinVelocity: 0,
    spinYaw: 0,
    activePointerId: null,
    raycastList: [],
    reducedMotion: false,
    idle: false,
    lastScreenRefresh: 0,
    keyLight: null,
    mutationObserver: null,
    fenceSync: null,
    screenRefreshTimer: null,
    lastHoverCheck: 0,
    intentKey: '',
    hintTimer: 0,
    lastStageCode: null,
    lastActiveId: '',
    cassetteMap: null,
    activeShadow: null,
    ground: null,
    shared: null,
    resizeObserver: null,
    intersectionObserver: null,
    viewportEl: null,
    listeners: [],
    domEl: null,
  };

  var _vec2 = new THREE.Vector2();
  var _tmpColor = new THREE.Color();

  function detectQuality(software) {
    if (software) return 'software';
    var cores = navigator.hardwareConcurrency || 8;
    var memory = navigator.deviceMemory || 8;
    var mobile = window.matchMedia && window.matchMedia('(max-width: 767px)').matches;
    if (cores <= 4 || memory <= 4 || mobile) return 'low';
    return 'high';
  }

  function prefersReducedMotion() {
    return !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  }

  function dampFactor(delta, rate, reduced) {
    return reduced ? 1 : 1 - Math.exp(-rate * delta);
  }

  function screenIntentFor(id) {
    return id === activeId() ? state.intentKey : '';
  }

  function resetScreenIntents(previousId, currentId) {
    [previousId, currentId].forEach(function (id) {
      if (!id) return;
      var cassette = state.cassetteMap ? state.cassetteMap.get(id) : null;
      var item = state.itemMap ? state.itemMap[id] : null;
      if (cassette && item) updateScreen(cassette, item, '');
    });
  }

  function computePixelRatio(w, h, software, shadows, maxRatio) {
    var budget = software ? 900000 : shadows ? 2600000 : 1400000;
    var ratio = Math.min(maxRatio, Math.sqrt(budget / Math.max(1, w * h)));
    return Math.max(0.25, Math.min(ratio, maxRatio));
  }

  function listen(target, type, fn, opts) {
    target.addEventListener(type, fn, opts);
    state.listeners.push([target, type, fn, opts]);
  }

  function unlistenAll() {
    state.listeners.forEach(function (l) {
      try {
        l[0].removeEventListener(l[1], l[2], l[3]);
      } catch (e) {
        /* noop */
      }
    });
    state.listeners = [];
  }

  function detectSoftwareGl() {
    try {
      var canvas = document.createElement('canvas');
      var gl = canvas.getContext('webgl2') || canvas.getContext('webgl');
      if (!gl) return true;
      var ext = gl.getExtension('WEBGL_debug_renderer_info');
      var param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
      var gpu = String(gl.getParameter(param) || '');
      var lose = gl.getExtension('WEBGL_lose_context');
      if (lose) lose.loseContext();
      return SOFTWARE_RE.test(gpu);
    } catch (e) {
      return true;
    }
  }

  // ── Слайды и данные ─────────────────────────────────────

  function slides() {
    var container = document.getElementById('app-container');
    return container
      ? Array.prototype.slice.call(container.querySelectorAll('.carousel__item'))
      : [];
  }

  function activeSlide() {
    var container = document.getElementById('app-container');
    return container ? container.querySelector('.carousel__item.is-active') : null;
  }

  function buildItemMap() {
    var map = Object.create(null);
    if (typeof items !== 'undefined' && Array.isArray(items)) {
      for (var i = 0; i < items.length; i += 1) map[String(items[i].id)] = items[i];
    }
    return map;
  }

  function syncSceneData() {
    state.itemMap = buildItemMap();
    var list = slides();
    state.entries = [];
    for (var i = 0; i < list.length; i += 1) {
      var id = String(list[i].dataset.id);
      var item = state.itemMap[id];
      if (item) state.entries.push({ id: id, item: item });
    }
    syncCassettes();
    if (activeId() === state.lastActiveId) renderDock();
    state.syncedVersion = state.dataVersion;
  }

  function activeId() {
    var slide = activeSlide();
    return slide ? String(slide.dataset.id) : '';
  }

  function activateSlide(id) {
    var list = slides();
    var index = list.findIndex(function (s) {
      return String(s.dataset.id) === String(id);
    });
    if (index < 0) return;
    var dots = document.querySelectorAll('#app-container .carousel-dot');
    if (dots[index]) dots[index].click();
  }

  function step(direction) {
    var selector = direction < 0 ? '.carousel-arrow--prev' : '.carousel-arrow--next';
    var arrow = document.querySelector(selector);
    if (arrow && !arrow.disabled) arrow.click();
  }

  // ── Утилиты подписей ───────────────────────────────────

  function money(value) {
    if (typeof formatMoney === 'function') return formatMoney(value);
    return Number(value || 0).toLocaleString('ru-RU') + ' ₽';
  }

  function truncate(str, max) {
    var s = String(str || '');
    return s.length > max ? s.slice(0, max - 1) + '…' : s;
  }

  function displayValue(item, field, kind) {
    if (typeof getDisplayValue === 'function') return getDisplayValue(item, field, kind) || '—';
    return '—';
  }

  function isCancelled(item) {
    var stage = spStages && spStages[item.stageId];
    var name = String((stage && stage.name) || '').toLowerCase();
    return name.indexOf('отмен') !== -1;
  }

  function fitFont(ctx, text, maxW, size, family, weight, minSize) {
    var s = size;
    var floor = minSize || 10;
    for (;;) {
      ctx.font = (weight || 500) + ' ' + s + 'px ' + family;
      if (ctx.measureText(text).width <= maxW || s <= floor) return s;
      s -= 2;
    }
  }

  function wrapText(ctx, text, maxW, maxLines) {
    var words = String(text || '').split(/\s+/);
    var lines = [];
    var line = '';
    for (var i = 0; i < words.length; i += 1) {
      var test = line ? line + ' ' + words[i] : words[i];
      if (ctx.measureText(test).width > maxW && line) {
        lines.push(line);
        line = words[i];
        if (lines.length === maxLines - 1) break;
      } else {
        line = test;
      }
    }
    if (line && lines.length < maxLines) lines.push(line);
    if (lines.length === maxLines && words.length) {
      var consumed = lines.join(' ').split(/\s+/).length;
      if (consumed < words.length) {
        var last = lines[maxLines - 1];
        while (ctx.measureText(last + '…').width > maxW && last.length > 1) {
          last = last.slice(0, -1);
        }
        lines[maxLines - 1] = last + '…';
      }
    }
    return lines;
  }

  // ── OLED-экран ─────────────────────────────────────────

  function intentBanner(item, intentKey) {
    if (!intentKey) return null;
    if (intentKey === 'invoice') {
      var info = getFileInfo(item, actualFields.fileInvoice);
      var delivery = parseAmount(item[actualFields.amountDelivery]) || 0;
      var product = parseAmount(item[actualFields.amountProduct]) || 0;
      return {
        title: info && info.name ? truncate(info.name, 40) : 'Счёт закупки',
        sub: 'Товар: ' + money(product) + ' · Доставка: ' + money(delivery),
        tone: window.NovaData.getNovaStageMeta(item).color,
      };
    }
    if (INTENT_TEXT[intentKey]) {
      return {
        title: INTENT_TEXT[intentKey],
        sub: '',
        tone: INTENT_COLORS[intentKey] || window.NovaData.getNovaStageMeta(item).color,
      };
    }
    return null;
  }

  function departmentForScreen(item) {
    var dept = '';
    if (typeof getDisplayValue === 'function' && actualFields.dept) {
      dept = getDisplayValue(item, actualFields.dept, 'dept');
    }
    if ((!dept || dept === '—') && typeof getCreatorInfo === 'function') {
      dept = getCreatorInfo(item).dept || '';
    }
    if ((!dept || dept === '—') && typeof userDepts !== 'undefined') {
      var mgr = item[actualFields.manager];
      var mgrId = Array.isArray(mgr) ? mgr[0] : mgr;
      if (mgrId) dept = userDepts[mgrId] || '';
    }
    if ((!dept || dept === '—') && typeof userDepts !== 'undefined' && currentUser) {
      dept = userDepts[currentUser.ID] || '';
    }
    return dept && dept !== '—' ? String(dept) : 'ОТДЕЛ НЕ УКАЗАН';
  }

  function drawScreenCanvas(canvas, item, intentKey) {
    var ctx = canvas.getContext('2d');
    if (!ctx) return;
    var w = SCREEN_W;
    var h = SCREEN_H;
    var scale = canvas.width / w;
    var meta = window.NovaData
      ? window.NovaData.getNovaStageMeta(item)
      : { color: '#B0B2B5', code: 'ST-01', label: 'Стадия', text: '#141414', order: 1 };
    var mono = '"IBM Plex Mono", ui-monospace, SFMono-Regular, Menlo, monospace';
    var sans = '"IBM Plex Sans", -apple-system, BlinkMacSystemFont, sans-serif';

    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.fillStyle = '#060709';
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    ctx.save();
    ctx.scale(scale, scale);

    // Верхняя цветная плашка стадии
    ctx.fillStyle = meta.color;
    ctx.fillRect(0, 0, w, 8);

    // Тонкая рамка экрана
    ctx.strokeStyle = 'rgba(255,255,255,0.08)';
    ctx.lineWidth = 2;
    ctx.strokeRect(14, 14, w - 28, h - 28);

    ctx.textBaseline = 'alphabetic';
    ctx.textAlign = 'left';

    // Номер закупки
    ctx.fillStyle = '#ffffff';
    ctx.font = '800 60px ' + mono;
    ctx.fillText('№' + String(item.id), 52, 82);

    // Плашка стадии (считается до отдела, чтобы отдел не залезал под неё)
    var stageText = meta.code + ' · ' + String(meta.shortName || meta.label).toUpperCase();
    ctx.font = '700 24px ' + mono;
    var pillW = Math.min(360, ctx.measureText(stageText).width + 36);
    var pillH = 52;
    var pillX = w - 52 - pillW;
    var pillY = 56;

    // Реальный отдел
    var dept = departmentForScreen(item).toUpperCase();
    ctx.fillStyle = '#f1f5f9';
    ctx.font = '700 24px ' + mono;
    var deptMax = pillX - 280 - 16;
    while (ctx.measureText(dept).width > deptMax && dept.length > 4) {
      dept = dept.slice(0, -2);
    }
    if (dept !== departmentForScreen(item).toUpperCase()) dept = dept.replace(/\s+$/, '') + '…';
    ctx.fillText(dept, 280, 84);

    // Плашка стадии
    ctx.fillStyle = meta.color;
    ctx.fillRect(pillX, pillY, pillW, pillH);
    ctx.fillStyle = meta.text;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(stageText, pillX + pillW / 2, pillY + pillH / 2 + 1);
    ctx.textAlign = 'left';
    ctx.textBaseline = 'alphabetic';

    // Раздел бейджем и направление
    var section = displayValue(item, actualFields.section, 'enum');
    var direction = displayValue(item, actualFields.direction, 'enum');
    ctx.font = '500 21px ' + mono;
    var sectionText = truncate(String(section).toUpperCase(), 22);
    var badgeW = Math.min(300, ctx.measureText(sectionText).width + 28);
    ctx.strokeStyle = 'rgba(255,255,255,0.24)';
    ctx.lineWidth = 2;
    ctx.strokeRect(52, 126, badgeW, 40);
    ctx.fillStyle = '#cbd5e1';
    ctx.fillText(sectionText, 66, 154);
    ctx.font = '600 26px ' + sans;
    ctx.fillText(truncate(String(direction).toUpperCase(), 34), 52 + badgeW + 18, 156);

    // Разделитель
    ctx.strokeStyle = 'rgba(255,255,255,0.15)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(52, 182);
    ctx.lineTo(w - 52, 182);
    ctx.stroke();

    // Центральный блок
    var banner = intentBanner(item, intentKey);
    if (banner) {
      ctx.strokeStyle = banner.tone;
      ctx.lineWidth = 3;
      ctx.fillStyle = hexToRgba(banner.tone, 0.12);
      ctx.fillRect(52, 210, w - 104, 160);
      ctx.strokeRect(52, 210, w - 104, 160);
      ctx.fillStyle = '#ffffff';
      fitFont(ctx, banner.title, w - 140, 32, mono, 600, 16);
      ctx.fillText(banner.title, 72, 274);
      if (banner.sub) {
        ctx.fillStyle = '#cbd5e1';
        ctx.font = '500 24px ' + sans;
        ctx.fillText(truncate(banner.sub, 54), 72, 324);
      }
    } else {
      ctx.fillStyle = '#94a3b8';
      ctx.font = '500 20px ' + mono;
      ctx.fillText('ЧТО НУЖНО ЗАКУПИТЬ', 52, 202);
      var desc = typeof getShortDesc === 'function' ? getShortDesc(item) : '';
      ctx.fillStyle = '#ffffff';
      ctx.font = '600 36px ' + sans;
      ctx.textAlign = 'left';
      ctx.textBaseline = 'top';
      var lines = wrapText(ctx, desc, w - 104, 3);
      var lineH = 46;
      var bandTop = 230;
      var bandBottom = 440;
      var startY =
        lines.length <= 2
          ? Math.round(bandTop + (bandBottom - bandTop - lines.length * lineH) / 2)
          : 238;
      var curY = startY;
      lines.forEach(function (line) {
        ctx.fillText(line, 52, curY);
        curY += lineH;
      });
      ctx.textBaseline = 'alphabetic';
    }

    // Итоговая сумма
    var total = typeof calculateTotalAmount === 'function' ? calculateTotalAmount(item) : 0;
    var totalText = money(total);
    ctx.fillStyle = '#ffffff';
    fitFont(ctx, totalText, 540, 74, sans, 700, 30);
    ctx.fillText(totalText, 52, 516);

    // Срок
    var rawDeadline = item[actualFields.deadlineZakup];
    var deadlineText =
      typeof getDeadlineDisplay === 'function' ? getDeadlineDisplay(rawDeadline, false) : '—';
    var overdue =
      window.NovaData && window.NovaData.isPurchaseOverdue
        ? window.NovaData.isPurchaseOverdue(item)
        : rawDeadline && new Date(rawDeadline).getTime() < Date.now();
    ctx.textAlign = 'right';
    ctx.textBaseline = 'top';
    ctx.fillStyle = '#94a3b8';
    ctx.font = '700 22px ' + mono;
    ctx.fillText(overdue ? 'ПРОСРОЧЕНО' : 'СРОК ДО', w - 52, 472);
    ctx.fillStyle = overdue ? '#ff6b6b' : '#e2e8f0';
    ctx.font = '700 34px ' + mono;
    ctx.fillText(deadlineText, w - 52, 506);
    ctx.textAlign = 'left';
    ctx.textBaseline = 'alphabetic';

    // Подпись электронной накладной
    ctx.fillStyle = 'rgba(255,255,255,0.42)';
    ctx.font = '500 15px ' + mono;
    ctx.fillText('ЭЛЕКТРОННАЯ ТРАНСПОРТНАЯ НАКЛАДНАЯ · ЦИФРОВОЙ ПУТЕВОЙ ЛИСТ', 52, 606);

    // Рубиновый тон при отказе
    if (intentKey === 'reject') {
      ctx.fillStyle = 'rgba(220, 38, 38, 0.12)';
      ctx.fillRect(0, 0, w, h);
    }

    ctx.restore();
  }

  function hexToRgba(hex, alpha) {
    var c = String(hex || '#141414').replace('#', '');
    var full =
      c.length === 3
        ? c
            .split('')
            .map(function (x) {
              return x + x;
            })
            .join('')
        : c;
    if (full.length !== 6) return 'rgba(20,20,20,' + alpha + ')';
    var r = parseInt(full.slice(0, 2), 16);
    var g = parseInt(full.slice(2, 4), 16);
    var b = parseInt(full.slice(4, 6), 16);
    return 'rgba(' + r + ',' + g + ',' + b + ',' + alpha + ')';
  }

  // ── Геометрия кассеты ─────────────────────────────────

  function mergeBoxes(boxes) {
    var positions = [];
    var normals = [];
    var uvs = [];
    var indices = [];
    var offset = 0;
    var matrix = new THREE.Matrix4();
    var quat = new THREE.Quaternion();
    var euler = new THREE.Euler();
    var scale = new THREE.Vector3(1, 1, 1);
    var pos = new THREE.Vector3();
    boxes.forEach(function (b) {
      var g = new THREE.BoxGeometry(b.w, b.h, b.d);
      euler.set(b.rx || 0, b.ry || 0, b.rz || 0);
      quat.setFromEuler(euler);
      pos.set(b.x || 0, b.y || 0, b.z || 0);
      matrix.compose(pos, quat, scale);
      g.applyMatrix4(matrix);
      var p = g.attributes.position.array;
      var n = g.attributes.normal.array;
      var u = g.attributes.uv.array;
      var ix = g.index.array;
      for (var i = 0; i < p.length; i += 1) positions.push(p[i]);
      for (var j = 0; j < n.length; j += 1) normals.push(n[j]);
      for (var k = 0; k < u.length; k += 1) uvs.push(u[k]);
      for (var m = 0; m < ix.length; m += 1) indices.push(ix[m] + offset);
      offset += g.attributes.position.count;
      g.dispose();
    });
    var geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geo.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    geo.setIndex(indices);
    geo.computeBoundingBox();
    return geo;
  }

  function makeMarkingTexture() {
    var canvas = document.createElement('canvas');
    canvas.width = 512;
    canvas.height = 128;
    var ctx = canvas.getContext('2d');
    ctx.clearRect(0, 0, 512, 128);
    ctx.fillStyle = 'rgba(255,255,255,0.9)';
    ctx.font = '700 22px "IBM Plex Mono", ui-monospace, monospace';
    ctx.fillText('MAX GROSS 30 480 kg', 8, 30);
    ctx.fillText('TARE      2 200 kg', 8, 62);
    ctx.fillText('PAYLOAD  28 280 kg', 8, 94);
    ctx.fillStyle = 'rgba(255,255,255,0.55)';
    ctx.font = '600 15px "IBM Plex Mono", ui-monospace, monospace';
    ctx.fillText('MGW 30480 · ALT-20-DV', 8, 120);
    var tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  }

  function makeCscTexture() {
    var canvas = document.createElement('canvas');
    canvas.width = 256;
    canvas.height = 160;
    var ctx = canvas.getContext('2d');
    ctx.fillStyle = '#e9edf2';
    ctx.fillRect(0, 0, 256, 160);
    ctx.strokeStyle = '#111111';
    ctx.lineWidth = 3;
    ctx.strokeRect(4, 4, 248, 152);
    ctx.fillStyle = '#111111';
    ctx.font = '700 15px "IBM Plex Mono", ui-monospace, monospace';
    ctx.fillText('CSC SAFETY', 12, 26);
    ctx.fillText('APPROVAL', 12, 44);
    ctx.font = '500 11px "IBM Plex Mono", ui-monospace, monospace';
    ctx.fillText('ALT 20ft · 003594', 12, 66);
    ctx.fillText('MAX 30 480 kg', 12, 84);
    ctx.fillText('CSC: RU-ALT-2026', 12, 102);
    ctx.fillText('VALID UNTIL 2028', 12, 120);
    ctx.strokeRect(12, 132, 232, 16);
    var tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  }

  function buildContainerGeometries() {
    var halfW = CONTAINER.W / 2;
    var halfD = CONTAINER.D / 2;
    var cy = CONTAINER.Y + CONTAINER.H / 2;
    var ribDepth = 0.03;
    var ribW = 0.06;
    var ribGap = 0.145;

    var ribs = [];
    var ribInset = 0.014;
    var ribCountX = 18;
    for (var xi = 0; xi < ribCountX; xi += 1) {
      var x = -((ribCountX - 1) * ribGap) / 2 + xi * ribGap;
      if (Math.abs(x) > 0.92) {
        ribs.push({
          w: ribW,
          h: CONTAINER.H - 0.14,
          d: ribDepth,
          x: x,
          y: cy,
          z: halfD + ribDepth / 2 - ribInset,
        });
      }
      ribs.push({
        w: ribW,
        h: CONTAINER.H - 0.14,
        d: ribDepth,
        x: x,
        y: cy,
        z: -halfD - ribDepth / 2 + ribInset,
      });
    }
    var ribCountZ = 8;
    for (var zi = 0; zi < ribCountZ; zi += 1) {
      var z = -((ribCountZ - 1) * ribGap) / 2 + zi * ribGap;
      ribs.push({
        w: ribDepth,
        h: CONTAINER.H - 0.14,
        d: ribW,
        x: -halfW - ribDepth / 2 + ribInset,
        y: cy,
        z: z,
      });
    }
    [-0.45, 0, 0.45].forEach(function (z) {
      ribs.push({
        w: CONTAINER.W - 0.2,
        h: ribDepth,
        d: 0.05,
        x: 0,
        y: CONTAINER.Y + CONTAINER.H + ribDepth / 2 - ribInset,
        z: z,
      });
    });

    var castings = [];
    [-1, 1].forEach(function (sx) {
      [-1, 1].forEach(function (sy) {
        [-1, 1].forEach(function (sz) {
          castings.push({
            w: 0.2,
            h: 0.16,
            d: 0.16,
            x: sx * (halfW - 0.02),
            y: sy < 0 ? CONTAINER.Y + 0.08 : CONTAINER.Y + CONTAINER.H - 0.08,
            z: sz * (halfD - 0.02),
          });
        });
      });
    });

    // Двери с запорными штангами на торце +X
    var doors = [];
    [-1, 1].forEach(function (sz) {
      doors.push({
        w: 0.03,
        h: CONTAINER.H - 0.24,
        d: halfD - 0.1,
        x: halfW + 0.015,
        y: cy,
        z: sz * (halfD / 2 - 0.02),
      });
    });
    [-0.5, -0.18, 0.18, 0.5].forEach(function (z) {
      doors.push({ w: 0.03, h: CONTAINER.H - 0.3, d: 0.03, x: halfW + 0.06, y: cy, z: z });
      doors.push({ w: 0.05, h: 0.05, d: 0.14, x: halfW + 0.06, y: cy - 0.1, z: z });
      doors.push({ w: 0.04, h: 0.08, d: 0.04, x: halfW + 0.06, y: CONTAINER.Y + 0.22, z: z });
    });
    [-1, 1].forEach(function (sy) {
      [-1, 1].forEach(function (sz) {
        doors.push({
          w: 0.04,
          h: 0.06,
          d: 0.1,
          x: halfW + 0.04,
          y: cy + sy * (CONTAINER.H / 2 - 0.2),
          z: sz * (halfD - 0.15),
        });
      });
    });

    return {
      ribs: mergeBoxes(ribs),
      castings: mergeBoxes(castings),
      doors: mergeBoxes(doors),
    };
  }

  function createContactShadowTexture() {
    var canvas = document.createElement('canvas');
    canvas.width = 128;
    canvas.height = 128;
    var ctx = canvas.getContext('2d');
    var grad = ctx.createRadialGradient(64, 64, 5, 64, 64, 63);
    grad.addColorStop(0, 'rgba(10, 10, 10, 0.58)');
    grad.addColorStop(0.55, 'rgba(10, 10, 10, 0.22)');
    grad.addColorStop(1, 'rgba(10, 10, 10, 0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 128, 128);
    var tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  }

  function buildShared(renderer) {
    if (state.shared) return;
    var q = state.config;
    var maxAnisotropy = Math.min(q.aniso, renderer.capabilities.getMaxAnisotropy() || 1);
    var shadowTex = createContactShadowTexture();
    var container = buildContainerGeometries();
    var markingTex = makeMarkingTexture();
    var cscTex = makeCscTexture();
    markingTex.anisotropy = maxAnisotropy;
    cscTex.anisotropy = maxAnisotropy;
    if (!renderer.capabilities.isWebGL2) {
      cscTex.minFilter = THREE.LinearFilter;
      cscTex.generateMipmaps = false;
    }
    state.shared = {
      maxAnisotropy: maxAnisotropy,
      containerBodyGeo: new THREE.RoundedBoxGeometry(
        CONTAINER.W - 0.02,
        CONTAINER.H - 0.02,
        CONTAINER.D - 0.02,
        3,
        0.02,
      ),
      containerRibGeo: container.ribs,
      containerCastingGeo: container.castings,
      containerDoorGeo: container.doors,
      markingGeo: new THREE.PlaneGeometry(1.3, 0.325),
      cscGeo: new THREE.PlaneGeometry(0.24, 0.15),
      markingTex: markingTex,
      cscTex: cscTex,
      shadowTex: shadowTex,
      castingMat: new THREE.MeshStandardMaterial({
        color: 0x2b2f36,
        roughness: 0.55,
        metalness: 0.7,
      }),
      doorMat: new THREE.MeshStandardMaterial({
        color: 0x002a75,
        roughness: 0.5,
        metalness: 0.55,
      }),
      markingMat: new THREE.MeshBasicMaterial({
        map: markingTex,
        transparent: true,
        depthWrite: false,
      }),
      cscMat: new THREE.MeshBasicMaterial({ map: cscTex }),
      bezelMat: new THREE.MeshStandardMaterial({
        color: 0x1a1b20,
        roughness: 0.42,
        metalness: 0.35,
      }),
      screwMat: new THREE.MeshStandardMaterial({
        color: 0x2a2c31,
        roughness: 0.3,
        metalness: 0.8,
      }),
      shadowMat: new THREE.MeshBasicMaterial({
        map: shadowTex,
        transparent: true,
        opacity: 0.78,
        depthWrite: false,
      }),
      bezelGeo: new THREE.RoundedBoxGeometry(1.7, 1.08, 0.065, 3, 0.04),
      screenGeo: new THREE.PlaneGeometry(1.6, 1.0),
      screwGeo: new THREE.CylinderGeometry(0.018, 0.018, 0.012, 10),
      shadowPlaneGeo: (function () {
        var g = new THREE.PlaneGeometry(3.2, 3.2);
        g.rotateX(-Math.PI / 2);
        return g;
      })(),
    };
  }

  function requestSignature(item) {
    var fields = typeof actualFields === 'object' && actualFields ? actualFields : {};
    var invoiceInfo =
      typeof getFileInfo === 'function' ? getFileInfo(item, fields.fileInvoice) : null;
    var meta =
      typeof window !== 'undefined' &&
      window.NovaData &&
      typeof window.NovaData.getNovaStageMeta === 'function'
        ? window.NovaData.getNovaStageMeta(item)
        : null;
    var total = typeof calculateTotalAmount === 'function' ? calculateTotalAmount(item) : 0;
    return JSON.stringify([
      item.id,
      item.stageId,
      total,
      item[fields.section],
      item[fields.direction],
      typeof displayValue === 'function' ? displayValue(item, fields.section, 'enum') : '',
      typeof displayValue === 'function' ? displayValue(item, fields.direction, 'enum') : '',
      item[fields.deadlineZakup],
      item[fields.shortDesc],
      item[fields.amountProduct],
      item[fields.amountDelivery],
      item[fields.fileInvoice],
      item.title,
      invoiceInfo ? invoiceInfo.name : '',
      item[fields.dept],
      item[fields.manager],
      item[fields.creator],
      item.createdBy,
      typeof departmentForScreen === 'function' ? departmentForScreen(item) : '',
      meta ? [meta.code, meta.label, meta.shortName, meta.color, meta.text] : null,
    ]);
  }

  function syncCassettes() {
    var next = Object.create(null);
    state.entries.forEach(function (entry) {
      next[entry.id] = true;
    });

    state.cassetteMap.forEach(function (cassette, id) {
      if (next[id]) return;
      state.scene.remove(cassette.group);
      var shared = state.shared || {};
      var sharedGeos = Object.keys(shared)
        .map(function (k) {
          return shared[k];
        })
        .filter(function (v) {
          return v && v.isBufferGeometry;
        });
      var sharedMats = Object.keys(shared)
        .map(function (k) {
          return shared[k];
        })
        .filter(function (v) {
          return v && v.isMaterial;
        });
      cassette.group.traverse(function (child) {
        if (child.geometry && sharedGeos.indexOf(child.geometry) === -1) {
          child.geometry.dispose();
        }
        if (child.material && sharedMats.indexOf(child.material) === -1) {
          if (child.material.map) child.material.map.dispose();
          child.material.dispose();
        }
      });
      state.cassetteMap.delete(id);
    });

    state.entries.forEach(function (entry) {
      var item = entry.item;
      var signature = requestSignature(item);
      var cassette = state.cassetteMap.get(entry.id);
      if (!cassette) {
        cassette = createCassette(entry.id, item);
        state.cassetteMap.set(entry.id, cassette);
        state.scene.add(cassette.group);
      } else if (cassette.signature !== signature) {
        cassette.signature = signature;
        updateScreen(cassette, item, screenIntentFor(cassette.id));
      }
    });

    state.cassetteList = [];
    state.cassetteMap.forEach(function (c) {
      state.cassetteList.push(c.group);
    });
  }

  function attachPalletLogo(group) {
    var s = state.shared;
    if (!s || !s.logoMat) return;
    var plane = new THREE.Mesh(s.logoGeo, s.logoMat);
    plane.position.set(-1.0, 0.3, CONTAINER.D / 2 + 0.02);
    group.add(plane);
  }

  function loadPalletLogo() {
    if (!window.NovaLogo || !state.shared) return;
    var img = new Image();
    img.onload = function () {
      if (state.disposed || !state.shared) return;
      var canvas = document.createElement('canvas');
      canvas.width = 128;
      canvas.height = 128;
      var ctx = canvas.getContext('2d');
      var size = 95;
      ctx.drawImage(img, (128 - size) / 2, (128 - size) / 2, size, size);
      var tex = new THREE.CanvasTexture(canvas);
      tex.colorSpace = THREE.SRGBColorSpace;
      state.shared.logoTexture = tex;
      state.shared.logoMat = new THREE.MeshBasicMaterial({
        map: tex,
        transparent: true,
        depthWrite: false,
      });
      state.shared.logoGeo = new THREE.PlaneGeometry(0.14, 0.14);
      if (state.cassetteMap) {
        state.cassetteMap.forEach(function (c) {
          attachPalletLogo(c.group);
        });
      }
    };
    img.src = window.NovaLogo;
  }

  function createCassette(id, item) {
    var s = state.shared;
    var q = state.config;
    var group = new THREE.Group();
    group.userData.requestId = id;
    var front = CONTAINER.D / 2;

    var bodyMat = new THREE.MeshStandardMaterial({
      color: new THREE.Color(BRAND_BLUE),
      roughness: 0.45,
      metalness: 0.55,
    });

    var addMesh = function (geo, mat, cast) {
      var mesh = new THREE.Mesh(geo, mat);
      mesh.castShadow = cast !== false && q.shadows;
      mesh.receiveShadow = q.shadows;
      mesh.userData.requestId = id;
      group.add(mesh);
      return mesh;
    };

    addMesh(s.containerBodyGeo, bodyMat).position.y = CONTAINER.Y + CONTAINER.H / 2;
    addMesh(s.containerRibGeo, bodyMat);
    addMesh(s.containerCastingGeo, s.castingMat);
    addMesh(s.containerDoorGeo, s.doorMat);

    // Трафаретная маркировка и CSC-табличка
    var marking = new THREE.Mesh(s.markingGeo, s.markingMat);
    marking.position.set(0, CONTAINER.Y + 0.18, front - 0.005);
    group.add(marking);
    var csc = new THREE.Mesh(s.cscGeo, s.cscMat);
    csc.position.set(1.02, 0.12, front + 0.02);
    group.add(csc);

    var bezel = new THREE.Mesh(s.bezelGeo, s.bezelMat);
    bezel.position.set(0, -0.05, front + 0.035);
    group.add(bezel);

    if (q.screws) {
      [-1, 1].forEach(function (sx) {
        [-1, 1].forEach(function (sy) {
          var screw = new THREE.Mesh(s.screwGeo, s.screwMat);
          screw.rotation.x = Math.PI / 2;
          screw.position.set(sx * 0.82, -0.05 + sy * 0.52, front + 0.075);
          group.add(screw);
        });
      });
    }

    var screenCanvas = document.createElement('canvas');
    screenCanvas.width = q.screenW;
    screenCanvas.height = Math.round((q.screenW * SCREEN_H) / SCREEN_W);
    drawScreenCanvas(screenCanvas, item, '');
    var screenTex = new THREE.CanvasTexture(screenCanvas);
    screenTex.colorSpace = THREE.SRGBColorSpace;
    screenTex.anisotropy = s.maxAnisotropy;
    var canMipmap = state.renderer && state.renderer.capabilities.isWebGL2;
    screenTex.minFilter = canMipmap ? THREE.LinearMipmapLinearFilter : THREE.LinearFilter;
    screenTex.magFilter = THREE.LinearFilter;
    screenTex.generateMipmaps = canMipmap;
    screenTex.needsUpdate = true;

    var screenMat = new THREE.MeshBasicMaterial({ map: screenTex, toneMapped: false });
    var screen = new THREE.Mesh(s.screenGeo, screenMat);
    screen.position.set(0, -0.05, front + 0.07);
    screen.userData.requestId = id;
    group.add(screen);

    attachPalletLogo(group);

    return {
      id: id,
      group: group,
      bodyMat: bodyMat,
      screenMat: screenMat,
      screenTex: screenTex,
      screenCanvas: screenCanvas,
      targetColor: new THREE.Color(BRAND_BLUE),
      dimColor: new THREE.Color(BRAND_BLUE).multiplyScalar(0.45),
      signature: requestSignature(item),
      currentX: 0,
      currentY: 0,
      currentZ: 0,
      currentScale: 1,
      currentRotY: 0,
    };
  }

  function updateScreen(cassette, item, intentKey) {
    drawScreenCanvas(cassette.screenCanvas, item, intentKey);
    cassette.screenTex.needsUpdate = true;
  }

  function setScreenIntent(intentKey) {
    if (intentKey === state.intentKey) return;
    state.intentKey = intentKey;
    var active = activeSlide();
    if (!active || !state.cassetteMap) return;
    var id = String(active.dataset.id);
    var cassette = state.cassetteMap.get(id);
    var item = state.itemMap ? state.itemMap[id] : null;
    if (!cassette || !item) return;
    updateScreen(cassette, item, intentKey);
  }

  // ── Оверлеи ────────────────────────────────────────────

  function updateStageMeta() {
    var active = activeSlide();
    var indexEl = document.getElementById('nova-stage-index');
    var hintEl = document.getElementById('nova-stage-hint');
    if (!indexEl) return;
    if (!active) {
      indexEl.textContent = '00 / 00';
      clearTimeout(state.hintTimer);
      state.lastStageCode = null;
      if (hintEl) hintEl.textContent = 'Нажмите на контейнер для деталей';
      return;
    }
    var list = slides();
    var idx = Math.max(0, list.indexOf(active));
    var item = state.itemMap ? state.itemMap[String(active.dataset.id)] : null;
    var meta = item ? window.NovaData.getNovaStageMeta(item) : { code: 'ST-01', label: 'Стадия' };
    indexEl.textContent =
      String(idx + 1).padStart(2, '0') +
      ' / ' +
      String(list.length).padStart(2, '0') +
      ' · ' +
      meta.label;
    if (hintEl && meta.code !== state.lastStageCode) {
      state.lastStageCode = meta.code;
      hintEl.textContent = meta.label;
      clearTimeout(state.hintTimer);
      state.hintTimer = setTimeout(function () {
        hintEl.textContent = 'Нажмите на контейнер для деталей';
      }, 2600);
    }
  }

  function intentFor(btn) {
    var dock = btn.getAttribute('data-dock');
    if (!dock) return '';
    if (dock === 'main') {
      if (btn.classList.contains('action-dock__btn--approve')) return 'approve';
      if (btn.classList.contains('action-dock__btn--rework')) return 'rework';
      if (btn.classList.contains('action-dock__btn--danger')) return 'reject';
      return 'edit';
    }
    if (dock === 'question') return 'rework';
    if (dock === 'reject') return 'reject';
    if (dock === 'invoice') return 'invoice';
    if (dock === 'spin') return 'spin';
    if (dock === 'details') return 'details';
    return 'edit';
  }

  function renderDock() {
    var dock = document.getElementById('nova-dock');
    var active = activeSlide();
    if (!dock) return;
    if (!active) {
      state.intentKey = '';
      dock.innerHTML = '<span class="action-dock__empty">Нет закупок для действий</span>';
      dock.style.removeProperty('--stage-color');
      dock.style.removeProperty('--stage-text');
      return;
    }
    var focused = null;
    var focusedEl = document.activeElement;
    if (focusedEl && focusedEl !== dock && dock.contains(focusedEl)) {
      focused = focusedEl.hasAttribute('data-admin')
        ? { admin: focusedEl.getAttribute('data-admin') }
        : { dock: focusedEl.getAttribute('data-dock') };
    }
    var id = Number(active.dataset.id);
    var activeItem = state.itemMap ? state.itemMap[String(active.dataset.id)] : null;
    if (activeItem && window.NovaData) {
      var activeMeta = window.NovaData.getNovaStageMeta(activeItem);
      dock.style.setProperty('--stage-color', activeMeta.color);
      dock.style.setProperty('--stage-text', activeMeta.text);
    }
    var card = active.querySelector('.purchase-card') || active;
    var primaryActions = Array.prototype.slice.call(
      card.querySelectorAll('.purchase-card__actions-main button, .purchase-card__actions-main a'),
    );
    var adminActions = Array.prototype.slice.call(
      card.querySelectorAll('.purchase-card__actions-admin .action-icon-btn'),
    );
    var actions = primaryActions.filter(function (b) {
      return !b.disabled;
    });
    var byType = function (type) {
      return actions.find(function (b) {
        return (
          b.classList.contains('purchase-card__action--' + type) ||
          (b.className || '').indexOf(type) !== -1
        );
      });
    };
    var main = actions.find(function (b) {
      return (
        !b.classList.contains('delete') &&
        !b.classList.contains('purchase-card__action--download') &&
        !b.classList.contains('purchase-card__details-btn')
      );
    });
    var question = byType('question');
    var reject = byType('reject');
    var invoice = actions.find(function (b) {
      return b.classList.contains('purchase-card__action--download');
    });
    var invoiceLink = card.querySelector('.nova-card__invoice');

    var iconFor = function (kind, label) {
      if (kind === 'approve') return 'check';
      if (kind === 'rework') return 'circle-alert';
      if (kind === 'danger') return 'x';
      if (/заполн|исправ/i.test(label)) return 'edit';
      if (/загруз|счет|счёт/i.test(label)) return 'upload';
      if (/сравн/i.test(label)) return 'arrow-down-up';
      if (/работ/i.test(label)) return 'send';
      return 'send';
    };
    var mainButtons = [];
    if (main) {
      var label =
        (main.textContent || '').trim() ||
        main.getAttribute('title') ||
        main.getAttribute('aria-label') ||
        'Действие';
      var code = (main.getAttribute('onclick') || '') + ' ' + (main.className || '');
      var kind = /reject|отказ/i.test(code)
        ? 'danger'
        : /rework|доработ/i.test(code)
          ? 'rework'
          : /approve|send_to_work|confirm|соглас|в работу/i.test(code)
            ? 'approve'
            : '';
      var tone =
        kind === 'approve'
          ? 'approve'
          : kind === 'rework'
            ? 'rework'
            : kind === 'danger'
              ? 'reject'
              : /заполн|исправ/i.test(label)
                ? 'info'
                : /загруз|счет|счёт|сравн/i.test(label)
                  ? 'stage'
                  : '';
      var kindClass =
        tone === 'approve'
          ? ' action-dock__btn--approve'
          : tone === 'rework'
            ? ' action-dock__btn--rework'
            : tone === 'reject'
              ? ' action-dock__btn--danger'
              : tone === 'stage'
                ? ' action-dock__btn--stage'
                : ' action-dock__btn--info';
      var iconClass = 'action-dock__icon' + (tone ? ' action-dock__icon--' + tone : '');
      mainButtons.push(
        '<button class="action-dock__btn' +
          kindClass +
          '" type="button" data-dock="main">' +
          window.NovaIcons.icon(iconFor(kind, label), 14, iconClass) +
          escapeHtml(label) +
          '</button>',
      );
    }
    if (question) {
      mainButtons.push(
        '<button class="action-dock__btn" type="button" data-dock="question">' +
          window.NovaIcons.icon('rotate-ccw', 14, 'action-dock__icon action-dock__icon--rework') +
          'Доработка</button>',
      );
    }
    if (reject) {
      mainButtons.push(
        '<button class="action-dock__btn action-dock__btn--danger" type="button" data-dock="reject">' +
          window.NovaIcons.icon('x', 14, 'action-dock__icon action-dock__icon--reject') +
          'Отказ</button>',
      );
    }

    var adminButtons = [];
    adminActions.forEach(function (b, i) {
      var adminLabel = b.getAttribute('aria-label') || b.title || 'Действие';
      adminButtons.push(
        '<button class="action-dock__btn action-dock__btn--icon" type="button" data-admin="' +
          i +
          '" title="' +
          escapeHtml(adminLabel) +
          '" aria-label="' +
          escapeHtml(adminLabel) +
          '">' +
          b.innerHTML +
          '</button>',
      );
    });
    var utilityButtons = [];
    if (invoice || invoiceLink) {
      utilityButtons.push(
        '<button class="action-dock__btn action-dock__btn--stage" type="button" data-dock="invoice">' +
          window.NovaIcons.icon('download', 14, 'action-dock__icon action-dock__icon--stage') +
          'Счёт</button>',
      );
    }
    utilityButtons.push(
      '<button class="action-dock__btn action-dock__btn--compact" type="button" data-dock="spin" aria-label="Повернуть контейнер на 360 градусов" title="Повернуть контейнер на 360°">' +
        window.NovaIcons.icon('rotate-cw', 14) +
        '<span>360°</span></button>',
    );
    utilityButtons.push(
      '<button class="action-dock__btn" type="button" data-dock="details">' +
        window.NovaIcons.icon('panel-right', 14) +
        'Детали</button>',
    );

    dock.innerHTML =
      '<div class="action-dock__main">' +
      (mainButtons.join('') || '<span class="action-dock__empty">Нет действий</span>') +
      '</div><div class="action-dock__right">' +
      '<div class="action-dock__divider" aria-hidden="true"></div>' +
      '<div class="action-dock__utility">' +
      utilityButtons.join('') +
      '</div>' +
      (adminButtons.length
        ? '<div class="action-dock__admin">' + adminButtons.join('') + '</div>'
        : '') +
      '</div>';

    dock.querySelectorAll('[data-dock]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var kind = btn.getAttribute('data-dock');
        if (kind === 'spin') {
          spinActive();
          return;
        }
        if (kind === 'details') {
          if (typeof openViewModal === 'function') openViewModal(id);
          return;
        }
        var target = null;
        if (kind === 'main') target = main;
        else if (kind === 'question') target = question;
        else if (kind === 'reject') target = reject;
        else if (kind === 'invoice') target = invoice;
        if (target) target.click();
        else if (kind === 'invoice' && invoiceLink && invoiceLink.href) {
          window.open(invoiceLink.href, '_blank', 'noopener');
        }
      });
    });
    dock.querySelectorAll('[data-admin]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var target = adminActions[Number(btn.getAttribute('data-admin'))];
        if (target) target.click();
      });
    });

    dock.querySelectorAll('.action-dock__btn').forEach(function (btn) {
      var key = intentFor(btn);
      btn.addEventListener('pointerenter', function () {
        setScreenIntent(key);
      });
      btn.addEventListener('pointerleave', function () {
        setScreenIntent('');
      });
      btn.addEventListener('focus', function () {
        setScreenIntent(key);
      });
      btn.addEventListener('blur', function () {
        setScreenIntent('');
      });
    });

    if (focused) {
      var selector =
        focused.admin !== undefined
          ? '[data-admin="' + focused.admin + '"]'
          : '[data-dock="' + focused.dock + '"]';
      var nextFocus = dock.querySelector(selector);
      if (nextFocus) nextFocus.focus();
    }
  }

  function spinActive() {
    if (state.reducedMotion) return;
    state.spinVelocity = Math.PI * 2;
  }

  // ── Камера / размеры ──────────────────────────────────

  function resize() {
    if (!state.renderer) return;
    var mount = state.viewportEl;
    if (!mount) return;
    var w = mount.clientWidth;
    var h = mount.clientHeight;
    if (w <= 0 || h <= 0) return;
    state.width = w;
    state.height = h;
    state.camera.aspect = w / h;
    state.camera.position.z = computeCameraZ(w, h);
    state.camera.updateProjectionMatrix();

    var q = state.config;
    var maxRatio = Math.min(window.devicePixelRatio || 1, q.pixelRatio);
    var ratio = computePixelRatio(w, h, state.software, q.shadows, maxRatio);
    state.renderer.setPixelRatio(ratio);

    state.renderer.setSize(w, h);
  }

  function computeCameraZ(w, h) {
    var aspect = Math.max(0.55, w / Math.max(1, h));
    var baseZ = 6.45;
    if (aspect < 1.35) return baseZ * Math.min(1.65, 1.35 / aspect);
    return baseZ;
  }

  // ── Ввод ──────────────────────────────────────────────

  function onPointerMove(event) {
    var canvas = state.domEl;
    if (!canvas) return;
    if (state.activePointerId !== null && event.pointerId !== state.activePointerId) return;
    requestFrame();
    var rect = canvas.getBoundingClientRect();
    var nx = ((event.clientX - rect.left) / rect.width) * 2 - 1;
    var ny = -((event.clientY - rect.top) / rect.height) * 2 + 1;
    state.pointer.x = Math.max(-1, Math.min(1, nx));
    state.pointer.y = Math.max(-1, Math.min(1, ny));

    if (state.isDragging) {
      var dx = event.clientX - state.dragStartX;
      var dy = event.clientY - state.dragStartY;
      if (Math.abs(dx) > 4 || Math.abs(dy) > 4) state.dragMoved = true;
      state.userDragYaw = state.dragRotY + dx * 0.008;
      state.userDragPitch = Math.max(-0.55, Math.min(0.55, state.dragRotX + dy * 0.005));
    } else {
      var now = performance.now();
      if (now - state.lastHoverCheck > 45) {
        state.lastHoverCheck = now;
        _vec2.set(nx, ny);
        state.raycaster.setFromCamera(_vec2, state.camera);
        var hits = state.raycaster.intersectObjects(state.raycastList, true);
        canvas.style.cursor = hits.length > 0 ? 'pointer' : 'grab';
      }
    }
  }

  function onPointerDown(event) {
    if (event.button !== 0 || state.activePointerId !== null) return;
    var canvas = state.domEl;
    state.activePointerId = event.pointerId;
    if (canvas && canvas.setPointerCapture && event.pointerId !== undefined) {
      try {
        canvas.setPointerCapture(event.pointerId);
      } catch (e) {
        /* noop */
      }
    }
    state.isDragging = true;
    state.dragMoved = false;
    state.dragStartX = event.clientX;
    state.dragStartY = event.clientY;
    state.dragRotY = state.userDragYaw;
    state.dragRotX = state.userDragPitch;
    requestFrame();
  }

  function onPointerUp(event) {
    if (state.activePointerId !== null && event.pointerId !== state.activePointerId) return;
    state.activePointerId = null;
    if (!state.isDragging) return;
    state.isDragging = false;
    if (state.dragMoved) return;
    var canvas = state.domEl;
    if (!canvas) return;
    var rect = canvas.getBoundingClientRect();
    if (
      event.clientX < rect.left ||
      event.clientX > rect.right ||
      event.clientY < rect.top ||
      event.clientY > rect.bottom
    )
      return;
    _vec2.set(
      Math.max(-1, Math.min(1, ((event.clientX - rect.left) / rect.width) * 2 - 1)),
      Math.max(-1, Math.min(1, -((event.clientY - rect.top) / rect.height) * 2 + 1)),
    );
    state.raycaster.setFromCamera(_vec2, state.camera);
    var hits = state.raycaster.intersectObjects(state.raycastList, true);
    if (!hits.length) return;
    var obj = hits[0].object;
    while (obj && !obj.userData.requestId) obj = obj.parent;
    if (!obj) return;
    var clickedId = obj.userData.requestId;
    state.userDragYaw = 0;
    state.userDragPitch = 0;
    activateSlide(clickedId);
    if (typeof openViewModal === 'function') openViewModal(Number(clickedId));
  }

  function onPointerCancel(event) {
    if (state.activePointerId !== null && event.pointerId !== state.activePointerId) return;
    state.activePointerId = null;
    state.isDragging = false;
    state.dragMoved = false;
  }

  function onKeyDown(event) {
    if (event.defaultPrevented) return;
    var tag = String((event.target && event.target.tagName) || '').toLowerCase();
    if (tag === 'input' || tag === 'textarea' || tag === 'select') return;
    var viewOpen = document.getElementById('modal-view');
    if (viewOpen && viewOpen.style.display === 'flex') {
      if (event.key === 'ArrowLeft' && window.viewShiftPurchase) window.viewShiftPurchase(-1);
      if (event.key === 'ArrowRight' && window.viewShiftPurchase) window.viewShiftPurchase(1);
      return;
    }
    if (document.body.classList.contains('nova-table-view')) return;
    var target = event.target;
    if (target && target.closest && target.closest('#nova-dock')) return;
    if (document.body.classList.contains('modal-open')) return;
    if (event.key === 'ArrowLeft') step(-1);
    if (event.key === 'ArrowRight') step(1);
  }

  function bindPointer(canvas) {
    listen(canvas, 'pointermove', onPointerMove);
    listen(canvas, 'pointerdown', onPointerDown);
    listen(window, 'pointerup', onPointerUp);
    listen(canvas, 'pointercancel', onPointerCancel);
    listen(document, 'keydown', onKeyDown);
    listen(canvas, 'webglcontextlost', function (e) {
      e.preventDefault();
      pause();
    });
    listen(canvas, 'webglcontextrestored', function () {
      if (state.cassetteMap) {
        state.cassetteMap.forEach(function (c) {
          c.screenTex.needsUpdate = true;
        });
      }
      if (state.shared) {
        if (state.shared.markingTex) state.shared.markingTex.needsUpdate = true;
        if (state.shared.cscTex) state.shared.cscTex.needsUpdate = true;
      }
      resume();
    });
    listen(canvas, 'pointerleave', function () {
      state.pointer.x = 0;
      state.pointer.y = 0;
    });
  }

  // ── Анимация ─────────────────────────────────────────

  function afterDraw(cb) {
    var gl = state.renderer.getContext();
    if (!gl || !gl.fenceSync) {
      state.timeoutId = window.setTimeout(cb, 80);
      return;
    }
    var sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    state.fenceSync = sync;
    gl.flush();
    var poll = function () {
      if (state.disposed) {
        if (sync) gl.deleteSync(sync);
        state.fenceSync = null;
        return;
      }
      var status = sync ? gl.getSyncParameter(sync, gl.SYNC_STATUS) : gl.SIGNALED;
      if (status === gl.UNSIGNALED) {
        state.timeoutId = window.setTimeout(poll, 5);
      } else {
        if (sync) gl.deleteSync(sync);
        state.fenceSync = null;
        state.timeoutId = window.setTimeout(cb, 80);
      }
    };
    state.timeoutId = window.setTimeout(poll, 5);
  }

  function requestFrame() {
    state.idle = false;
    scheduleNext();
  }

  function scheduleScreenRefresh() {
    clearTimeout(state.screenRefreshTimer);
    state.screenRefreshTimer = setTimeout(function () {
      if (state.disposed) return;
      requestFrame();
    }, 60000);
  }

  function scheduleNext() {
    if (state.disposed || state.scheduled || state.idle) return;
    if (state.paused || document.hidden) return;
    state.scheduled = true;
    if (state.software) afterDraw(tick);
    else state.frameId = requestAnimationFrame(tick);
  }

  function stepUserMotion(delta, damp14) {
    if (!state.isDragging && state.spinVelocity <= 0.01) {
      state.userDragYaw += (0 - state.userDragYaw) * damp14;
    }
    if (!state.isDragging) {
      state.userDragPitch += (0 - state.userDragPitch) * damp14;
    }
    if (state.spinVelocity > 0.01) {
      var spinStep = Math.min(state.spinVelocity, delta * 9.5);
      state.spinYaw += spinStep;
      state.spinVelocity -= spinStep;
    } else if (state.spinYaw !== 0) {
      state.spinYaw = 0;
    }
  }

  function tick() {
    state.scheduled = false;
    state.idle = false;
    if (state.disposed) return;
    if (state.paused || document.hidden) return;

    var delta = Math.min(state.clock.getDelta(), 0.08);
    var elapsed = state.clock.getElapsedTime();

    if (state.dataVersion !== state.syncedVersion) syncSceneData();

    var reduced = state.reducedMotion;
    var damp75 = dampFactor(delta, 7.5, reduced);
    var damp8 = dampFactor(delta, 8, reduced);
    var damp5 = dampFactor(delta, 5, reduced);
    var damp4 = dampFactor(delta, 4, reduced);
    var damp14 = dampFactor(delta, 14, reduced);

    state.pointerSmooth.x += (state.pointer.x - state.pointerSmooth.x) * damp5;
    state.pointerSmooth.y += (state.pointer.y - state.pointerSmooth.y) * damp5;

    stepUserMotion(delta, damp14);

    if (elapsed - state.lastScreenRefresh > 60) {
      state.lastScreenRefresh = elapsed;
      var refreshSlide = activeSlide();
      var refreshId = refreshSlide ? String(refreshSlide.dataset.id) : '';
      var refreshCassette = state.cassetteMap ? state.cassetteMap.get(refreshId) : null;
      var refreshItem = state.itemMap ? state.itemMap[refreshId] : null;
      if (refreshCassette && refreshItem)
        updateScreen(refreshCassette, refreshItem, screenIntentFor(refreshId));
    }

    var currentActiveId = activeId();
    if (currentActiveId !== state.lastActiveId) {
      var previousActiveId = state.lastActiveId;
      state.lastActiveId = currentActiveId;
      state.intentKey = '';
      resetScreenIntents(previousActiveId, currentActiveId);
      updateStageMeta();
      renderDock();
      if (window.NovaApp) window.NovaApp.updateMetrics();
    }

    var list = state.entries;
    var activeIdx = 0;
    for (var i = 0; i < list.length; i += 1) {
      if (list[i].id === currentActiveId) {
        activeIdx = i;
        break;
      }
    }

    var moving = false;
    state.raycastList = [];
    for (var idx = 0; idx < list.length; idx += 1) {
      var entry = list[idx];
      var cassette = state.cassetteMap.get(entry.id);
      if (!cassette) continue;
      var offset = idx - activeIdx;
      if (offset > list.length / 2) offset -= list.length;
      if (offset < -list.length / 2) offset += list.length;
      var absOffset = Math.abs(offset);
      cassette.group.visible = absOffset <= VISIBLE_RANGE;
      if (!cassette.group.visible) continue;
      state.raycastList.push(cassette.group);

      var arch = Math.min(1, absOffset);
      var archSmooth = arch * arch * (3 - 2 * arch);
      var targetX = offset * 3.16;
      var targetY = 0.04;
      var targetZ = 0.72 - archSmooth * 1.05 - Math.pow(Math.max(0, absOffset - 0.35), 1.15) * 0.88;
      var targetScale = Math.max(0.5, 1.12 - archSmooth * 0.3);
      var sideSign = offset === 0 ? 1 : offset > 0 ? 1 : -1;
      var sideRotY = Math.max(-0.78, Math.min(0.78, offset * -0.22 - 0.05 * sideSign));
      var targetRotY = sideRotY * archSmooth;

      var dx = targetX - cassette.currentX;
      var dy = targetY - cassette.currentY;
      var dz = targetZ - cassette.currentZ;
      var dScale = targetScale - cassette.currentScale;
      var dRot = targetRotY - cassette.currentRotY;
      if (
        Math.abs(dx) > 0.002 ||
        Math.abs(dy) > 0.002 ||
        Math.abs(dz) > 0.002 ||
        Math.abs(dScale) > 0.002 ||
        Math.abs(dRot) > 0.002
      )
        moving = true;

      cassette.currentX += dx * damp75;
      cassette.currentY += dy * damp75;
      cassette.currentZ += dz * damp75;
      cassette.currentScale += dScale * damp75;
      cassette.currentRotY += dRot * damp8;

      cassette.group.position.set(cassette.currentX, cassette.currentY, cassette.currentZ);
      cassette.group.scale.setScalar(cassette.currentScale);
      cassette.group.rotation.y =
        cassette.currentRotY + (offset === 0 ? state.userDragYaw + state.spinYaw : 0);
      cassette.group.rotation.x = offset === 0 ? state.userDragPitch : 0;
      cassette.group.rotation.z = 0;

      _tmpColor.copy(offset === 0 ? cassette.targetColor : cassette.dimColor);
      if (
        Math.abs(cassette.bodyMat.color.r - _tmpColor.r) +
          Math.abs(cassette.bodyMat.color.g - _tmpColor.g) +
          Math.abs(cassette.bodyMat.color.b - _tmpColor.b) >
        0.002
      )
        moving = true;
      cassette.bodyMat.color.lerp(_tmpColor, damp8);
    }

    var cameraX = reduced ? 0 : state.pointerSmooth.x * 0.28;
    var cameraY = 1.56 - (reduced ? 0 : state.pointerSmooth.y * 0.12);
    if (
      Math.abs(cameraX - state.camera.position.x) > 0.002 ||
      Math.abs(cameraY - state.camera.position.y) > 0.002
    )
      moving = true;
    state.camera.position.x += (cameraX - state.camera.position.x) * damp4;
    state.camera.position.y += (cameraY - state.camera.position.y) * damp4;
    state.camera.lookAt(0, -0.12, 0);

    if (
      Math.abs(state.pointer.x - state.pointerSmooth.x) > 0.002 ||
      Math.abs(state.pointer.y - state.pointerSmooth.y) > 0.002 ||
      state.spinVelocity > 0.01 ||
      Math.abs(state.spinYaw) > 0.002 ||
      Math.abs(state.userDragYaw) > 0.002 ||
      Math.abs(state.userDragPitch) > 0.002
    )
      moving = true;

    if (state.activeShadow) state.activeShadow.visible = list.length > 0;

    state.renderer.render(state.scene, state.camera);
    if (!moving) {
      state.idle = true;
      scheduleScreenRefresh();
      return;
    }
    scheduleNext();
  }

  function releaseFence() {
    if (!state.fenceSync) return;
    try {
      var gl = state.renderer && state.renderer.getContext();
      if (gl) gl.deleteSync(state.fenceSync);
    } catch (e) {
      /* noop */
    }
    state.fenceSync = null;
  }

  function pause() {
    state.paused = true;
    state.idle = true;
    cancelAnimationFrame(state.frameId);
    clearTimeout(state.timeoutId);
    clearTimeout(state.screenRefreshTimer);
    state.screenRefreshTimer = null;
    releaseFence();
    state.scheduled = false;
  }

  function resume() {
    if (state.disposed || !state.available) return;
    state.paused = false;
    if (state.clock) state.clock.getDelta();
    requestFrame();
  }

  function bindVisibility() {
    listen(document, 'visibilitychange', function () {
      if (document.hidden) pause();
      else resume();
    });
    if (typeof IntersectionObserver !== 'undefined' && state.viewportEl) {
      state.intersectionObserver = new IntersectionObserver(
        function (entries) {
          if (entries[0] && entries[0].isIntersecting) resume();
          else pause();
        },
        { threshold: 0 },
      );
      state.intersectionObserver.observe(state.viewportEl);
    }
  }

  // ── Инициализация ────────────────────────────────────

  function showFallback() {
    var wrap = document.getElementById('nova-scene');
    if (!wrap) return;
    var panel = wrap.querySelector('.webgl-fallback');
    if (panel) panel.classList.add('is-visible');
    var canvas = document.getElementById('cubes-canvas');
    if (canvas) canvas.style.display = 'none';
    document.body.classList.remove('nova-3d-on');
  }

  function bindReducedMotion() {
    if (!window.matchMedia) return;
    var mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    state.reducedMotion = mq.matches;
    if (mq.addEventListener) {
      listen(mq, 'change', function (event) {
        state.reducedMotion = event.matches;
        requestFrame();
      });
    }
  }

  function bindDataObserver() {
    var container = document.getElementById('app-container');
    if (!container || typeof MutationObserver === 'undefined') return;
    state.mutationObserver = new MutationObserver(function () {
      state.dataVersion += 1;
      requestFrame();
    });
    state.mutationObserver.observe(container, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ['class'],
    });
  }

  function bindFontsRefresh() {
    if (!document.fonts || !document.fonts.ready) return;
    document.fonts.ready.then(function () {
      if (state.disposed || !state.cassetteMap) return;
      state.cassetteMap.forEach(function (c) {
        var item = state.itemMap ? state.itemMap[c.id] : null;
        if (!item) return;
        drawScreenCanvas(c.screenCanvas, item, screenIntentFor(c.id));
        c.screenTex.needsUpdate = true;
      });
      if (state.shared) {
        if (state.shared.markingTex) state.shared.markingTex.needsUpdate = true;
        if (state.shared.cscTex) state.shared.cscTex.needsUpdate = true;
      }
      requestFrame();
    });
  }

  function init() {
    if (state.ready && !state.disposed) return;
    state.ready = true;
    state.disposed = false;
    state.available = false;
    state.paused = false;
    state.scheduled = false;
    state.idle = false;
    state.syncedVersion = -1;
    state.lastActiveId = '';
    state.intentKey = '';
    state.lastStageCode = null;
    state.spinVelocity = 0;
    state.spinYaw = 0;
    state.userDragYaw = 0;
    state.userDragPitch = 0;
    state.pointer.x = 0;
    state.pointer.y = 0;
    state.pointerSmooth.x = 0;
    state.pointerSmooth.y = 0;
    state.isDragging = false;
    state.activePointerId = null;
    state.raycastList = [];
    state.lastScreenRefresh = 0;
    state.reducedMotion = prefersReducedMotion();

    var wrap = document.getElementById('nova-scene');
    var canvas = document.getElementById('cubes-canvas');
    if (!canvas && wrap) {
      canvas = document.createElement('canvas');
      canvas.id = 'cubes-canvas';
      canvas.className = 'stage-canvas';
      canvas.setAttribute('aria-label', '3D-карусель закупок');
      wrap.insertBefore(canvas, wrap.firstChild);
    }
    if (!canvas || typeof THREE === 'undefined') {
      state.ready = false;
      showFallback();
      return;
    }
    var isSoftwareGl = detectSoftwareGl();
    state.software = isSoftwareGl;
    state.quality = detectQuality(isSoftwareGl);
    state.config = QUALITY[state.quality];
    var q = state.config;
    try {
      var renderer = new THREE.WebGLRenderer({
        canvas: canvas,
        antialias: q.antialias,
        alpha: true,
        powerPreference: 'high-performance',
      });
      state.renderer = renderer;
      canvas.setAttribute('role', 'img');
      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, q.pixelRatio));
      renderer.outputColorSpace = THREE.SRGBColorSpace;
      renderer.toneMapping = THREE.ACESFilmicToneMapping;
      renderer.toneMappingExposure = 1.05;
      renderer.shadowMap.enabled = q.shadows;
      renderer.shadowMap.type = THREE.PCFSoftShadowMap;
      renderer.setClearColor(0x000000, 0);

      var scene = new THREE.Scene();
      state.scene = scene;

      var pmrem = new THREE.PMREMGenerator(renderer);
      state.envTex = pmrem.fromScene(new THREE.RoomEnvironment(renderer), 0.04).texture;
      scene.environment = state.envTex;
      pmrem.dispose();

      var camera = new THREE.PerspectiveCamera(30, 1, 0.1, 80);
      camera.position.set(0, 1.56, 6.45);
      camera.lookAt(0, -0.12, 0);
      state.camera = camera;

      scene.add(new THREE.HemisphereLight(0xfffaf5, 0xc2bab2, 0.55));
      var keyLight = new THREE.DirectionalLight(0xfff5ea, 1.4);
      keyLight.position.set(-3.4, 6.2, 5.4);
      if (q.shadows) {
        keyLight.castShadow = true;
        keyLight.shadow.mapSize.set(1024, 1024);
        keyLight.shadow.camera.near = 0.5;
        keyLight.shadow.camera.far = 26;
        keyLight.shadow.camera.left = -9;
        keyLight.shadow.camera.right = 9;
        keyLight.shadow.camera.top = 8;
        keyLight.shadow.camera.bottom = -8;
        keyLight.shadow.radius = 5;
        keyLight.shadow.bias = -0.0005;
      }
      scene.add(keyLight);
      state.keyLight = keyLight;
      var fillLight = new THREE.DirectionalLight(0xfff0e2, 0.25);
      fillLight.position.set(3.5, 3.2, 3.8);
      scene.add(fillLight);
      var rimLight = new THREE.DirectionalLight(0xedf4ff, 0.8);
      rimLight.position.set(4.8, 3.0, -4.0);
      scene.add(rimLight);

      buildShared(renderer);
      loadPalletLogo();

      var ground = new THREE.Mesh(
        new THREE.PlaneGeometry(24, 12),
        new THREE.ShadowMaterial({ opacity: 0.14 }),
      );
      ground.rotation.x = -Math.PI / 2;
      ground.position.y = -1.01;
      ground.receiveShadow = q.shadows;
      scene.add(ground);
      state.ground = ground;

      var activeShadow = new THREE.Mesh(state.shared.shadowPlaneGeo, state.shared.shadowMat);
      activeShadow.position.set(0, -1.002, 0.72);
      activeShadow.scale.set(1.14, 1.14, 1.14);
      scene.add(activeShadow);
      state.activeShadow = activeShadow;

      state.cassetteMap = new Map();
      state.raycaster = new THREE.Raycaster();
      state.clock = new THREE.Clock();
      state.domEl = canvas;
      state.viewportEl = wrap;
      state.available = true;
      document.body.classList.add('nova-3d-on');

      resize();
      listen(window, 'resize', resize);
      if (typeof ResizeObserver !== 'undefined') {
        state.resizeObserver = new ResizeObserver(resize);
        state.resizeObserver.observe(wrap);
      }

      bindPointer(canvas);
      bindVisibility();
      bindReducedMotion();
      bindDataObserver();
      bindFontsRefresh();
      syncSceneData();
      updateStageMeta();
      renderDock();

      if (q.shadows) renderer.compile(scene, camera);
      state.idle = false;
      scheduleNext();
    } catch (e) {
      console.warn('3D-сцена недоступна:', e);
      dispose();
      showFallback();
    }
  }

  // ── Освобождение ресурсов ──────────────────────────────

  function dispose() {
    state.disposed = true;
    state.ready = false;
    state.available = false;
    state.paused = true;
    state.idle = true;
    cancelAnimationFrame(state.frameId);
    clearTimeout(state.timeoutId);
    clearTimeout(state.hintTimer);
    clearTimeout(state.screenRefreshTimer);
    state.screenRefreshTimer = null;
    releaseFence();
    state.scheduled = false;
    unlistenAll();
    if (state.mutationObserver) {
      state.mutationObserver.disconnect();
      state.mutationObserver = null;
    }
    if (state.resizeObserver) {
      state.resizeObserver.disconnect();
      state.resizeObserver = null;
    }
    if (state.intersectionObserver) {
      state.intersectionObserver.disconnect();
      state.intersectionObserver = null;
    }
    if (state.cassetteMap) {
      state.cassetteMap.forEach(function (c) {
        c.screenMat.dispose();
        c.screenTex.dispose();
        c.bodyMat.dispose();
      });
      state.cassetteMap.clear();
      state.cassetteMap = null;
    }
    if (state.shared) {
      [
        'containerBodyGeo',
        'containerRibGeo',
        'containerCastingGeo',
        'containerDoorGeo',
        'markingGeo',
        'cscGeo',
        'bezelGeo',
        'screenGeo',
        'screwGeo',
        'shadowPlaneGeo',
        'logoGeo',
      ].forEach(function (k) {
        if (state.shared[k] && state.shared[k].dispose) state.shared[k].dispose();
      });
      [
        'castingMat',
        'doorMat',
        'markingMat',
        'markingTex',
        'cscMat',
        'cscTex',
        'bezelMat',
        'screwMat',
        'shadowMat',
        'shadowTex',
        'logoMat',
        'logoTexture',
      ].forEach(function (k) {
        if (state.shared[k] && state.shared[k].dispose) state.shared[k].dispose();
      });
      state.shared = null;
    }
    if (state.ground) {
      if (state.ground.geometry) state.ground.geometry.dispose();
      if (state.ground.material) state.ground.material.dispose();
      state.ground = null;
    }
    state.activeShadow = null;
    if (state.keyLight) {
      if (state.keyLight.shadow && state.keyLight.shadow.map) {
        state.keyLight.shadow.map.dispose();
        state.keyLight.shadow.map = null;
      }
      state.keyLight = null;
    }
    if (state.envTex) {
      state.envTex.dispose();
      state.envTex = null;
    }
    if (state.renderer) {
      state.renderer.dispose();
      try {
        if (state.renderer.forceContextLoss) state.renderer.forceContextLoss();
      } catch (e) {
        /* noop */
      }
      state.renderer = null;
    }
    state.scene = null;
    state.camera = null;
    state.clock = null;
    state.domEl = null;
    state.viewportEl = null;
    state.itemMap = null;
    state.cassetteList = [];
    state.entries = [];
    state.raycastList = [];
    state.intentKey = '';
    state.lastActiveId = '';
    state.lastStageCode = null;
    state.spinVelocity = 0;
    state.spinYaw = 0;
    state.isDragging = false;
    state.activePointerId = null;
    var canvas = document.getElementById('cubes-canvas');
    if (canvas) canvas.remove();
  }

  // ── Публичный API ───────────────────────────────────

  function filterByStage(code) {
    novaStageFilter = code || '';
    if (window.resetTablePage) window.resetTablePage();
    document.querySelectorAll('.stage-swatch').forEach(function (dot) {
      dot.classList.toggle('is-active', dot.dataset.stage === novaStageFilter);
    });
    var chip = document.getElementById('nova-filter-chip');
    if (chip) chip.hidden = !novaStageFilter;
    if (typeof render === 'function') render();
  }

  function toggleStageLegend() {
    if (window.NovaApp && window.NovaApp.toggleStageLegend) window.NovaApp.toggleStageLegend();
  }

  window.NovaScene3D = {
    init: init,
    dispose: dispose,
    resize: resize,
    sync: function () {
      state.dataVersion += 1;
      requestFrame();
    },
    filterByStage: filterByStage,
    step: step,
    spin: spinActive,
    setScreenIntent: setScreenIntent,
    toggleStageLegend: toggleStageLegend,
    state: state,
  };

  window.filterByStage = filterByStage;
  window.novaStep = step;

  if (document.readyState === 'complete') {
    init();
  } else {
    document.addEventListener('DOMContentLoaded', init);
  }
})();
