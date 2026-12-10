/* global THREE */
/* ============================================================
   scene3d.js — 3D-карусель секторных кассет СМКА® с OLED-экраном.
   Реализация ТЗ в стеке проекта: vanilla JS + Three.js + CSS
   (без React/Tailwind, чтобы сохранить сборку в один index.html).

   - ровно 5 видимых кассет (VISIBLE_RANGE = 2);
   - трапециевидный корпус, 6 ячеек, гофрированная насадка, шильдики;
   - фронтальный OLED 1024×640 с двухбуферным кроссфейдом;
   - ховер-интенты кнопок дока меняют баннер и LED-бар;
   - качество адаптируется под слабое железо.
   ============================================================ */

(function () {
  'use strict';

  var SOFTWARE_RE = /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i;
  var VISIBLE_RANGE = 2;

  var CASSETTE = {
    W_FRONT: 2.1,
    W_BACK: 1.12,
    D: 1.7,
    H: 1.48,
    Y_MIN: -0.76,
    Y_MAX: 0.72,
  };
  var SIDE_WALL_ANGLE = Math.atan2((CASSETTE.W_FRONT - CASSETTE.W_BACK) / 2, CASSETTE.D);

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
      packingLayers: 1,
      packing: false,
      screws: false,
    },
    low: {
      pixelRatio: 1.5,
      shadows: false,
      antialias: false,
      screenW: 768,
      aniso: 2,
      packingLayers: 2,
      packing: true,
      screws: true,
    },
    high: {
      pixelRatio: 2,
      shadows: true,
      antialias: true,
      screenW: 1024,
      aniso: 8,
      packingLayers: 3,
      packing: true,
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
    lastHoverCheck: 0,
    intentKey: '',
    hintTimer: 0,
    lastStageCode: null,
    lastActiveId: '',
    cassetteMap: null,
    pedestal: null,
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
  var _intentColor = new THREE.Color();

  function detectQuality(software) {
    if (software) return 'software';
    var cores = navigator.hardwareConcurrency || 8;
    var memory = navigator.deviceMemory || 8;
    var mobile = window.matchMedia && window.matchMedia('(max-width: 767px)').matches;
    if (cores <= 4 || memory <= 4 || mobile) return 'low';
    return 'high';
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

  function widthAt(z) {
    var t = (z + CASSETTE.D / 2) / CASSETTE.D;
    return CASSETTE.W_BACK + (CASSETTE.W_FRONT - CASSETTE.W_BACK) * t;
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
      typeof getDeadlineDisplay === 'function' ? getDeadlineDisplay(rawDeadline) : '—';
    var overdue =
      window.NovaData && window.NovaData.isPurchaseOverdue
        ? window.NovaData.isPurchaseOverdue(item)
        : rawDeadline && new Date(rawDeadline).getTime() < Date.now();
    ctx.textAlign = 'right';
    ctx.fillStyle = '#94a3b8';
    ctx.font = '500 22px ' + mono;
    ctx.fillText(overdue ? 'ПРОСРОЧЕНО' : 'СРОК ДО', w - 52, 492);
    ctx.fillStyle = overdue ? '#ff6b6b' : '#ffffff';
    ctx.font = '500 34px ' + mono;
    ctx.fillText(deadlineText, w - 52, 534);
    ctx.textAlign = 'left';

    ctx.textAlign = 'right';
    ctx.fillStyle = '#94a3b8';
    ctx.font = '500 22px ' + mono;
    ctx.fillText(overdue ? 'ПРОСРОЧЕНО' : 'СРОК ДО', w - 52, 474);
    ctx.fillStyle = overdue ? '#ff6b6b' : '#ffffff';
    ctx.font = '500 34px ' + mono;
    ctx.fillText(deadlineText, w - 52, 512);
    ctx.textAlign = 'left';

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

  function createCassetteShellGeometry() {
    var wall = 0.06;
    var shape = new THREE.Shape();
    shape.moveTo(-CASSETTE.W_BACK / 2, -CASSETTE.D / 2);
    shape.lineTo(CASSETTE.W_BACK / 2, -CASSETTE.D / 2);
    shape.lineTo(CASSETTE.W_FRONT / 2, CASSETTE.D / 2);
    shape.lineTo(-CASSETTE.W_FRONT / 2, CASSETTE.D / 2);
    shape.closePath();
    var hole = new THREE.Path();
    hole.moveTo(-(CASSETTE.W_BACK / 2 - wall), -(CASSETTE.D / 2 - wall));
    hole.lineTo(CASSETTE.W_BACK / 2 - wall, -(CASSETTE.D / 2 - wall));
    hole.lineTo(CASSETTE.W_FRONT / 2 - wall, CASSETTE.D / 2 - wall);
    hole.lineTo(-(CASSETTE.W_FRONT / 2 - wall), CASSETTE.D / 2 - wall);
    hole.closePath();
    shape.holes.push(hole);
    var geo = new THREE.ExtrudeGeometry(shape, {
      depth: CASSETTE.H,
      bevelEnabled: true,
      bevelThickness: 0.02,
      bevelSize: 0.015,
      bevelSegments: 3,
      steps: 1,
      curveSegments: 1,
    });
    geo.rotateX(Math.PI / 2);
    geo.translate(0, CASSETTE.Y_MIN + CASSETTE.H, 0);
    geo.computeVertexNormals();
    return geo;
  }

  function createCassetteBottomGeometry() {
    var wall = 0.06;
    var shape = new THREE.Shape();
    shape.moveTo(-(CASSETTE.W_FRONT / 2 - wall), -CASSETTE.D / 2);
    shape.lineTo(CASSETTE.W_FRONT / 2 - wall, -CASSETTE.D / 2);
    shape.lineTo(CASSETTE.W_BACK / 2 - wall, CASSETTE.D / 2);
    shape.lineTo(-(CASSETTE.W_BACK / 2 - wall), CASSETTE.D / 2);
    shape.closePath();
    var geo = new THREE.ShapeGeometry(shape);
    geo.rotateX(-Math.PI / 2);
    geo.translate(0, CASSETTE.Y_MIN + 0.012, 0);
    geo.computeVertexNormals();
    return geo;
  }

  function buildPackingGeometry() {
    var positions = [];
    var uvs = [];
    var indices = [];
    var vertex = 0;
    var amp = 0.034;
    var steps = 12;
    var yBottom = -0.32;
    var yTop = 0.65;
    var sheetGap = 0.075;

    function addSheet(x0, z0, span, alongX) {
      var base = vertex;
      for (var i = 0; i <= steps; i += 1) {
        var u = i / steps;
        var wave = (i % 2 === 0 ? 1 : -1) * amp;
        if (alongX) {
          var x = x0 + u * span;
          positions.push(x, yBottom, z0 + wave, x, yTop, z0 + wave);
        } else {
          var z = z0 + u * span;
          positions.push(x0 + wave, yBottom, z, x0 + wave, yTop, z);
        }
        uvs.push(u, 0, u, 1);
        vertex += 2;
      }
      for (var k = 0; k < steps; k += 1) {
        var a = base + k * 2;
        indices.push(a, a + 2, a + 1, a + 1, a + 2, a + 3);
      }
    }

    var wall = 0.06;
    var sectionZ = [-0.535, 0, 0.535];
    var sectionD = [0.49, 0.54, 0.49];
    sectionZ.forEach(function (cz, si) {
      var innerHalf = widthAt(cz) / 2 - wall;
      [-1, 1].forEach(function (side) {
        var cx = side * (innerHalf / 2);
        var cellW = innerHalf - 0.05;
        var cellD = sectionD[si] - 0.06;
        var sheets = Math.max(2, Math.floor(cellD / sheetGap));
        for (var n = 0; n < sheets; n += 1) {
          var frac = (n + 0.5) / sheets - 0.5;
          if (n % 2 === 0) addSheet(cx - cellW / 2, cz + frac * cellD, cellW, true);
          else addSheet(cx + frac * cellW, cz - cellD / 2, cellD, false);
        }
      });
    });

    var geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    geo.setIndex(indices);
    geo.computeVertexNormals();
    return geo;
  }

  function makeLabelTexture(text, bg, fg) {
    var canvas = document.createElement('canvas');
    canvas.width = 256;
    canvas.height = 96;
    var ctx = canvas.getContext('2d');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, 256, 96);
    ctx.strokeStyle = fg;
    ctx.lineWidth = 5;
    ctx.strokeRect(8, 8, 240, 80);
    ctx.fillStyle = fg;
    ctx.font = '700 40px "IBM Plex Mono", monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(text, 128, 50);
    var tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  }

  function createContactShadowTexture() {
    var canvas = document.createElement('canvas');
    canvas.width = 256;
    canvas.height = 256;
    var ctx = canvas.getContext('2d');
    var grad = ctx.createRadialGradient(128, 128, 10, 128, 128, 126);
    grad.addColorStop(0, 'rgba(10, 10, 10, 0.58)');
    grad.addColorStop(0.55, 'rgba(10, 10, 10, 0.22)');
    grad.addColorStop(1, 'rgba(10, 10, 10, 0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 256, 256);
    var tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  }

  function buildShared(renderer) {
    if (state.shared) return;
    var q = state.config;
    var maxAnisotropy = Math.min(q.aniso, renderer.capabilities.getMaxAnisotropy() || 1);
    var packingGeo = buildPackingGeometry();
    var shadowTex = createContactShadowTexture();
    var labelTex = makeLabelTexture('СМКА®', '#15469e', '#ffffff');
    state.shared = {
      maxAnisotropy: maxAnisotropy,
      bodyGeo: createCassetteShellGeometry(),
      bottomGeo: createCassetteBottomGeometry(),
      packingGeo: packingGeo,
      shadowTex: shadowTex,
      labelTex: labelTex,
      packingMat: new THREE.MeshStandardMaterial({
        color: 0xd0d6de,
        roughness: 0.3,
        metalness: 0.86,
        side: THREE.DoubleSide,
      }),
      stainlessMat: new THREE.MeshStandardMaterial({
        color: 0xc5cbd3,
        roughness: 0.27,
        metalness: 0.82,
      }),
      labelMat: new THREE.MeshBasicMaterial({ map: labelTex, transparent: false }),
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
      pedestalMat: new THREE.MeshStandardMaterial({
        color: 0x262524,
        roughness: 0.72,
        metalness: 0.2,
      }),
      bezelGeo: new THREE.RoundedBoxGeometry(1.66, 1.04, 0.065, 3, 0.04),
      ledGeo: new THREE.RoundedBoxGeometry(1.56, 0.036, 0.04, 2, 0.015),
      screenGeo: new THREE.PlaneGeometry(1.56, 0.96),
      screwGeo: new THREE.CylinderGeometry(0.018, 0.018, 0.012, 10),
      shadowPlaneGeo: (function () {
        var g = new THREE.PlaneGeometry(3.2, 3.2);
        g.rotateX(-Math.PI / 2);
        return g;
      })(),
      pedestalGeo: new THREE.RoundedBoxGeometry(2.08, 0.14, 1.62, 4, 0.05),
    };
    state.shared.stainlessMat.envMapIntensity = 1.05;
  }

  function requestSignature(item) {
    return [
      item.id,
      item.stageId,
      calculateTotalAmount(item),
      item[actualFields.section],
      item[actualFields.direction],
      item[actualFields.deadlineZakup],
      item[actualFields.shortDesc],
      item[actualFields.fileInvoice],
    ].join('|');
  }

  function syncCassettes() {
    var next = Object.create(null);
    state.entries.forEach(function (entry) {
      next[entry.id] = true;
    });

    state.cassetteMap.forEach(function (cassette, id) {
      if (next[id]) return;
      state.scene.remove(cassette.group);
      var sharedGeos = state.shared
        ? [
            state.shared.bodyGeo,
            state.shared.packingGeo,
            state.shared.bezelGeo,
            state.shared.ledGeo,
            state.shared.screenGeo,
            state.shared.screwGeo,
            state.shared.shadowPlaneGeo,
            state.shared.logoGeo,
          ]
        : [];
      cassette.group.traverse(function (child) {
        if (child.geometry && sharedGeos.indexOf(child.geometry) === -1) {
          child.geometry.dispose();
        }
        if (child.material && child.material !== state.shared.packingMat) {
          if (
            child.material !== state.shared.stainlessMat &&
            child.material !== state.shared.labelMat &&
            child.material !== state.shared.bezelMat &&
            child.material !== state.shared.screwMat &&
            child.material !== state.shared.shadowMat &&
            child.material !== state.shared.pedestalMat
          ) {
            if (child.material.uniforms) {
              if (child.material.uniforms.map.value) child.material.uniforms.map.value.dispose();
              if (child.material.uniforms.uPrevMap.value)
                child.material.uniforms.uPrevMap.value.dispose();
            } else if (child.material.map) {
              child.material.map.dispose();
            }
            child.material.dispose();
          }
        }
      });
      state.cassetteMap.delete(id);
    });

    state.entries.forEach(function (entry) {
      var item = entry.item;
      var meta = window.NovaData ? window.NovaData.getNovaStageMeta(item) : { color: '#B0B2B5' };
      var signature = requestSignature(item);
      var cassette = state.cassetteMap.get(entry.id);
      if (!cassette) {
        cassette = createCassette(entry.id, item, meta);
        state.cassetteMap.set(entry.id, cassette);
        state.scene.add(cassette.group);
      } else if (cassette.signature !== signature) {
        cassette.signature = signature;
        cassette.targetColor.set(meta.color);
        updateScreen(cassette, item, '');
        updateLed(cassette, item, '');
      }
    });

    state.cassetteList = [];
    state.cassetteMap.forEach(function (c) {
      state.cassetteList.push(c.group);
    });
  }

  function createCassette(id, item, meta) {
    var s = state.shared;
    var q = state.config;
    var group = new THREE.Group();
    group.userData.requestId = id;
    var stageColor = meta.color;

    var bodyMat = new THREE.MeshStandardMaterial({
      color: new THREE.Color(stageColor),
      roughness: 0.28,
      metalness: 0.36,
      envMapIntensity: 1.05,
      transparent: true,
      opacity: 1,
    });
    var body = new THREE.Mesh(s.bodyGeo, bodyMat);
    body.castShadow = q.shadows;
    body.receiveShadow = q.shadows;
    body.userData.requestId = id;
    group.add(body);

    // Дно кассеты
    var bottom = new THREE.Mesh(s.bottomGeo, bodyMat);
    bottom.receiveShadow = q.shadows;
    group.add(bottom);

    // Внутренние перегородки: центральная радиальная и две поперечные
    var central = new THREE.Mesh(new THREE.BoxGeometry(0.032, 1.45, 1.56), s.stainlessMat);
    central.position.set(0, -0.02, 0);
    group.add(central);
    [-0.28, 0.28].forEach(function (z) {
      var w = widthAt(z) - 0.14;
      var cross = new THREE.Mesh(new THREE.BoxGeometry(w, 1.45, 0.032), s.stainlessMat);
      cross.position.set(0, -0.02, z);
      group.add(cross);
    });

    // Гофрированная насадка: одна геометрия, строго внутри корпуса
    if (q.packing) {
      var packing = new THREE.Mesh(s.packingGeo, s.packingMat);
      group.add(packing);
    }

    // Шильдики СМКА® на наклонных стенках
    [1, -1].forEach(function (side) {
      var plate = new THREE.Mesh(new THREE.PlaneGeometry(0.42, 0.16), s.labelMat);
      var halfW = (CASSETTE.W_FRONT + CASSETTE.W_BACK) / 4;
      plate.position.set(side * (halfW + 0.02), 0.08, 0);
      plate.rotation.y = side * (Math.PI / 2 + SIDE_WALL_ANGLE);
      group.add(plate);
    });

    // OLED-панель
    var bezel = new THREE.Mesh(s.bezelGeo, s.bezelMat);
    bezel.position.set(0, 0.0, CASSETTE.D / 2 + 0.05);
    group.add(bezel);

    var ledMat = new THREE.MeshStandardMaterial({
      color: new THREE.Color(stageColor),
      emissive: new THREE.Color(stageColor),
      emissiveIntensity: 1.4,
      roughness: 0.3,
      metalness: 0.2,
    });
    var led = new THREE.Mesh(s.ledGeo, ledMat);
    led.position.set(0, 0.47, CASSETTE.D / 2 + 0.09);
    group.add(led);

    if (q.screws) {
      [-1, 1].forEach(function (sx) {
        [-1, 1].forEach(function (sy) {
          var screw = new THREE.Mesh(s.screwGeo, s.screwMat);
          screw.rotation.x = Math.PI / 2;
          screw.position.set(sx * 0.75, sy * 0.45, CASSETTE.D / 2 + 0.092);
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
    screen.position.set(0, 0.0, CASSETTE.D / 2 + 0.085);
    screen.userData.requestId = id;
    group.add(screen);

    attachTopLogo(group);

    return {
      id: id,
      group: group,
      bodyMat: bodyMat,
      screenMat: screenMat,
      screenTex: screenTex,
      screenCanvas: screenCanvas,
      ledMat: ledMat,
      targetColor: new THREE.Color(stageColor),
      dimColor: new THREE.Color(stageColor).multiplyScalar(0.45),
      signature: requestSignature(item),
      currentX: 0,
      currentY: 0,
      currentZ: 0,
      currentScale: 1,
      currentRotY: -0.22,
    };
  }

  function updateScreen(cassette, item, intentKey) {
    drawScreenCanvas(cassette.screenCanvas, item, intentKey);
    cassette.screenTex.needsUpdate = true;
  }

  function updateLed(cassette, item, intentKey) {
    var color = INTENT_COLORS[intentKey];
    if (!color && window.NovaData) color = window.NovaData.getNovaStageMeta(item).color;
    if (!color) color = '#B0B2B5';
    _intentColor.set(color);
    cassette.ledMat.color.copy(_intentColor);
    cassette.ledMat.emissive.copy(_intentColor);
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
    updateLed(cassette, item, intentKey);
  }

  // ── Оверлеи ────────────────────────────────────────────

  function updateStageMeta() {
    var active = activeSlide();
    var indexEl = document.getElementById('nova-stage-index');
    var hintEl = document.getElementById('nova-stage-hint');
    if (!indexEl) return;
    if (!active) {
      indexEl.textContent = '00 / 00';
      return;
    }
    var list = slides();
    var idx = Math.max(0, list.indexOf(active));
    var item = state.itemMap ? state.itemMap[String(active.dataset.id)] : null;
    var meta = item ? window.NovaData.getNovaStageMeta(item) : { code: 'ST-01', label: 'Стадия' };
    indexEl.textContent =
      String(idx + 1).padStart(2, '0') +
      ' / ' +
      String(Math.min(list.length, VISIBLE_RANGE * 2 + 1)).padStart(2, '0') +
      ' · ' +
      meta.label;
    if (hintEl && meta.code !== state.lastStageCode) {
      state.lastStageCode = meta.code;
      hintEl.textContent = meta.label;
      clearTimeout(state.hintTimer);
      state.hintTimer = setTimeout(function () {
        hintEl.textContent = 'Нажмите на кассету для деталей';
      }, 2600);
    }
  }

  function intentFor(btn) {
    var dock = btn.getAttribute('data-dock');
    if (dock === 'main') {
      if (btn.classList.contains('action-dock__btn--approve')) return 'approve';
      if (btn.classList.contains('action-dock__btn--rework')) return 'rework';
      if (btn.classList.contains('action-dock__btn--danger')) return 'reject';
      if (btn.classList.contains('action-dock__btn--stage')) return 'invoice';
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
      dock.innerHTML = '<span class="action-dock__empty">Нет закупок для действий</span>';
      return;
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
          window.NovaIcons.icon('circle-alert', 14, 'action-dock__icon action-dock__icon--rework') +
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
      '<button class="action-dock__btn action-dock__btn--compact" type="button" data-dock="spin" aria-label="Повернуть кассету на 360 градусов" title="Повернуть кассету на 360°">' +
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
  }

  function spinActive() {
    state.spinVelocity = Math.PI * 2;
  }

  // ── Камера / размеры ──────────────────────────────────

  function resize() {
    if (!state.renderer) return;
    var mount = state.viewportEl;
    if (!mount) return;
    var w = mount.clientWidth || window.innerWidth;
    var h = mount.clientHeight || 420;
    if (w <= 0 || h <= 0) return;
    state.width = w;
    state.height = h;
    state.camera.aspect = w / h;
    state.camera.position.z = computeCameraZ(w, h);
    state.camera.updateProjectionMatrix();

    var q = state.config;
    var maxRatio = Math.min(window.devicePixelRatio || 1, q.pixelRatio);
    var budget = state.software ? 900000 : q.shadows ? 2600000 : 1400000;
    var ratio = Math.min(maxRatio, Math.sqrt(budget / Math.max(1, w * h)));
    ratio = Math.max(state.software ? 0.65 : 1, ratio);
    state.renderer.setPixelRatio(Math.min(ratio, maxRatio));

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
        var hits = state.raycaster.intersectObjects(state.cassetteList, true);
        canvas.style.cursor = hits.length > 0 ? 'pointer' : 'grab';
      }
    }
  }

  function onPointerDown(event) {
    if (event.button !== 0) return;
    state.isDragging = true;
    state.dragMoved = false;
    state.dragStartX = event.clientX;
    state.dragStartY = event.clientY;
    state.dragRotY = state.userDragYaw;
    state.dragRotX = state.userDragPitch;
  }

  function onPointerUp(event) {
    if (!state.isDragging) return;
    state.isDragging = false;
    if (state.dragMoved) return;
    var canvas = state.domEl;
    if (!canvas) return;
    var rect = canvas.getBoundingClientRect();
    _vec2.set(
      ((event.clientX - rect.left) / rect.width) * 2 - 1,
      -((event.clientY - rect.top) / rect.height) * 2 + 1,
    );
    state.raycaster.setFromCamera(_vec2, state.camera);
    var hits = state.raycaster.intersectObjects(state.cassetteList, true);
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

  function onKeyDown(event) {
    if (document.body.classList.contains('nova-table-view')) return;
    var tag = String((event.target && event.target.tagName) || '').toLowerCase();
    if (tag === 'input' || tag === 'textarea' || tag === 'select') return;
    var viewOpen = document.getElementById('modal-view');
    if (viewOpen && viewOpen.style.display === 'flex') {
      if (event.key === 'ArrowLeft' && window.viewShiftPurchase) window.viewShiftPurchase(-1);
      if (event.key === 'ArrowRight' && window.viewShiftPurchase) window.viewShiftPurchase(1);
      return;
    }
    if (event.key === 'ArrowLeft') step(-1);
    if (event.key === 'ArrowRight') step(1);
  }

  function bindPointer(canvas) {
    listen(canvas, 'pointermove', onPointerMove);
    listen(canvas, 'pointerdown', onPointerDown);
    listen(window, 'pointerup', onPointerUp);
    listen(document, 'keydown', onKeyDown);
    listen(canvas, 'webglcontextlost', function (e) {
      e.preventDefault();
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
    gl.flush();
    var poll = function () {
      if (state.disposed) {
        if (sync) gl.deleteSync(sync);
        return;
      }
      var status = sync ? gl.getSyncParameter(sync, gl.SYNC_STATUS) : gl.SIGNALED;
      if (status === gl.UNSIGNALED) {
        state.timeoutId = window.setTimeout(poll, 5);
      } else {
        if (sync) gl.deleteSync(sync);
        state.timeoutId = window.setTimeout(cb, 80);
      }
    };
    state.timeoutId = window.setTimeout(poll, 5);
  }

  function scheduleNext() {
    if (state.disposed || state.scheduled) return;
    if (state.paused || document.hidden) return;
    state.scheduled = true;
    if (state.software) afterDraw(tick);
    else state.frameId = requestAnimationFrame(tick);
  }

  function tick() {
    state.scheduled = false;
    if (state.disposed) return;
    if (state.paused || document.hidden) return;

    var delta = Math.min(state.clock.getDelta(), 0.08);
    var elapsed = state.clock.getElapsedTime();

    if (state.dataVersion !== state.syncedVersion) syncSceneData();

    var damp75 = 1 - Math.exp(-7.5 * delta);
    var damp8 = 1 - Math.exp(-8 * delta);
    var damp5 = 1 - Math.exp(-5 * delta);
    var damp4 = 1 - Math.exp(-4 * delta);
    var damp22 = 1 - Math.exp(-2.2 * delta);
    var damp25 = 1 - Math.exp(-2.5 * delta);

    state.pointerSmooth.x += (state.pointer.x - state.pointerSmooth.x) * damp5;
    state.pointerSmooth.y += (state.pointer.y - state.pointerSmooth.y) * damp5;

    if (!state.isDragging) {
      state.userDragYaw += (0 - state.userDragYaw) * damp22;
      state.userDragPitch += (0 - state.userDragPitch) * damp25;
    }

    if (state.spinVelocity > 0.01) {
      var spinStep = Math.min(state.spinVelocity, delta * 9.5);
      state.userDragYaw += spinStep;
      state.spinVelocity -= spinStep;
    }

    var currentActiveId = activeId();
    if (currentActiveId !== state.lastActiveId) {
      state.lastActiveId = currentActiveId;
      state.intentKey = '';
      updateStageMeta();
      renderDock();
      var freshCassette = state.cassetteMap.get(currentActiveId);
      var freshItem = state.itemMap ? state.itemMap[currentActiveId] : null;
      if (freshCassette && freshItem) updateLed(freshCassette, freshItem, '');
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

      var arch = Math.min(1, absOffset);
      var archSmooth = arch * arch * (3 - 2 * arch);
      var targetX = offset * 3.16;
      var targetY = 0.04 + archSmooth * 0.12;
      var targetZ = 0.72 - archSmooth * 1.05 - Math.pow(Math.max(0, absOffset - 0.35), 1.15) * 0.88;
      var targetScale = Math.max(0.5, 1.12 - archSmooth * 0.3);
      var sideSign = offset === 0 ? 1 : offset > 0 ? 1 : -1;
      var sideRotY = Math.max(-0.78, Math.min(0.78, offset * -0.22 - 0.05 * sideSign));
      var targetRotY = -0.22 + (sideRotY - -0.22) * archSmooth;

      cassette.currentX += (targetX - cassette.currentX) * damp75;
      cassette.currentY += (targetY - cassette.currentY) * damp75;
      cassette.currentZ += (targetZ - cassette.currentZ) * damp75;
      cassette.currentScale += (targetScale - cassette.currentScale) * damp75;
      cassette.currentRotY += (targetRotY - cassette.currentRotY) * damp8;

      cassette.group.position.set(cassette.currentX, cassette.currentY, cassette.currentZ);
      cassette.group.scale.setScalar(cassette.currentScale);
      cassette.group.rotation.y =
        cassette.currentRotY + (offset === 0 ? state.userDragYaw : state.userDragYaw * 0.25);
      cassette.group.rotation.x =
        offset === 0 ? -state.pointerSmooth.y * 0.1 + state.userDragPitch : 0;
      cassette.group.rotation.z = 0;

      _tmpColor.copy(offset === 0 ? cassette.targetColor : cassette.dimColor);
      cassette.bodyMat.color.lerp(_tmpColor, damp8);
      cassette.bodyMat.opacity = offset === 0 ? 1 : 0.55;
    }

    state.camera.position.x += (state.pointerSmooth.x * 0.28 - state.camera.position.x) * damp4;
    state.camera.position.y +=
      (1.56 - state.pointerSmooth.y * 0.12 - state.camera.position.y) * damp4;
    state.camera.lookAt(0, -0.12, 0);

    if (state.pedestal) state.pedestal.visible = list.length > 0;
    if (state.activeShadow) state.activeShadow.visible = list.length > 0;

    state.renderer.render(state.scene, state.camera);
    scheduleNext();
  }

  function pause() {
    state.paused = true;
    cancelAnimationFrame(state.frameId);
    clearTimeout(state.timeoutId);
    state.scheduled = false;
  }

  function resume() {
    if (state.disposed || !state.available) return;
    state.paused = false;
    if (state.clock) state.clock.getDelta();
    scheduleNext();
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

  function init() {
    if (state.ready) return;
    state.ready = true;
    var canvas = document.getElementById('cubes-canvas');
    if (!canvas || typeof THREE === 'undefined') {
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
      state.envTex = pmrem.fromScene(new THREE.RoomEnvironment(), 0.04).texture;
      scene.environment = state.envTex;
      scene.environmentIntensity = 1.25;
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
      var fillLight = new THREE.DirectionalLight(0xfff0e2, 0.25);
      fillLight.position.set(3.5, 3.2, 3.8);
      scene.add(fillLight);
      var rimLight = new THREE.DirectionalLight(0xedf4ff, 0.8);
      rimLight.position.set(4.8, 3.0, -4.0);
      scene.add(rimLight);

      buildShared(renderer);
      loadTopLogo();

      var ground = new THREE.Mesh(
        new THREE.PlaneGeometry(24, 12),
        new THREE.ShadowMaterial({ opacity: 0.14 }),
      );
      ground.rotation.x = -Math.PI / 2;
      ground.position.y = -1.26;
      ground.receiveShadow = q.shadows;
      scene.add(ground);
      state.ground = ground;

      var pedestal = new THREE.Mesh(state.shared.pedestalGeo, state.shared.pedestalMat);
      pedestal.position.set(0, -1.16, 0.72);
      pedestal.receiveShadow = q.shadows;
      pedestal.castShadow = q.shadows;
      scene.add(pedestal);
      state.pedestal = pedestal;

      var activeShadow = new THREE.Mesh(state.shared.shadowPlaneGeo, state.shared.shadowMat);
      activeShadow.position.set(0, -1.24, 0.72);
      activeShadow.scale.set(1.14, 1.14, 1.14);
      scene.add(activeShadow);
      state.activeShadow = activeShadow;

      state.cassetteMap = new Map();
      state.raycaster = new THREE.Raycaster();
      state.clock = new THREE.Clock();
      state.domEl = canvas;
      state.viewportEl = document.getElementById('nova-scene');
      state.available = true;
      document.body.classList.add('nova-3d-on');

      resize();
      if (typeof ResizeObserver !== 'undefined') {
        state.resizeObserver = new ResizeObserver(resize);
        state.resizeObserver.observe(state.viewportEl);
      } else {
        listen(window, 'resize', resize);
      }

      bindPointer(canvas);
      bindVisibility();
      syncSceneData();
      updateStageMeta();
      renderDock();

      if (q.shadows) renderer.compile(scene, camera);
      scheduleNext();
    } catch (e) {
      console.warn('3D-сцена недоступна:', e);
      state.available = false;
      showFallback();
    }
  }

  // ── Логотип на верхней кромке ─────────────────────────

  function attachTopLogo(group) {
    var s = state.shared;
    if (!s || !s.logoMat) return;
    var plane = new THREE.Mesh(s.logoGeo, s.logoMat);
    plane.rotation.x = -Math.PI / 2;
    plane.position.set(0, CASSETTE.Y_MAX + 0.028, CASSETTE.D / 2 - 0.2);
    group.add(plane);
  }

  function loadTopLogo() {
    if (!window.NovaLogo || !state.shared) return;
    var img = new Image();
    img.onload = function () {
      if (state.disposed || !state.shared) return;
      var canvas = document.createElement('canvas');
      canvas.width = 256;
      canvas.height = 256;
      var ctx = canvas.getContext('2d');
      var size = 180;
      ctx.drawImage(img, (256 - size) / 2, (256 - size) / 2, size, size);
      var tex = new THREE.CanvasTexture(canvas);
      tex.colorSpace = THREE.SRGBColorSpace;
      state.shared.logoTexture = tex;
      state.shared.logoMat = new THREE.MeshBasicMaterial({
        map: tex,
        transparent: true,
        depthWrite: false,
      });
      state.shared.logoGeo = new THREE.PlaneGeometry(0.24, 0.24);
      if (state.cassetteMap) {
        state.cassetteMap.forEach(function (c) {
          attachTopLogo(c.group);
        });
      }
    };
    img.src = window.NovaLogo;
  }

  function dispose() {
    state.disposed = true;
    cancelAnimationFrame(state.frameId);
    clearTimeout(state.timeoutId);
    state.scheduled = false;
    unlistenAll();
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
        c.ledMat.dispose();
        c.bodyMat.dispose();
      });
      state.cassetteMap.clear();
    }
    if (state.shared) {
      [
        'bodyGeo',
        'packingGeo',
        'bezelGeo',
        'ledGeo',
        'screenGeo',
        'screwGeo',
        'shadowPlaneGeo',
        'pedestalGeo',
        'logoGeo',
      ].forEach(function (k) {
        if (state.shared[k] && state.shared[k].dispose) state.shared[k].dispose();
      });
      [
        'packingMat',
        'stainlessMat',
        'labelMat',
        'labelTex',
        'bezelMat',
        'screwMat',
        'shadowMat',
        'shadowTex',
        'pedestalMat',
        'logoMat',
        'logoTexture',
      ].forEach(function (k) {
        if (state.shared[k] && state.shared[k].dispose) state.shared[k].dispose();
      });
      state.shared = null;
    }
    if (state.envTex) state.envTex.dispose();
    if (state.renderer) {
      state.renderer.dispose();
      state.renderer = null;
    }
    state.scene = null;
    state.camera = null;
    state.cassetteMap = null;
    state.cassetteList = [];
    state.entries = [];
    var canvas = document.getElementById('cubes-canvas');
    if (canvas) canvas.remove();
  }

  // ── Публичный API ───────────────────────────────────

  function filterByStage(code) {
    novaStageFilter = code || '';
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

  function onReady() {
    init();
    var container = document.getElementById('app-container');
    if (container && typeof MutationObserver !== 'undefined') {
      new MutationObserver(function () {
        state.dataVersion += 1;
      }).observe(container, { childList: true, subtree: true });
    }
    if (document.fonts && document.fonts.ready) {
      document.fonts.ready.then(function () {
        if (!state.cassetteMap) return;
        state.cassetteMap.forEach(function (c) {
          var item = state.itemMap ? state.itemMap[c.id] : null;
          if (!item) return;
          drawScreenCanvas(c.screenCanvas, item, state.intentKey);
          c.screenTex.needsUpdate = true;
        });
      });
    }
  }

  if (document.readyState === 'complete') {
    onReady();
  } else {
    document.addEventListener('DOMContentLoaded', onReady);
  }
})();
