/* global THREE */
/* ============================================================
   scene3d.js — 3D-карусель кубов Nova на Three.js.
   Реализация по спецификации StageCubeScene из project_dump:
   постоянные кубы по id, параллакс, drag, импульс поворота,
   программный WebGL через fenceSync.
   Данные берутся из реальной DOM-карусели (#app-container),
   поэтому сцена всегда совпадает с портальным списком.

   Оптимизация для слабых ПК:
   - три уровня качества (software / low / high): пиксель-рейт,
     антиалиасинг, тени, размер canvas-текстуры, число кубов;
   - список закупок пересобирается только при изменении DOM,
     а не каждый кадр;
   - коэффициенты демпфирования считаются раз в кадр;
   - рендер останавливается, когда сцена вне экрана или вкладка скрыта.
   ============================================================ */

(function () {
  'use strict';

  var SOFTWARE_RE = /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i;
  var LOGICAL_SCREEN = 512;

  var QUALITY = {
    software: {
      pixelRatio: 1,
      shadows: false,
      antialias: false,
      screen: 256,
      aniso: 1,
      maxOffset: 1,
      bodySeg: 2,
      bezelSeg: 1,
      screenSeg: 1,
      contact: false,
    },
    low: {
      pixelRatio: 1.5,
      shadows: false,
      antialias: false,
      screen: 384,
      aniso: 2,
      maxOffset: 2,
      bodySeg: 3,
      bezelSeg: 2,
      screenSeg: 1,
      contact: true,
    },
    high: {
      pixelRatio: 2,
      shadows: true,
      antialias: true,
      screen: 512,
      aniso: 8,
      maxOffset: 4,
      bodySeg: 5,
      bezelSeg: 3,
      screenSeg: 2,
      contact: true,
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
    activeIndex: 0,
    slidesCount: 0,
    dataVersion: 0,
    syncedVersion: -1,
    entries: [],
    itemMap: null,
    cubeGroups: [],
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
    hovered: null,
    hintTimer: 0,
    lastStageCode: null,
    lastActiveId: '',
    actionHint: '',
    cubeMap: null,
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
    state.slidesCount = state.entries.length;
    syncCubes();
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

  // ── Экран куба ─────────────────────────────────────────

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

  function drawScreenCanvas(canvas, item, actionHint) {
    var ctx = canvas.getContext('2d');
    if (!ctx) return;
    var scale = canvas.width / LOGICAL_SCREEN;
    var w = LOGICAL_SCREEN;
    var h = LOGICAL_SCREEN;
    var meta = window.NovaData
      ? window.NovaData.getNovaStageMeta(item)
      : { color: '#B0B2B5', code: 'ST-01', label: 'Стадия', text: '#141414', order: 1 };
    var mono = '"IBM Plex Mono", monospace';
    var sans = '"IBM Plex Sans", sans-serif';
    var display = '"Schibsted Grotesk", "IBM Plex Sans", sans-serif';
    var maxW = w - 76;

    ctx.save();
    ctx.scale(scale, scale);
    ctx.fillStyle = '#111115';
    ctx.fillRect(0, 0, w, h);

    ctx.strokeStyle = meta.color;
    ctx.lineWidth = 4;
    ctx.strokeRect(18, 18, w - 36, h - 36);

    ctx.textBaseline = 'top';
    ctx.textAlign = 'left';

    // Шапка: номер закупки одной строкой
    ctx.fillStyle = '#ffffff';
    ctx.font = '500 25px ' + mono;
    ctx.fillText('ЗАКУПКА №' + String(item.id), 38, 36);

    // Код стадии
    ctx.fillStyle = meta.color;
    ctx.fillRect(w - 150, 36, 112, 40);
    ctx.fillStyle = meta.text;
    ctx.font = '600 22px ' + mono;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(meta.code, w - 94, 56);
    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';

    ctx.strokeStyle = 'rgba(255,255,255,0.14)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(38, 96);
    ctx.lineTo(w - 38, 96);
    ctx.stroke();

    // Стадия
    ctx.fillStyle = meta.color;
    fitFont(ctx, String(meta.label).toUpperCase(), maxW, 24, mono, 500, 14);
    ctx.fillText(String(meta.label).toUpperCase().slice(0, 30), 38, 112);

    // Сумма
    var total = typeof calculateTotalAmount === 'function' ? calculateTotalAmount(item) : 0;
    var totalText = money(total);
    ctx.fillStyle = '#ffffff';
    fitFont(ctx, totalText, maxW, 62, display, 600, 26);
    ctx.fillText(totalText, 38, 166);

    // Раздел · направление
    var section = displayValue(item, actualFields.section, 'enum');
    var direction = displayValue(item, actualFields.direction, 'enum');
    var sectionLine = truncate(section + ' · ' + direction, 34);
    ctx.fillStyle = 'rgba(255,255,255,0.86)';
    fitFont(ctx, sectionLine, maxW, 22, sans, 500, 12);
    ctx.fillText(sectionLine, 38, 262);

    // Срок
    var rawDeadline = item[actualFields.deadlineZakup];
    var deadlineText =
      typeof getDeadlineDisplay === 'function' ? getDeadlineDisplay(rawDeadline) : '—';
    var overdue =
      window.NovaData && window.NovaData.isPurchaseOverdue
        ? window.NovaData.isPurchaseOverdue(item)
        : rawDeadline && new Date(rawDeadline).getTime() < Date.now();
    ctx.fillStyle = overdue ? '#ff5a5f' : 'rgba(255,255,255,0.6)';
    ctx.font = '500 21px ' + mono;
    ctx.fillText((overdue ? 'ПРОСРОЧЕНО · ' : 'СРОК · ') + deadlineText, 38, 308);

    // Реакция на ховер кнопки действия: полоса-акцент, без сдвига текста
    if (actionHint) {
      ctx.fillStyle = meta.color;
      ctx.fillRect(38, 350, 3, 18);
      ctx.fillStyle = 'rgba(255,255,255,0.92)';
      ctx.font = '500 18px ' + mono;
      ctx.fillText(truncate(String(actionHint).toUpperCase(), 28), 50, 349);
    }

    // 8 шагов прогресса
    var barY = h - 52;
    var barW = w - 76;
    var segments = 8;
    var gap = 8;
    var segW = (barW - gap * (segments - 1)) / segments;
    var progress =
      window.NovaData && window.NovaData.getStageProgress
        ? window.NovaData.getStageProgress(item)
        : 1;
    var cancelled = isCancelled(item);
    for (var i = 0; i < segments; i += 1) {
      if (cancelled) ctx.fillStyle = 'rgba(255, 0, 0, 0.72)';
      else if (i < progress) ctx.fillStyle = meta.color;
      else ctx.fillStyle = 'rgba(255,255,255,0.12)';
      ctx.fillRect(38 + i * (segW + gap), barY, segW, 12);
    }
    ctx.restore();
  }

  // ── Сцена ──────────────────────────────────────────────

  function computeCameraZ(w, h) {
    var aspect = Math.max(0.55, w / Math.max(1, h));
    var baseZ = 6.75;
    if (aspect < 1.35) return baseZ * Math.min(1.65, 1.35 / aspect);
    return baseZ;
  }

  function createContactShadowTexture() {
    var canvas = document.createElement('canvas');
    canvas.width = 256;
    canvas.height = 256;
    var ctx = canvas.getContext('2d');
    var grad = ctx.createRadialGradient(128, 128, 18, 128, 128, 122);
    grad.addColorStop(0, 'rgba(20, 20, 20, 0.38)');
    grad.addColorStop(0.55, 'rgba(20, 20, 20, 0.14)');
    grad.addColorStop(1, 'rgba(20, 20, 20, 0)');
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
    var earGeo = new THREE.CylinderGeometry(0.18, 0.18, 0.14, 24);
    earGeo.rotateZ(Math.PI / 2);
    var shadowTex = createContactShadowTexture();
    state.shared = {
      maxAnisotropy: maxAnisotropy,
      bodyGeo: new THREE.RoundedBoxGeometry(1.78, 1.78, 1.78, q.bodySeg, 0.22),
      bezelGeo: new THREE.RoundedBoxGeometry(1.42, 1.42, 0.12, q.bezelSeg, 0.1),
      screenGeo: new THREE.RoundedBoxGeometry(1.28, 1.28, 0.06, q.screenSeg, 0.07),
      capGeo: new THREE.RoundedBoxGeometry(1.16, 0.1, 1.16, 2, 0.04),
      earGeo: earGeo,
      backPlateGeo: new THREE.RoundedBoxGeometry(1.12, 1.12, 0.08, 2, 0.05),
      ledGeo: new THREE.SphereGeometry(0.036, 8, 8),
      pedestalGeo: new THREE.RoundedBoxGeometry(1.7, 0.22, 1.7, 3, 0.05),
      shadowPlaneGeo: (function () {
        var g = new THREE.PlaneGeometry(3.2, 3.2);
        g.rotateX(-Math.PI / 2);
        return g;
      })(),
      shadowTex: shadowTex,
      darkJointMat: new THREE.MeshStandardMaterial({
        color: 0x1b1b1f,
        roughness: 0.48,
        metalness: 0.35,
      }),
      ceramicCapMat: new THREE.MeshPhysicalMaterial({
        color: 0xf4f1eb,
        roughness: 0.34,
        metalness: 0.04,
        clearcoat: 0.45,
        clearcoatRoughness: 0.25,
      }),
      pedestalMat: new THREE.MeshStandardMaterial({
        color: 0x2a2928,
        roughness: 0.9,
        metalness: 0.05,
      }),
      ledAmberMat: new THREE.MeshStandardMaterial({
        color: 0xff8a3d,
        emissive: 0xff8a3d,
        emissiveIntensity: 1.8,
        roughness: 0.2,
      }),
      ledCoralMat: new THREE.MeshStandardMaterial({
        color: 0xff5a5f,
        emissive: 0xff5a5f,
        emissiveIntensity: 1.8,
        roughness: 0.2,
      }),
      ledPinkMat: new THREE.MeshStandardMaterial({
        color: 0xff3d8b,
        emissive: 0xff3d8b,
        emissiveIntensity: 1.8,
        roughness: 0.2,
      }),
      shadowMat: new THREE.MeshBasicMaterial({
        map: shadowTex,
        transparent: true,
        depthWrite: false,
        opacity: 0.55,
      }),
    };
  }

  function attachCapLogo(group) {
    var s = state.shared;
    if (!s || !s.capLogoMat) return;
    var plane = new THREE.Mesh(s.capLogoGeo, s.capLogoMat);
    plane.rotation.x = -Math.PI / 2;
    plane.position.set(0, 0.966, 0);
    group.add(plane);
  }

  function loadCapLogo() {
    if (!window.NovaLogo || !state.shared) return;
    var img = new Image();
    img.onload = function () {
      if (state.disposed || !state.shared) return;
      var canvas = document.createElement('canvas');
      canvas.width = 256;
      canvas.height = 256;
      var ctx = canvas.getContext('2d');
      var size = 168;
      ctx.drawImage(img, (256 - size) / 2, (256 - size) / 2, size, size);
      var tex = new THREE.CanvasTexture(canvas);
      tex.colorSpace = THREE.SRGBColorSpace;
      tex.anisotropy = state.shared.maxAnisotropy;
      state.shared.capLogoTexture = tex;
      state.shared.capLogoMat = new THREE.MeshBasicMaterial({
        map: tex,
        transparent: true,
        depthWrite: false,
        opacity: 0.92,
      });
      state.shared.capLogoGeo = new THREE.PlaneGeometry(0.46, 0.46);
      if (state.cubeMap) {
        state.cubeMap.forEach(function (cube) {
          attachCapLogo(cube.group);
        });
      }
    };
    img.src = window.NovaLogo;
  }

  function requestSignature(item) {
    return [
      item.id,
      item.stageId,
      calculateTotalAmount(item),
      item[actualFields.section],
      item[actualFields.direction],
      item[actualFields.deadlineZakup],
    ].join('|');
  }

  function syncCubes() {
    var next = Object.create(null);
    state.entries.forEach(function (entry) {
      next[entry.id] = true;
    });

    state.cubeMap.forEach(function (cube, id) {
      if (next[id]) return;
      state.scene.remove(cube.group);
      cube.group.traverse(function (child) {
        var mat = child.material;
        if (!mat || mat === state.shared.darkJointMat) return;
        if (mat === state.shared.ceramicCapMat || mat === state.shared.shadowMat) return;
        if (
          mat === state.shared.ledAmberMat ||
          mat === state.shared.ledCoralMat ||
          mat === state.shared.ledPinkMat
        )
          return;
        if (mat.map) mat.map.dispose();
        mat.dispose();
      });
      state.cubeMap.delete(id);
    });

    state.entries.forEach(function (entry) {
      var item = entry.item;
      var meta = window.NovaData ? window.NovaData.getNovaStageMeta(item) : { color: '#B0B2B5' };
      var signature = requestSignature(item);
      var cube = state.cubeMap.get(entry.id);
      if (!cube) {
        cube = createCube(entry.id, item, meta);
        state.cubeMap.set(entry.id, cube);
        state.scene.add(cube.group);
      } else if (cube.signature !== signature) {
        cube.signature = signature;
        cube.targetColor.set(meta.color);
        drawScreenCanvas(cube.canvas, item);
        cube.screenTex.needsUpdate = true;
      }
    });

    state.cubeGroups = [];
    state.cubeMap.forEach(function (cube) {
      state.cubeGroups.push(cube.group);
    });
  }

  function createCube(id, item, meta) {
    var s = state.shared;
    var q = state.config;
    var group = new THREE.Group();
    group.userData.requestId = id;

    var bodyMat = new THREE.MeshPhysicalMaterial({
      color: new THREE.Color(meta.color),
      roughness: 0.34,
      metalness: 0.06,
      clearcoat: 0.58,
      clearcoatRoughness: 0.22,
      transparent: true,
      opacity: 1,
    });
    var bodyMesh = new THREE.Mesh(s.bodyGeo, bodyMat);
    bodyMesh.castShadow = q.shadows;
    bodyMesh.receiveShadow = q.shadows;
    bodyMesh.userData.requestId = id;
    group.add(bodyMesh);

    var bezelMesh = new THREE.Mesh(s.bezelGeo, s.darkJointMat);
    bezelMesh.position.set(0, 0, 0.86);
    bezelMesh.userData.requestId = id;
    group.add(bezelMesh);

    var canvas = document.createElement('canvas');
    canvas.width = q.screen;
    canvas.height = q.screen;
    drawScreenCanvas(canvas, item);
    var screenTex = new THREE.CanvasTexture(canvas);
    screenTex.colorSpace = THREE.SRGBColorSpace;
    screenTex.anisotropy = s.maxAnisotropy;

    var screenMat = new THREE.MeshPhysicalMaterial({
      map: screenTex,
      emissive: 0xffffff,
      emissiveMap: screenTex,
      emissiveIntensity: 0.78,
      roughness: 0.14,
      clearcoat: 1.0,
      clearcoatRoughness: 0.08,
    });
    var screenMesh = new THREE.Mesh(s.screenGeo, screenMat);
    screenMesh.position.set(0, 0, 0.9);
    screenMesh.userData.requestId = id;
    group.add(screenMesh);

    var capMesh = new THREE.Mesh(s.capGeo, s.ceramicCapMat);
    capMesh.position.set(0, 0.91, 0);
    capMesh.castShadow = q.shadows;
    capMesh.userData.requestId = id;
    group.add(capMesh);

    var led1 = new THREE.Mesh(s.ledGeo, s.ledAmberMat);
    led1.position.set(-0.14, 0.95, 0.44);
    group.add(led1);
    var led2 = new THREE.Mesh(s.ledGeo, s.ledCoralMat);
    led2.position.set(0, 0.95, 0.44);
    group.add(led2);
    var led3 = new THREE.Mesh(s.ledGeo, s.ledPinkMat);
    led3.position.set(0.14, 0.95, 0.44);
    group.add(led3);

    var earL = new THREE.Mesh(s.earGeo, s.darkJointMat);
    earL.position.set(-0.91, 0, 0);
    earL.castShadow = q.shadows;
    group.add(earL);
    var earR = new THREE.Mesh(s.earGeo, s.darkJointMat);
    earR.position.set(0.91, 0, 0);
    earR.castShadow = q.shadows;
    group.add(earR);

    var backMesh = new THREE.Mesh(s.backPlateGeo, s.darkJointMat);
    backMesh.position.set(0, 0, -0.88);
    group.add(backMesh);

    if (q.contact) {
      var cubeShadow = new THREE.Mesh(s.shadowPlaneGeo, s.shadowMat);
      cubeShadow.scale.set(0.85, 0.85, 0.85);
      cubeShadow.position.set(0, -1.12, 0);
      group.add(cubeShadow);
    }

    attachCapLogo(group);

    return {
      id: id,
      group: group,
      bodyMat: bodyMat,
      screenMat: screenMat,
      screenTex: screenTex,
      canvas: canvas,
      targetColor: new THREE.Color(meta.color),
      signature: requestSignature(item),
      currentX: 0,
      currentZ: 0,
      currentScale: 1,
      currentRotY: 0,
    };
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
      String(list.length).padStart(2, '0') +
      ' · ' +
      meta.label;
    if (hintEl && meta.code !== state.lastStageCode) {
      state.lastStageCode = meta.code;
      hintEl.textContent = meta.label;
      clearTimeout(state.hintTimer);
      state.hintTimer = setTimeout(function () {
        hintEl.textContent = 'Нажмите на куб для деталей';
      }, 2600);
    }
  }

  function setScreenHint(label) {
    if (label === state.actionHint) return;
    state.actionHint = label;
    var active = activeSlide();
    if (!active || !state.cubeMap) return;
    var cube = state.cubeMap.get(String(active.dataset.id));
    var item = state.itemMap ? state.itemMap[String(active.dataset.id)] : null;
    if (!cube || !item) return;
    drawScreenCanvas(cube.canvas, item, label);
    cube.screenTex.needsUpdate = true;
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
      '<button class="action-dock__btn action-dock__btn--compact" type="button" data-dock="spin" aria-label="Повернуть куб на 360 градусов" title="Повернуть куб на 360°">' +
        window.NovaIcons.icon('rotate-cw', 14) +
        '<span>360°</span></button>',
    );
    utilityButtons.push(
      '<button class="action-dock__btn" type="button" data-dock="details">' +
        window.NovaIcons.icon('panel-right', 14) +
        'Детали</button>',
    );

    dock.innerHTML =
      '<div class="action-dock__main nova-brackets">' +
      (mainButtons.join('') || '<span class="action-dock__empty">Нет действий</span>') +
      '</div><div class="action-dock__right">' +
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

    // Реакция экрана куба на ховер/фокус кнопки действия (без движения куба).
    dock.querySelectorAll('.action-dock__btn').forEach(function (btn) {
      var hint = (btn.textContent || '').trim() || btn.getAttribute('aria-label') || 'Действие';
      btn.addEventListener('pointerenter', function () {
        setScreenHint(hint);
      });
      btn.addEventListener('pointerleave', function () {
        setScreenHint('');
      });
      btn.addEventListener('focus', function () {
        setScreenHint(hint);
      });
      btn.addEventListener('blur', function () {
        setScreenHint('');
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

    // Бюджет пикселей: не даём слабой видеокарте рисовать 4K-канвас.
    var q = state.config;
    var maxRatio = Math.min(window.devicePixelRatio || 1, q.pixelRatio);
    var budget = state.software ? 900000 : q.shadows ? 2600000 : 1400000;
    var ratio = Math.min(maxRatio, Math.sqrt(budget / Math.max(1, w * h)));
    ratio = Math.max(state.software ? 0.65 : 1, ratio);
    state.renderer.setPixelRatio(Math.min(ratio, maxRatio));

    state.renderer.setSize(w, h);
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
        var hits = state.raycaster.intersectObjects(state.cubeGroups, true);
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
    var hits = state.raycaster.intersectObjects(state.cubeGroups, true);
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

    // Один набор коэффициентов на кадр вместо Math.exp на каждый куб.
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
    var maxOffset = state.config.maxOffset;

    for (var idx = 0; idx < list.length; idx += 1) {
      var entry = list[idx];
      var cube = state.cubeMap.get(entry.id);
      if (!cube) continue;
      var offset = idx - activeIdx;
      var absOffset = Math.abs(offset);
      cube.group.visible = absOffset <= maxOffset;
      if (!cube.group.visible) continue;

      var targetX = offset * 3.18;
      var targetZ = offset === 0 ? 0.72 : -Math.min(absOffset, 3) * 1.35;
      var targetScale = offset === 0 ? 1.14 : Math.max(0.56, 0.84 - absOffset * 0.13);
      var baseRotY = offset === 0 ? -0.12 : offset * -0.26;

      cube.currentX += (targetX - cube.currentX) * damp75;
      cube.currentZ += (targetZ - cube.currentZ) * damp75;
      cube.currentScale += (targetScale - cube.currentScale) * damp75;

      var targetRotY =
        offset === 0
          ? baseRotY + state.pointerSmooth.x * 0.24 + state.userDragYaw
          : baseRotY + state.pointerSmooth.x * 0.08;
      cube.currentRotY += (targetRotY - cube.currentRotY) * damp8;

      var idleBob =
        offset === 0
          ? 0.16 + Math.sin(elapsed * 1.45) * 0.035
          : 0.1 + Math.sin(elapsed * 1.1 + idx) * 0.025;

      cube.group.position.set(cube.currentX, idleBob, cube.currentZ);
      cube.group.scale.setScalar(cube.currentScale);
      cube.group.rotation.y = cube.currentRotY;
      cube.group.rotation.x =
        offset === 0
          ? -state.pointerSmooth.y * 0.14 + state.userDragPitch + Math.sin(elapsed * 0.9) * 0.02
          : 0.04;
      cube.group.rotation.z = offset === 0 ? Math.sin(elapsed * 0.7) * 0.02 : offset * -0.035;

      _tmpColor.copy(cube.targetColor);
      if (offset !== 0) _tmpColor.multiplyScalar(0.45);
      cube.bodyMat.color.lerp(_tmpColor, damp8);
      cube.bodyMat.opacity = offset === 0 ? 1.0 : 0.45;
    }

    state.camera.position.x += (state.pointerSmooth.x * 0.28 - state.camera.position.x) * damp4;
    state.camera.position.y +=
      (0.86 - state.pointerSmooth.y * 0.12 - state.camera.position.y) * damp4;
    state.camera.lookAt(0, -0.22, 0);

    if (state.pedestal) state.pedestal.visible = list.length > 0;
    if (state.activeShadow) state.activeShadow.visible = list.length > 0;

    state.renderer.render(state.scene, state.camera);
    scheduleNext();
  }

  // ── Пауза вне экрана / в скрытой вкладке ─────────────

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
      scene.environmentIntensity = 0.85;
      pmrem.dispose();

      var camera = new THREE.PerspectiveCamera(30, 1, 0.1, 80);
      camera.position.set(0, 0.86, 6.75);
      camera.lookAt(0, -0.22, 0);
      state.camera = camera;

      scene.add(new THREE.HemisphereLight(0xfff6ee, 0xd9d2c8, 0.78));
      var keyLight = new THREE.DirectionalLight(0xfff3e6, 1.65);
      keyLight.position.set(-3.5, 5.8, 5.2);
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
      var rimLight = new THREE.DirectionalLight(0xfff0e6, 1.15);
      rimLight.position.set(4.5, 2.4, -4.2);
      scene.add(rimLight);
      var warmFill = new THREE.PointLight(0xff9a6a, 1.6, 10, 1.6);
      warmFill.position.set(-3.2, 1.1, 1.6);
      scene.add(warmFill);

      buildShared(renderer);
      loadCapLogo();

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
      pedestal.position.set(0, -1.14, 0.72);
      pedestal.scale.set(1.12, 0.9, 1.12);
      pedestal.receiveShadow = q.shadows;
      pedestal.castShadow = q.shadows;
      scene.add(pedestal);
      state.pedestal = pedestal;

      var activeShadow = new THREE.Mesh(state.shared.shadowPlaneGeo, state.shared.shadowMat);
      activeShadow.position.set(0, -1.25, 0.72);
      activeShadow.scale.set(1.14, 1.14, 1.14);
      scene.add(activeShadow);
      state.activeShadow = activeShadow;

      state.cubeMap = new Map();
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
    if (state.cubeMap) {
      state.cubeMap.forEach(function (cube) {
        cube.screenMat.dispose();
        cube.screenTex.dispose();
        cube.bodyMat.dispose();
      });
      state.cubeMap.clear();
    }
    if (state.shared) {
      [
        'bodyGeo',
        'bezelGeo',
        'screenGeo',
        'capGeo',
        'earGeo',
        'backPlateGeo',
        'ledGeo',
        'pedestalGeo',
        'shadowPlaneGeo',
        'capLogoGeo',
      ].forEach(function (k) {
        if (state.shared[k] && state.shared[k].dispose) state.shared[k].dispose();
      });
      [
        'darkJointMat',
        'ceramicCapMat',
        'pedestalMat',
        'ledAmberMat',
        'ledCoralMat',
        'ledPinkMat',
        'shadowMat',
        'shadowTex',
        'capLogoMat',
        'capLogoTexture',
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
    state.cubeMap = null;
    state.cubeGroups = [];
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
        if (!state.cubeMap) return;
        state.cubeMap.forEach(function (cube) {
          var item = state.itemMap ? state.itemMap[cube.id] : null;
          if (!item) return;
          drawScreenCanvas(cube.canvas, item);
          cube.screenTex.needsUpdate = true;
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
