/* global THREE */
/* ============================================================
   scene3d.js — 3D-карусель кубов Nova на Three.js.
   Данные берутся из уже отфильтрованной DOM-карусели (#app-container),
   поэтому сцена всегда совпадает с реальным списком портала.
   ============================================================ */

(function () {
  'use strict';

  var state = {
    ready: false,
    available: false,
    software: false,
    renderer: null,
    scene: null,
    camera: null,
    envTex: null,
    clock: null,
    raf: 0,
    timer: 0,
    width: 0,
    height: 0,
    activeIndex: 0,
    slidesCount: 0,
    cubes: [],
    raycaster: null,
    pointer: new THREE.Vector2(),
    ndc: new THREE.Vector2(),
    drag: null,
    dragYaw: 0,
    dragPitch: 0,
    yawVel: 0,
    spinTarget: 0,
    spin: 0,
    lastHoverCheck: 0,
    hovered: null,
    hintTimer: 0,
    lastStageCode: null,
    geometries: null,
    materials: null,
    contactTex: null,
    disposed: false,
    listeners: [],
  };

  var SOFTWARE_RE = /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i;

  function isSoftwareRenderer(renderer) {
    try {
      var gl = renderer.getContext();
      var ext = gl.getExtension('WEBGL_debug_renderer_info');
      var name = ext ? String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL)) : '';
      return SOFTWARE_RE.test(name);
    } catch (e) {
      return true;
    }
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

  // ── Слайды и активный элемент ─────────────────────────────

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

  function itemForSlide(slide) {
    if (!slide || typeof items === 'undefined') return null;
    var id = String(slide.dataset.id);
    for (var i = 0; i < items.length; i += 1) {
      if (String(items[i].id) === id) return items[i];
    }
    return null;
  }

  function activateSlide(index) {
    var dots = document.querySelectorAll('#app-container .carousel-dot');
    if (dots[index]) dots[index].click();
  }

  function step(direction) {
    var selector = direction < 0 ? '.carousel-arrow--prev' : '.carousel-arrow--next';
    var arrow = document.querySelector(selector);
    if (arrow && !arrow.disabled) arrow.click();
  }

  // ── Экран куба ───────────────────────────────────────────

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

  function drawScreen(canvas, item, meta) {
    var ctx = canvas.getContext('2d');
    var W = canvas.width;
    var H = canvas.height;
    ctx.clearRect(0, 0, W, H);
    ctx.fillStyle = '#111115';
    ctx.fillRect(0, 0, W, H);

    ctx.strokeStyle = 'rgba(255,255,255,.06)';
    ctx.lineWidth = 1;
    for (var gx = 64; gx < W; gx += 64) {
      ctx.beginPath();
      ctx.moveTo(gx, 0);
      ctx.lineTo(gx, H);
      ctx.stroke();
    }
    for (var gy = 64; gy < H; gy += 64) {
      ctx.beginPath();
      ctx.moveTo(0, gy);
      ctx.lineTo(W, gy);
      ctx.stroke();
    }

    ctx.strokeStyle = meta.color;
    ctx.lineWidth = 4;
    ctx.strokeRect(18, 18, W - 36, H - 36);

    ctx.textAlign = 'left';
    ctx.fillStyle = 'rgba(255,255,255,.55)';
    ctx.font = '500 22px "IBM Plex Mono", monospace';
    ctx.fillText('ЗАКУПКА', 38, 40);

    ctx.fillStyle = '#ffffff';
    ctx.font = '500 42px "IBM Plex Mono", monospace';
    ctx.fillText('№' + String(item.id), 38, 68);

    ctx.fillStyle = meta.color;
    ctx.fillRect(W - 156, 40, 118, 44);
    ctx.fillStyle = meta.text;
    ctx.font = '600 24px "IBM Plex Mono", monospace';
    ctx.textAlign = 'center';
    ctx.fillText(meta.code, W - 97, 62);
    ctx.textAlign = 'left';

    ctx.strokeStyle = 'rgba(255,255,255,.14)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(38, 134);
    ctx.lineTo(W - 38, 134);
    ctx.stroke();

    ctx.fillStyle = meta.color;
    ctx.font = '500 21px "IBM Plex Mono", monospace';
    ctx.fillText(truncate(meta.label.toUpperCase(), 26), 38, 154);

    var total = typeof calculateTotalAmount === 'function' ? calculateTotalAmount(item) : 0;
    ctx.fillStyle = '#ffffff';
    ctx.font = '600 54px "Schibsted Grotesk", "IBM Plex Sans", sans-serif';
    ctx.fillText(truncate(money(total), 15), 38, 206);

    var section = displayValue(item, actualFields.section, 'enum');
    var direction = displayValue(item, actualFields.direction, 'enum');

    ctx.fillStyle = 'rgba(255,255,255,.48)';
    ctx.font = '500 18px "IBM Plex Mono", monospace';
    ctx.fillText(truncate('РАЗДЕЛ: ' + String(section).toUpperCase(), 28), 38, 294);

    ctx.fillStyle = 'rgba(255,255,255,.92)';
    ctx.font = '500 24px "IBM Plex Sans", sans-serif';
    ctx.fillText(truncate(direction, 25), 38, 326);

    var rawDeadline = item[actualFields.deadlineZakup];
    var overdue = rawDeadline && new Date(rawDeadline).getTime() < Date.now();
    var deadlineText =
      typeof getDeadlineDisplay === 'function' ? getDeadlineDisplay(rawDeadline) : '—';
    ctx.font = '500 20px "IBM Plex Mono", monospace';
    ctx.fillStyle = overdue ? '#ff5a5f' : 'rgba(255,255,255,.58)';
    ctx.fillText((overdue ? 'ПРОСРОЧЕНО · ' : 'СРОК · ') + deadlineText, 38, 376);

    var progress = window.NovaData ? window.NovaData.getStageProgress(item) : 1;
    var barY = H - 64;
    var barW = W - 76;
    var gap = 8;
    var pipW = (barW - gap * 7) / 8;
    for (var p = 0; p < 8; p += 1) {
      ctx.fillStyle = p < progress ? meta.color : 'rgba(255,255,255,.14)';
      ctx.fillRect(38 + p * (pipW + gap), barY, pipW, 14);
    }
  }

  // ── Геометрия и материалы ───────────────────────────────

  function rounded(w, h, d, seg, r) {
    if (THREE.RoundedBoxGeometry) return new THREE.RoundedBoxGeometry(w, h, d, seg, r);
    return new THREE.BoxGeometry(w, h, d);
  }

  function buildShared() {
    if (state.geometries) return;
    state.geometries = {
      body: rounded(1.78, 1.78, 1.78, 5, 0.22),
      bezel: rounded(1.42, 1.42, 0.12, 3, 0.1),
      screen: rounded(1.28, 1.28, 0.06, 2, 0.07),
      crown: rounded(1.16, 0.1, 1.16, 3, 0.04),
      ear: new THREE.CylinderGeometry(0.18, 0.18, 0.14, 24),
      back: new THREE.BoxGeometry(1.12, 1.12, 0.08),
      led: new THREE.SphereGeometry(0.036, 12, 12),
      pedestal: new THREE.BoxGeometry(1.7, 0.22, 1.7),
      shadow: new THREE.PlaneGeometry(3.2, 3.2),
      contact: new THREE.PlaneGeometry(2.6, 1.3),
      receiver: new THREE.PlaneGeometry(24, 12),
    };

    var shadowCanvas = document.createElement('canvas');
    shadowCanvas.width = 256;
    shadowCanvas.height = 256;
    var sctx = shadowCanvas.getContext('2d');
    var grad = sctx.createRadialGradient(128, 128, 10, 128, 128, 126);
    grad.addColorStop(0, 'rgba(20,20,20,.38)');
    grad.addColorStop(0.55, 'rgba(20,20,20,.14)');
    grad.addColorStop(1, 'rgba(20,20,20,0)');
    sctx.fillStyle = grad;
    sctx.fillRect(0, 0, 256, 256);
    state.contactTex = new THREE.CanvasTexture(shadowCanvas);

    state.materials = {
      joints: new THREE.MeshStandardMaterial({
        color: 0x1b1b1f,
        roughness: 0.48,
        metalness: 0.35,
      }),
      ceramic: new THREE.MeshPhysicalMaterial({
        color: 0xf4f1eb,
        roughness: 0.34,
        metalness: 0.04,
        clearcoat: 0.45,
      }),
      pedestal: new THREE.MeshStandardMaterial({
        color: 0x2a2928,
        roughness: 0.9,
        metalness: 0.05,
      }),
      contact: new THREE.MeshBasicMaterial({
        map: state.contactTex,
        transparent: true,
        opacity: 0.55,
        depthWrite: false,
      }),
    };
  }

  function createCube(item, offset, slotIndex) {
    var meta = window.NovaData
      ? window.NovaData.getNovaStageMeta(item)
      : { color: '#B0B2B5', text: '#141414', code: 'ST-01', label: 'Стадия' };
    var g = state.geometries;
    var m = state.materials;
    var group = new THREE.Group();

    var bodyMat = new THREE.MeshPhysicalMaterial({
      color: new THREE.Color(meta.color),
      roughness: 0.34,
      metalness: 0.06,
      clearcoat: 0.58,
      clearcoatRoughness: 0.22,
      transparent: true,
      opacity: 1,
    });
    var body = new THREE.Mesh(g.body, bodyMat);
    body.castShadow = true;
    group.add(body);

    var bezel = new THREE.Mesh(g.bezel, m.joints);
    bezel.position.z = 0.86;
    group.add(bezel);

    var canvas = document.createElement('canvas');
    canvas.width = 512;
    canvas.height = 512;
    drawScreen(canvas, item, meta);
    var texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.anisotropy = 4;
    var screenMat = new THREE.MeshPhysicalMaterial({
      map: texture,
      emissiveMap: texture,
      emissive: new THREE.Color(0xffffff),
      emissiveIntensity: 0.78,
      roughness: 0.14,
      clearcoat: 1,
      clearcoatRoughness: 0.08,
      transparent: true,
      opacity: 1,
    });
    var screen = new THREE.Mesh(g.screen, screenMat);
    screen.position.z = 0.9;
    group.add(screen);

    var crown = new THREE.Mesh(g.crown, m.ceramic);
    crown.position.y = 0.91;
    group.add(crown);

    [-1, 1].forEach(function (side) {
      var ear = new THREE.Mesh(g.ear, m.ceramic);
      ear.rotation.z = Math.PI / 2;
      ear.position.x = side * 0.91;
      group.add(ear);
    });

    var back = new THREE.Mesh(g.back, m.joints);
    back.position.z = -0.88;
    group.add(back);

    var ledColors = [0xff8a3d, 0xff5a5f, 0xff3d8b];
    ledColors.forEach(function (color, i) {
      var led = new THREE.Mesh(
        g.led,
        new THREE.MeshBasicMaterial({ color: color, emissive: color, emissiveIntensity: 1.8 }),
      );
      led.position.set(-0.14 + i * 0.14, 0.95, 0.44);
      group.add(led);
    });

    var pedestal = new THREE.Mesh(g.pedestal, m.pedestal);
    pedestal.position.set(0, -1.14, 0.72);
    pedestal.scale.set(1.12, 0.9, 1.12);
    group.add(pedestal);

    var contact = new THREE.Mesh(g.contact, m.contact);
    contact.rotation.x = -Math.PI / 2;
    contact.position.y = -1.24;
    group.add(contact);

    group.userData = {
      id: item.id,
      offset: offset,
      slotIndex: slotIndex,
      body: body,
      bodyMat: bodyMat,
      screenMat: screenMat,
      texture: texture,
      canvas: canvas,
      meta: meta,
      dimColor: new THREE.Color(meta.color).multiplyScalar(0.45),
      baseRotY: offset === 0 ? -0.12 : offset * -0.26,
      x: offset * 3.18,
      z: offset === 0 ? 0.72 : -Math.min(Math.abs(offset), 3) * 1.35,
      scale: offset === 0 ? 1.14 : Math.max(0.56, 0.84 - Math.abs(offset) * 0.13),
    };
    group.position.set(group.userData.x, 0.1, group.userData.z);
    group.scale.setScalar(group.userData.scale);
    group.rotation.y = group.userData.baseRotY;
    return group;
  }

  function disposeCubes() {
    var sharedMats = state.materials
      ? Object.keys(state.materials).map(function (k) {
          return state.materials[k];
        })
      : [];
    state.cubes.forEach(function (cube) {
      state.scene.remove(cube);
      cube.traverse(function (child) {
        if (!child.material) return;
        var mats = Array.isArray(child.material) ? child.material : [child.material];
        mats.forEach(function (mm) {
          if (sharedMats.indexOf(mm) !== -1) return;
          if (mm.map) mm.map.dispose();
          mm.dispose();
        });
      });
    });
    state.cubes = [];
  }

  // ── Синхронизация с DOM ─────────────────────────────────

  function syncScene(force) {
    var list = slides();
    var active = activeSlide();
    if (!state.available) return;
    if (!active) {
      if (state.cubes.length) disposeCubes();
      state.slidesCount = 0;
      state.activeIndex = 0;
      state.signature = '';
      renderDock();
      var indexEl = document.getElementById('nova-stage-index');
      if (indexEl) indexEl.textContent = '00 / 00';
      return;
    }
    var signature = list
      .map(function (s) {
        return String(s.dataset.id);
      })
      .join(',');
    if (!force && signature === state.signature) return;
    state.signature = signature;
    var index = list.indexOf(active);
    state.activeIndex = index < 0 ? 0 : index;
    state.slidesCount = list.length;

    disposeCubes();
    for (var offset = -4; offset <= 4; offset += 1) {
      var target = state.activeIndex + offset;
      if (target < 0 || target >= list.length) continue;
      var item = itemForSlide(list[target]);
      if (!item) continue;
      var cube = createCube(item, offset, target);
      state.cubes.push(cube);
      state.scene.add(cube);
    }
    renderDock();
    updateStageMeta();
    updateMetrics();
  }

  // ── Метрики и оверлеи ───────────────────────────────────

  function updateMetrics() {
    if (window.NovaApp && typeof window.NovaApp.updateMetrics === 'function') {
      window.NovaApp.updateMetrics();
      return;
    }
    var el = document.getElementById('nova-metrics');
    if (!el) return;
    var list = slides();
    var total = 0;
    var overdue = 0;
    list.forEach(function (slide) {
      var item = itemForSlide(slide);
      if (!item) return;
      if (typeof calculateTotalAmount === 'function')
        total += Number(calculateTotalAmount(item)) || 0;
      if (window.NovaData && window.NovaData.isPurchaseOverdue(item)) overdue += 1;
    });
    var stageCode = '';
    var active = activeSlide();
    if (active) {
      var activeItem = itemForSlide(active);
      if (activeItem) stageCode = window.NovaData.getNovaStageCode(activeItem);
    }
    var parts = [];
    if (stageCode) parts.push('<span class="metric metric--stage">РАЗДЕЛ ' + stageCode + '</span>');
    parts.push('<span class="metric">' + String(list.length).padStart(2, '0') + ' зап.</span>');
    parts.push('<span class="metric">' + money(total) + '</span>');
    if (overdue) {
      parts.push(
        '<span class="metric metric--overdue">' +
          String(overdue).padStart(2, '0') +
          ' проср.</span>',
      );
    }
    el.innerHTML = parts.join('');
  }

  function updateStageMeta() {
    var list = slides();
    var active = activeSlide();
    var indexEl = document.getElementById('nova-stage-index');
    var hintEl = document.getElementById('nova-stage-hint');
    if (!indexEl || !active) return;
    var idx = Math.max(0, list.indexOf(active));
    var item = itemForSlide(active);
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

  function renderDock() {
    var dock = document.getElementById('nova-dock');
    var active = activeSlide();
    if (!dock) return;
    if (!active) {
      dock.innerHTML = '<span class="action-dock__empty">Нет закупок для действий</span>';
      return;
    }
    var id = Number(active.dataset.id);
    var card = active.querySelector('.purchase-card') || active;
    var selector =
      '.purchase-card__actions button, .purchase-card__actions a, .purchase-card__action, .purchase-card__side-panel .action-icon-btn';
    var actions = Array.prototype.slice.call(card.querySelectorAll(selector)).filter(function (b) {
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
        !b.classList.contains('delete') && !b.classList.contains('purchase-card__action--download')
      );
    });
    var question = byType('question');
    var reject = byType('reject');
    var invoice = actions.find(function (b) {
      return (
        b.classList.contains('purchase-card__action--download') ||
        /счёт|счет/i.test(b.textContent || '')
      );
    });

    var buttons = [];
    if (main) {
      var label =
        (main.textContent || '').trim() ||
        main.getAttribute('title') ||
        main.getAttribute('aria-label') ||
        'Действие';
      buttons.push(
        '<button class="action-dock__btn action-dock__btn--primary" type="button" data-dock="main">' +
          escapeHtml(label) +
          '</button>',
      );
    }
    if (question) {
      buttons.push(
        '<button class="action-dock__btn" type="button" data-dock="question">Доработка</button>',
      );
    }
    if (reject) {
      buttons.push(
        '<button class="action-dock__btn action-dock__btn--danger" type="button" data-dock="reject">Отказ</button>',
      );
    }
    if (invoice) {
      buttons.push(
        '<button class="action-dock__btn" type="button" data-dock="invoice">Счёт</button>',
      );
    }
    buttons.push(
      '<button class="action-dock__btn action-dock__btn--icon" type="button" data-dock="spin" aria-label="Повернуть куб" title="Повернуть куб">' +
        window.NovaIcons.icon('rotate-cw', 14) +
        '</button>',
    );
    buttons.push(
      '<button class="action-dock__btn" type="button" data-dock="details">Детали</button>',
    );
    dock.innerHTML = buttons.join('');

    dock.querySelectorAll('[data-dock]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var kind = btn.getAttribute('data-dock');
        if (kind === 'spin') {
          state.spinTarget += Math.PI * 2;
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
      });
    });
  }

  // ── Камера и размеры ───────────────────────────────────

  function resize() {
    if (!state.renderer) return;
    var el = document.getElementById('nova-scene');
    if (!el) return;
    var rect = el.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    state.width = rect.width;
    state.height = rect.height;
    state.renderer.setSize(rect.width, rect.height, false);
    var aspect = Math.max(0.55, rect.width / rect.height);
    state.camera.aspect = aspect;
    var baseZ = 6.75;
    var z = aspect < 1.35 ? baseZ * Math.min(1.65, 1.35 / aspect) : baseZ;
    state.camera.position.z = z;
    state.camera.updateProjectionMatrix();
  }

  // ── Ввод ──────────────────────────────────────────────

  function bindPointer(canvas) {
    listen(canvas, 'pointerdown', function (event) {
      if (event.button !== 0) return;
      state.drag = {
        x: event.clientX,
        y: event.clientY,
        startX: event.clientX,
        startY: event.clientY,
        moved: 0,
      };
      canvas.setPointerCapture(event.pointerId);
    });

    listen(canvas, 'pointermove', function (event) {
      var rect = canvas.getBoundingClientRect();
      state.ndc.x = ((event.clientX - rect.left) / rect.width) * 2 - 1;
      state.ndc.y = -((event.clientY - rect.top) / rect.height) * 2 + 1;
      state.pointer.x = state.ndc.x;
      state.pointer.y = state.ndc.y;
      if (!state.drag) return;
      var dx = event.clientX - state.drag.x;
      var dy = event.clientY - state.drag.y;
      state.drag.x = event.clientX;
      state.drag.y = event.clientY;
      state.drag.moved += Math.abs(dx) + Math.abs(dy);
      state.dragYaw += dx * 0.008;
      state.dragPitch = Math.max(-0.55, Math.min(0.55, state.dragPitch + dy * 0.005));
    });

    listen(canvas, 'pointerup', function (event) {
      var drag = state.drag;
      state.drag = null;
      if (!drag) return;
      if (Math.abs(event.clientX - drag.startX) + Math.abs(event.clientY - drag.startY) > 4) return;
      var rect = canvas.getBoundingClientRect();
      state.pointer.x = ((event.clientX - rect.left) / rect.width) * 2 - 1;
      state.pointer.y = -((event.clientY - rect.top) / rect.height) * 2 + 1;
      state.raycaster.setFromCamera(state.pointer, state.camera);
      var hits = state.raycaster.intersectObjects(state.cubes, true);
      if (!hits.length) return;
      var obj = hits[0].object;
      while (obj && !obj.userData.id) obj = obj.parent;
      if (!obj) return;
      var list = slides();
      var idx = list.findIndex(function (s) {
        return String(s.dataset.id) === String(obj.userData.id);
      });
      if (idx >= 0 && idx !== state.activeIndex) {
        activateSlide(idx);
        return;
      }
      if (obj.userData.offset === 0 && typeof openViewModal === 'function') {
        openViewModal(Number(obj.userData.id));
      }
    });

    listen(canvas, 'pointercancel', function () {
      state.drag = null;
    });

    listen(canvas, 'pointerleave', function () {
      state.drag = null;
      state.ndc.set(0, 0);
      state.pointer.set(0, 0);
    });

    listen(document, 'keydown', function (event) {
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
    });
  }

  // ── Анимация ──────────────────────────────────────────

  function frame() {
    if (!state.renderer || state.disposed) return;
    if (state.software) {
      state.timer = setTimeout(frame, 80);
    } else {
      state.raf = requestAnimationFrame(frame);
    }
    animate();
  }

  function animate() {
    var viewport = document.getElementById('nova-stage');
    if (viewport && viewport.offsetParent === null) return;
    var delta = Math.min(state.clock ? state.clock.getDelta() : 0.016, 0.08);
    var t = state.clock ? state.clock.elapsedTime : 0;

    // Возврат drag
    if (!state.drag) {
      state.dragYaw += (0 - state.dragYaw) * (1 - Math.exp(-2.2 * delta));
      state.dragPitch += (0 - state.dragPitch) * (1 - Math.exp(-2.5 * delta));
    }

    // Импульс поворота
    if (state.spin < state.spinTarget) {
      var stepSize = Math.min(9.5, delta * 9.5);
      state.spin = Math.min(state.spinTarget, state.spin + stepSize);
    }

    // Камера: параллакс
    var camTargetX = state.pointer.x * 0.28;
    var camTargetY = 0.86 - state.pointer.y * 0.12;
    state.camera.position.x += (camTargetX - state.camera.position.x) * (1 - Math.exp(-4 * delta));
    state.camera.position.y += (camTargetY - state.camera.position.y) * (1 - Math.exp(-4 * delta));
    state.camera.lookAt(0, -0.22, 0);

    state.cubes.forEach(function (cube) {
      var data = cube.userData;
      var damp = function (speed) {
        return 1 - Math.exp(-speed * delta);
      };
      cube.position.x += (data.x - cube.position.x) * damp(7.5);
      cube.position.z += (data.z - cube.position.z) * damp(7.5);
      var targetScale = data.scale;
      var s = cube.scale.x + (targetScale - cube.scale.x) * damp(7.5);
      cube.scale.setScalar(s);

      var isActive = data.offset === 0;
      var bob = isActive
        ? 0.16 + Math.sin(t * 1.45) * 0.035
        : 0.1 + Math.sin(t * 1.1 + data.slotIndex) * 0.025;
      cube.position.y += (bob - cube.position.y) * damp(7.5);

      var rotYTarget = data.baseRotY + state.dragYaw + (isActive ? state.spin : 0);
      cube.rotation.y += (rotYTarget - cube.rotation.y) * damp(8);

      var rotXTarget = isActive
        ? -state.pointer.y * 0.14 + state.dragPitch + Math.sin(t * 0.9) * 0.02
        : 0.04;
      cube.rotation.x += (rotXTarget - cube.rotation.x) * damp(8);

      var rotZTarget = isActive ? Math.sin(t * 0.7) * 0.02 : data.offset * -0.035;
      cube.rotation.z += (rotZTarget - cube.rotation.z) * damp(8);

      var dim = isActive ? 1 : 0.45;
      var lerp = 1 - Math.exp(-8 * delta);
      data.bodyMat.color.lerp(data.dimColor, lerp);
      data.bodyMat.opacity += ((isActive ? 1 : 0.45) - data.bodyMat.opacity) * lerp;
      data.screenMat.opacity += ((isActive ? 1 : 0.45) - data.screenMat.opacity) * lerp;
    });

    // Hover-raycast не чаще 45 мс
    var now = performance.now();
    if (!state.drag && now - state.lastHoverCheck > 45) {
      state.lastHoverCheck = now;
      state.raycaster.setFromCamera(state.ndc, state.camera);
      var hits = state.raycaster.intersectObjects(state.cubes, true);
      var id = null;
      if (hits.length) {
        var obj = hits[0].object;
        while (obj && !obj.userData.id) obj = obj.parent;
        if (obj) id = obj.userData.id;
      }
      state.hovered = id;
    }

    state.renderer.render(state.scene, state.camera);
  }

  // ── Инициализация ─────────────────────────────────────

  function showFallback() {
    var wrap = document.getElementById('nova-scene');
    if (!wrap) return;
    var panel = wrap.querySelector('.webgl-fallback');
    if (panel) panel.classList.add('is-visible');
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
    try {
      var renderer = new THREE.WebGLRenderer({
        canvas: canvas,
        antialias: !isSoftwareRenderer({
          getContext: function () {
            return canvas.getContext('webgl2') || canvas.getContext('webgl');
          },
        }),
        alpha: true,
        powerPreference: 'high-performance',
      });
      state.renderer = renderer;
      state.software = isSoftwareRenderer(renderer);
      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
      renderer.outputColorSpace = THREE.SRGBColorSpace;
      renderer.toneMapping = THREE.ACESFilmicToneMapping;
      renderer.toneMappingExposure = 1.05;
      renderer.shadowMap.enabled = true;
      renderer.shadowMap.type = THREE.PCFSoftShadowMap;
      renderer.setClearColor(0x000000, 0);

      var scene = new THREE.Scene();
      state.scene = scene;

      var camera = new THREE.PerspectiveCamera(30, 1, 0.1, 80);
      camera.position.set(0, 0.86, 6.75);
      camera.lookAt(0, -0.22, 0);
      state.camera = camera;

      try {
        var pmrem = new THREE.PMREMGenerator(renderer);
        var envScene = new THREE.RoomEnvironment();
        state.envTex = pmrem.fromScene(envScene, 0.04).texture;
        scene.environment = state.envTex;
        scene.environmentIntensity = 0.85;
      } catch (e) {
        /* окружение необязательно */
      }

      scene.add(new THREE.HemisphereLight(0xfff6ee, 0xd9d2c8, 0.78));
      var key = new THREE.DirectionalLight(0xfff3e6, 1.65);
      key.position.set(-3.5, 5.8, 5.2);
      key.castShadow = true;
      key.shadow.mapSize.set(1024, 1024);
      key.shadow.camera.near = 0.5;
      key.shadow.camera.far = 26;
      key.shadow.camera.left = -9;
      key.shadow.camera.right = 9;
      key.shadow.camera.top = 8;
      key.shadow.camera.bottom = -8;
      key.shadow.radius = 5;
      key.shadow.bias = -0.0005;
      scene.add(key);
      var rim = new THREE.DirectionalLight(0xfff0e6, 1.15);
      rim.position.set(4.5, 2.4, -4.2);
      scene.add(rim);
      var warm = new THREE.PointLight(0xff9a6a, 1.6, 10, 1.6);
      warm.position.set(-3.2, 1.1, 1.6);
      scene.add(warm);

      buildShared();

      var receiverMat = new THREE.ShadowMaterial({ opacity: 0.14 });
      var receiver = new THREE.Mesh(state.geometries.receiver, receiverMat);
      receiver.rotation.x = -Math.PI / 2;
      receiver.position.y = -1.26;
      receiver.receiveShadow = true;
      scene.add(receiver);

      state.raycaster = new THREE.Raycaster();
      state.clock = new THREE.Clock();
      state.available = true;
      document.body.classList.add('nova-3d-on');

      resize();
      if (typeof ResizeObserver !== 'undefined') {
        var ro = new ResizeObserver(function () {
          resize();
        });
        ro.observe(document.getElementById('nova-scene'));
        state._resizeObserver = ro;
      } else {
        listen(window, 'resize', resize);
      }

      bindPointer(canvas);
      syncScene(true);
      frame();
    } catch (e) {
      console.warn('3D-сцена недоступна:', e);
      state.available = false;
      showFallback();
    }
  }

  function dispose() {
    state.disposed = true;
    cancelAnimationFrame(state.raf);
    clearTimeout(state.timer);
    unlistenAll();
    if (state._resizeObserver) {
      state._resizeObserver.disconnect();
      state._resizeObserver = null;
    }
    if (state.scene) {
      disposeCubes();
      var disposedGeo = [];
      var disposedMat = [];
      var disposedTex = [];
      state.scene.traverse(function (obj) {
        if (obj.geometry && obj.geometry.dispose && disposedGeo.indexOf(obj.geometry) === -1) {
          disposedGeo.push(obj.geometry);
          obj.geometry.dispose();
        }
        var mats = Array.isArray(obj.material) ? obj.material : obj.material ? [obj.material] : [];
        mats.forEach(function (mm) {
          if (disposedMat.indexOf(mm) !== -1) return;
          disposedMat.push(mm);
          if (mm.map && disposedTex.indexOf(mm.map) === -1) {
            disposedTex.push(mm.map);
            mm.map.dispose();
          }
          mm.dispose();
        });
      });
    }
    if (state.envTex) state.envTex.dispose();
    if (state.geometries) {
      Object.keys(state.geometries).forEach(function (k) {
        if (state.geometries[k] && state.geometries[k].dispose) state.geometries[k].dispose();
      });
    }
    if (state.materials) {
      Object.keys(state.materials).forEach(function (k) {
        var mm = state.materials[k];
        if (mm && mm.dispose) mm.dispose();
      });
    }
    if (state.contactTex) state.contactTex.dispose();
    if (state.renderer) {
      state.renderer.dispose();
      var canvas = document.getElementById('cubes-canvas');
      if (canvas && canvas.parentNode) canvas.parentNode.removeChild(canvas);
    }
    state.renderer = null;
    state.scene = null;
    state.camera = null;
    state.cubes = [];
    state.geometries = null;
    state.materials = null;
  }

  // ── Публичный API ────────────────────────────────────

  function filterByStage(code) {
    novaStageFilter = code || '';
    document.querySelectorAll('.stage-swatch').forEach(function (dot) {
      dot.classList.toggle('is-active', dot.dataset.stage === novaStageFilter);
    });
    var chip = document.querySelector('.filter-chip');
    if (chip) chip.hidden = !novaStageFilter;
    if (typeof render === 'function') render();
  }

  function toggleStageLegend() {
    if (typeof window.openAdminPanel === 'function') window.openAdminPanel();
  }

  function stepActive(direction) {
    step(direction);
  }

  window.NovaScene3D = {
    init: init,
    dispose: dispose,
    sync: function () {
      syncScene(true);
    },
    resize: resize,
    filterByStage: filterByStage,
    step: stepActive,
    toggleStageLegend: toggleStageLegend,
    state: state,
  };

  // Глобальные имена, на которые уже опирается старый UI.
  window.filterByStage = filterByStage;
  window.novaStep = stepActive;

  function onReady() {
    init();
    var container = document.getElementById('app-container');
    if (container && typeof MutationObserver !== 'undefined') {
      new MutationObserver(function () {
        updateMetrics();
        updateStageMeta();
        renderDock();
        syncScene(false);
      }).observe(container, { childList: true, subtree: true });
    }
    if (document.fonts && document.fonts.ready) {
      document.fonts.ready.then(function () {
        state.cubes.forEach(function (cube) {
          var item = null;
          if (typeof items !== 'undefined' && Array.isArray(items)) {
            item = items.find(function (i) {
              return String(i.id) === String(cube.userData.id);
            });
          }
          if (!item) return;
          drawScreen(cube.userData.canvas, item, cube.userData.meta);
          cube.userData.texture.needsUpdate = true;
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
