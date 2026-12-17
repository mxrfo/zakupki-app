const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const sceneSource = fs.readFileSync(
  path.join(__dirname, '..', '..', 'src', 'js', 'ui', 'nova-port', 'scene3d.js'),
  'utf8',
);

function extractBracedBlock(source, startMarker) {
  const start = source.indexOf(startMarker);
  assert.notEqual(start, -1, `${startMarker} must exist`);
  const openBrace = source.indexOf('{', start);
  let depth = 0;
  for (let i = openBrace; i < source.length; i += 1) {
    if (source[i] === '{') depth += 1;
    if (source[i] === '}') depth -= 1;
    if (depth === 0) return source.slice(start, i + 1);
  }
  assert.fail(`${startMarker} must have a closing brace`);
}

function extractFunction(source, name, nextName) {
  const start = source.indexOf(`function ${name}`);
  const end = source.indexOf(`function ${nextName}`, start + 1);
  assert.notEqual(start, -1, `${name} must exist`);
  assert.notEqual(end, -1, `${nextName} must follow ${name}`);
  return source.slice(start, end);
}

test('OLED deadline renders plain text instead of HTML badge markup', () => {
  const fillTextCalls = [];
  const ctx = {
    save() {},
    restore() {},
    scale() {},
    clearRect() {},
    fillRect() {},
    strokeRect() {},
    beginPath() {},
    moveTo() {},
    lineTo() {},
    stroke() {},
    fillText(...args) {
      fillTextCalls.push(args);
    },
    measureText() {
      return { width: 10 };
    },
  };
  const canvas = {
    width: 1024,
    getContext(kind) {
      return kind === '2d' ? ctx : null;
    },
  };
  const sandbox = {
    SCREEN_W: 1024,
    SCREEN_H: 640,
    actualFields: { deadlineZakup: 'deadline' },
    window: {
      NovaData: {
        getNovaStageMeta() {
          return { color: '#000000', code: 'ST-01', label: 'Stage', text: '#ffffff' };
        },
        isPurchaseOverdue() {
          return false;
        },
      },
    },
    displayValue() {
      return '';
    },
    money(value) {
      return String(value);
    },
    intentBanner() {
      return null;
    },
    truncate(value) {
      return String(value || '');
    },
    truncateToWidth(ctx, value) {
      return String(value || '');
    },
    drawFittedText(ctx, value, x, y) {
      ctx.fillText(value, x, y);
    },
    fitFont() {},
    wrapText() {
      return [];
    },
    hexToRgba() {
      return 'rgba(0,0,0,0.1)';
    },
    departmentForScreen() {
      return '';
    },
    getShortDesc() {
      return '';
    },
    calculateTotalAmount() {
      return 0;
    },
    getDeadlineDisplay(raw, withStatus) {
      return withStatus === false
        ? '11.12.2026'
        : '<span class="deadline-badge"><span>11.12.2026</span><span>Сегодня</span></span>';
    },
  };
  vm.createContext(sandbox);
  vm.runInContext(extractFunction(sceneSource, 'drawScreenCanvas', 'hexToRgba'), sandbox);

  sandbox.drawScreenCanvas(canvas, { id: 1, deadline: '2026-12-11' }, '');

  assert.equal(
    fillTextCalls.some((args) => args.some((value) => String(value).includes('<span'))),
    false,
    'Canvas fillText must not receive HTML returned by getDeadlineDisplay',
  );
});

test('screen signature tracks title when short description is empty', () => {
  const sandbox = {
    actualFields: { shortDesc: 'SHORT_DESC' },
    calculateTotalAmount() {
      return 0;
    },
  };
  vm.createContext(sandbox);
  vm.runInContext(extractFunction(sceneSource, 'requestSignature', 'syncCassettes'), sandbox);

  const item = { id: 1, stageId: 'stage', title: 'Before', SHORT_DESC: '' };
  const before = sandbox.requestSignature(item);
  item.title = 'After';
  const after = sandbox.requestSignature(item);

  assert.notEqual(after, before);
});

test('screen signature tracks invoice product and delivery when total is unchanged', () => {
  const sandbox = {
    actualFields: { amountProduct: 'AMOUNT_PRODUCT', amountDelivery: 'AMOUNT_DELIVERY' },
    calculateTotalAmount(item) {
      return item.AMOUNT_PRODUCT + item.AMOUNT_DELIVERY;
    },
  };
  vm.createContext(sandbox);
  vm.runInContext(extractFunction(sceneSource, 'requestSignature', 'syncCassettes'), sandbox);

  const item = { id: 1, stageId: 'stage', AMOUNT_PRODUCT: 1000, AMOUNT_DELIVERY: 500 };
  const before = sandbox.requestSignature(item);
  item.AMOUNT_PRODUCT = 1100;
  item.AMOUNT_DELIVERY = 400;
  const after = sandbox.requestSignature(item);

  assert.equal(sandbox.calculateTotalAmount(item), 1500);
  assert.notEqual(after, before);
});

test('syncCassettes preserves active intent when re-rendering changed data', () => {
  const renderedIntents = [];
  const cassette = {
    id: '1',
    signature: 'old',
    targetColor: { set() {} },
  };
  const sandbox = {
    state: {
      entries: [{ id: '1', item: { id: 1 } }],
      cassetteMap: new Map([['1', cassette]]),
      scene: { remove() {} },
      shared: {},
      intentKey: 'invoice',
      cassetteList: [],
    },
    activeId() {
      return '1';
    },
    screenIntentFor(id) {
      return id === '1' ? sandbox.state.intentKey : '';
    },
    requestSignature() {
      return 'new';
    },
    createCassette() {},
    updateScreen(currentCassette, item, intentKey) {
      renderedIntents.push(intentKey);
    },
    window: {
      NovaData: {
        getNovaStageMeta() {
          return { color: '#000000' };
        },
      },
    },
  };
  vm.createContext(sandbox);
  vm.runInContext(extractFunction(sceneSource, 'syncCassettes', 'createCassette'), sandbox);

  sandbox.syncCassettes();

  assert.deepEqual(renderedIntents, ['invoice']);
});

test('screen signature tracks invoice name changes inside file objects', () => {
  const utilsSource = fs.readFileSync(
    path.join(__dirname, '..', '..', 'src', 'js', 'core', 'utils.js'),
    'utf8',
  );
  const sandbox = {
    actualFields: { fileInvoice: 'FILE_INVOICE' },
    calculateTotalAmount() {
      return 0;
    },
  };
  vm.createContext(sandbox);
  vm.runInContext(extractFunction(utilsSource, 'getFileInfo', 'parseAmount'), sandbox);
  vm.runInContext(extractFunction(sceneSource, 'requestSignature', 'syncCassettes'), sandbox);

  const item = {
    id: 1,
    stageId: 'stage',
    FILE_INVOICE: [{ name: 'before.pdf', url: 'https://example.test/invoice' }],
  };
  const before = sandbox.requestSignature(item);
  item.FILE_INVOICE[0].name = 'after.pdf';
  const after = sandbox.requestSignature(item);

  assert.notEqual(after, before);
});

test('stage metadata does not recolor the container body', () => {
  let colorSets = 0;
  const cassette = {
    id: '1',
    signature: 'old',
    targetColor: {
      set() {
        colorSets += 1;
      },
    },
  };
  const sandbox = {
    state: {
      entries: [{ id: '1', item: { id: 1 } }],
      cassetteMap: new Map([['1', cassette]]),
      scene: { remove() {} },
      shared: {},
      intentKey: '',
      cassetteList: [],
    },
    activeId() {
      return '1';
    },
    screenIntentFor() {
      return '';
    },
    requestSignature() {
      return 'new';
    },
    createCassette() {},
    updateScreen() {},
    window: {
      NovaData: {
        getNovaStageMeta() {
          return { color: '#ff0000' };
        },
      },
    },
  };
  vm.createContext(sandbox);
  vm.runInContext(extractFunction(sceneSource, 'syncCassettes', 'createCassette'), sandbox);

  sandbox.syncCassettes();

  assert.equal(colorSets, 0, 'container body must stay brand blue');
});

test('spin completes a full turn instead of being cancelled by idle yaw damping', () => {
  const sandbox = {
    state: {
      isDragging: false,
      userDragYaw: 0,
      userDragPitch: 0,
      spinVelocity: Math.PI * 2,
      spinYaw: 0,
    },
    Math,
  };
  vm.createContext(sandbox);
  vm.runInContext(extractFunction(sceneSource, 'stepUserMotion', 'tick'), sandbox);

  const delta = 1 / 60;
  const damp14 = 1 - Math.exp(-14 * delta);
  let max = 0;
  for (let i = 0; i < 120; i += 1) {
    sandbox.stepUserMotion(delta, damp14);
    max = Math.max(max, Math.abs(sandbox.state.userDragYaw + sandbox.state.spinYaw));
  }

  assert.ok(max > Math.PI * 2 - 0.05, `spin reached only ${max.toFixed(3)} rad`);
  assert.equal(sandbox.state.spinYaw, 0);
});

test('pixel ratio budget is enforced on large viewports', () => {
  const sandbox = { Math };
  vm.createContext(sandbox);
  vm.runInContext(extractFunction(sceneSource, 'computePixelRatio', 'listen'), sandbox);

  const hd = sandbox.computePixelRatio(1920, 1080, false, true, 2);
  const uhd = sandbox.computePixelRatio(3840, 2160, false, true, 2);

  assert.ok(Math.abs(hd - Math.sqrt(2600000 / (1920 * 1080))) < 1e-9);
  assert.ok(uhd < 1, '4K must not be clamped up to a 1x pixel ratio');
  assert.ok(Math.abs(uhd - Math.sqrt(2600000 / (3840 * 2160))) < 1e-9);
});

test('reduced motion makes damping immediate', () => {
  const sandbox = { Math };
  vm.createContext(sandbox);
  vm.runInContext(extractFunction(sceneSource, 'dampFactor', 'screenIntentFor'), sandbox);

  assert.equal(sandbox.dampFactor(1 / 60, 14, true), 1);
  assert.ok(sandbox.dampFactor(1 / 60, 14, false) < 1);
});

test('screen intent applies only to the active cassette', () => {
  const sandbox = {
    state: { intentKey: 'invoice' },
    activeId() {
      return '1';
    },
  };
  vm.createContext(sandbox);
  vm.runInContext(extractFunction(sceneSource, 'screenIntentFor', 'computePixelRatio'), sandbox);

  assert.equal(sandbox.screenIntentFor('1'), 'invoice');
  assert.equal(sandbox.screenIntentFor('2'), '');
});

test('screen signature cannot collide when a value contains the separator', () => {
  const sandbox = {
    actualFields: { section: 'S', direction: 'D' },
    calculateTotalAmount() {
      return 0;
    },
  };
  vm.createContext(sandbox);
  vm.runInContext(extractFunction(sceneSource, 'requestSignature', 'syncCassettes'), sandbox);

  const first = sandbox.requestSignature({ id: 1, stageId: 's', S: 'a|b', D: 'c' });
  const second = sandbox.requestSignature({ id: 1, stageId: 's', S: 'a', D: 'b|c' });

  assert.notEqual(first, second);
});

test('screen signature tracks stage metadata color', () => {
  let color = '#111111';
  const sandbox = {
    actualFields: {},
    calculateTotalAmount() {
      return 0;
    },
    window: {
      NovaData: {
        getNovaStageMeta() {
          return { color, code: 'ST-01', label: 'A', shortName: 'A', text: '#fff' };
        },
      },
    },
  };
  vm.createContext(sandbox);
  vm.runInContext(extractFunction(sceneSource, 'requestSignature', 'syncCassettes'), sandbox);

  const item = { id: 1, stageId: 's' };
  const before = sandbox.requestSignature(item);
  color = '#222222';
  const after = sandbox.requestSignature(item);

  assert.notEqual(after, before);
});

test('active change clears intent on both previous and next screens', () => {
  const rendered = [];
  const sandbox = {
    state: {
      cassetteMap: new Map([
        ['1', { id: '1' }],
        ['2', { id: '2' }],
      ]),
      itemMap: { 1: { id: 1 }, 2: { id: 2 } },
    },
    updateScreen(cassette, item, intentKey) {
      rendered.push([cassette.id, intentKey]);
    },
  };
  vm.createContext(sandbox);
  vm.runInContext(extractFunction(sceneSource, 'resetScreenIntents', 'computePixelRatio'), sandbox);

  sandbox.resetScreenIntents('1', '2');

  assert.deepEqual(rendered, [
    ['1', ''],
    ['2', ''],
  ]);
});

test('truncate keeps surrogate pairs intact', () => {
  const sandbox = {};
  vm.createContext(sandbox);
  vm.runInContext(extractFunction(sceneSource, 'truncate', 'truncateToWidth'), sandbox);

  assert.equal(sandbox.truncate('😀😀😀', 2), '😀…');
  assert.equal(sandbox.truncate('абв', 0), '');
  assert.equal(sandbox.truncate('абв', 3), 'абв');
});

test('screen text never exceeds its allotted width', () => {
  const ctx = { measureText: (text) => ({ width: Array.from(String(text)).length * 10 }) };
  const sandbox = { ctx };
  vm.createContext(sandbox);
  vm.runInContext(extractFunction(sceneSource, 'truncateToWidth', 'displayValue'), sandbox);
  vm.runInContext(extractFunction(sceneSource, 'wrapText', 'drawFittedText'), sandbox);

  assert.equal(sandbox.truncateToWidth(ctx, 'abcdef', 35), 'ab…');
  const lines = sandbox.wrapText(ctx, 'aaaaaaaaaa bbb', 50, 2);
  lines.forEach((line) => assert.ok(ctx.measureText(line).width <= 50, line));
});

test('intent source keeps another control from clearing it', () => {
  const focusEl = { id: 'focus', isConnected: true };
  const hoverEl = { id: 'hover', isConnected: true };
  const sandbox = {
    state: { focusEl, hoverEl },
    intentFor(el) {
      return el.id;
    },
  };
  vm.createContext(sandbox);
  vm.runInContext(extractFunction(sceneSource, 'effectiveIntent', 'renderDock'), sandbox);

  assert.equal(sandbox.effectiveIntent(), 'focus');
  focusEl.isConnected = false;
  assert.equal(sandbox.effectiveIntent(), 'hover');
  hoverEl.isConnected = false;
  assert.equal(sandbox.effectiveIntent(), '');
});

test('active slide falls back when its item is missing from items', () => {
  const activated = [];
  const sandbox = {
    state: { itemMap: { 2: { id: 2 } } },
    activeSlide() {
      return { dataset: { id: '1' } };
    },
    slides() {
      return [{ dataset: { id: '1' } }, { dataset: { id: '2' } }];
    },
    activateSlide(id) {
      activated.push(id);
    },
    console: { warn() {} },
  };
  vm.createContext(sandbox);
  vm.runInContext(extractFunction(sceneSource, 'ensureActiveEntry', 'syncSceneData'), sandbox);

  sandbox.ensureActiveEntry();

  assert.deepEqual(activated, ['2']);
});

test('dock uses the unified NovaData model instead of DOM pickers', () => {
  assert.doesNotMatch(sceneSource, /function pickDockActions/);
  assert.doesNotMatch(sceneSource, /function pickCompareAction/);
  assert.doesNotMatch(sceneSource, /function pickInvoiceAction/);

  const body = extractFunction(sceneSource, 'renderDock', 'spinActive');
  assert.match(body, /buildPurchaseActions/);
  assert.match(body, /splitPurchaseActions/);
  assert.match(body, /data-dock="details"/);
  assert.match(body, /data-action-key=/);
});

test('OLED screws are mounted on bezel outside the display', () => {
  const screws = [];
  function FakeMesh(geometry, material) {
    return {
      geometry,
      material,
      rotation: { x: 0 },
      position: {
        set(x, y, z) {
          this.x = x;
          this.y = y;
          this.z = z;
        },
      },
    };
  }
  const constants = {};
  const readConstant = (name) => {
    if (name in constants) return constants[name];
    const match = sceneSource.match(new RegExp(`var ${name} = ([^;]+);`));
    assert.ok(match, `${name} must exist`);
    const deps = Object.keys(constants);
    const value = new Function(...deps, `return (${match[1]});`)(...deps.map((k) => constants[k]));
    constants[name] = value;
    return value;
  };
  ['PALLET_BASE_Y', 'PALLET_H', 'CRATE_H', 'CRATE_D'].forEach(readConstant);
  ['CRATE_BOTTOM_Y', 'CRATE_TOP_Y', 'CRATE_TUB_TOP_Y', 'SCREEN_CENTER_Y'].forEach(readConstant);
  const crateD = constants.CRATE_D;
  const front = crateD / 2;
  const bezelOffset = Number(
    sceneSource.match(/bezel\.position\.set\(0, SCREEN_CENTER_Y, front \+ ([\d.]+)\);/)[1],
  );
  const screwGeoMatch = sceneSource.match(
    /screwGeo: new THREE\.CylinderGeometry\(([\d.]+), [\d.]+, ([\d.]+), \d+\)/,
  );
  const screenGeoMatch = sceneSource.match(
    /screenGeo: new THREE\.PlaneGeometry\(([\d.]+), ([\d.]+)\)/,
  );
  const bezelGeoMatch = sceneSource.match(
    /bezelGeo: new THREE\.RoundedBoxGeometry\(([\d.]+), ([\d.]+), ([\d.]+), \d+, ([\d.]+)\)/,
  );
  const screwRadius = Number(screwGeoMatch[1]);
  const screwHalfLength = Number(screwGeoMatch[2]) / 2;
  const screenCenterY = constants.SCREEN_CENTER_Y;
  const screenHalfW = Number(screenGeoMatch[1]) / 2;
  const screenHalfH = Number(screenGeoMatch[2]) / 2;
  const bezelHalfW = Number(bezelGeoMatch[1]) / 2;
  const bezelHalfH = Number(bezelGeoMatch[2]) / 2;
  const bezelDepth = Number(bezelGeoMatch[3]);
  const bezelCornerRadius = Math.min(Number(bezelGeoMatch[4]), bezelDepth / 2);
  const bezelFrontZ = front + bezelOffset + bezelDepth / 2;

  const sandbox = {
    THREE: { Mesh: FakeMesh },
    q: { screws: true },
    s: { screwMat: {} },
    screwMat: {},
    group: {
      add(mesh) {
        screws.push(mesh);
      },
    },
    front,
    SCREEN_CENTER_Y: constants.SCREEN_CENTER_Y,
    Math,
  };
  vm.createContext(sandbox);
  vm.runInContext(extractBracedBlock(sceneSource, 'if (q.screws)'), sandbox);

  assert.equal(screws.length, 4);
  for (const screw of screws) {
    const { x, y, z } = screw.position;
    const dx = Math.abs(x);
    const dy = Math.abs(y - screenCenterY);
    const outsideScreen = dx - screwRadius >= screenHalfW || dy - screwRadius >= screenHalfH;
    const innerX = Math.max(0, dx - (bezelHalfW - bezelCornerRadius));
    const innerY = Math.max(0, dy - (bezelHalfH - bezelCornerRadius));
    const cornerDistance = Math.hypot(innerX, innerY);
    assert.equal(outsideScreen, true, `screw at ${x},${y} overlaps OLED`);
    assert.ok(
      cornerDistance + screwRadius <= bezelCornerRadius + 1e-9,
      `screw at ${x},${y} falls outside the rounded bezel`,
    );
    assert.ok(z - screwHalfLength < bezelFrontZ, 'screw must be embedded in the bezel');
    assert.ok(z + screwHalfLength > bezelFrontZ, 'screw must protrude from the bezel');
  }
});

test('carousel layout keeps every visible box above the floor', () => {
  const readConstant = (name, scope = {}) => {
    const match = sceneSource.match(new RegExp(`var ${name} = ([^;]+);`));
    assert.ok(match, `${name} must exist`);
    const keys = Object.keys(scope);
    return Number(new Function(...keys, `return (${match[1]});`)(...keys.map((k) => scope[k])));
  };
  const palletBaseY = readConstant('PALLET_BASE_Y');
  const palletH = readConstant('PALLET_H');
  const crateBottomY = readConstant('CRATE_BOTTOM_Y', {
    PALLET_BASE_Y: palletBaseY,
    PALLET_H: palletH,
  });
  const heroScale = readConstant('HERO_SCALE');
  const sideScale = readConstant('SIDE_SCALE');
  const targetYExpr = sceneSource.match(/var targetY\s*=\s*([\s\S]*?);/)[1];
  const targetScaleExpr = sceneSource.match(/var targetScale = Math\.max\(([\s\S]*?)\);/)[1];
  const targetY = new Function(
    'archSmooth',
    'absOffset',
    'PALLET_BASE_Y',
    'CRATE_BOTTOM_Y',
    'targetScale',
    `return (${targetYExpr});`,
  );
  const targetScale = new Function(
    'archSmooth',
    'absOffset',
    'HERO_SCALE',
    'SIDE_SCALE',
    `return Math.max(${targetScaleExpr});`,
  );
  const floor = -1.01;
  const tolerance = 0.002;

  [0, 1, 2].forEach((absOffset) => {
    const arch = Math.min(1, absOffset);
    const archSmooth = arch * arch * (3 - 2 * arch);
    const scale = targetScale(archSmooth, absOffset, heroScale, sideScale);
    const y = targetY(archSmooth, absOffset, palletBaseY, crateBottomY, scale);
    const localBottom = absOffset === 0 ? palletBaseY : crateBottomY;
    const bottom = y + localBottom * scale;
    assert.ok(
      bottom >= floor - tolerance,
      `offset ${absOffset} bottom ${bottom} is below the floor`,
    );
  });

  assert.ok(
    Math.abs(
      targetY(0, 0, palletBaseY, crateBottomY, heroScale) + palletBaseY * heroScale - floor,
    ) < 0.01,
    'hero must sit on the floor',
  );
});

test('intentFor maps unified action keys to screen intents', () => {
  const chunk = extractFunction(sceneSource, 'intentFor', 'effectiveIntent');
  const sandbox = { state: {} };
  vm.createContext(sandbox);
  vm.runInContext(chunk, sandbox);

  const btn = (attrs) => ({
    getAttribute: (name) => attrs[name] || null,
    textContent: '',
    classList: { contains: () => false },
  });

  assert.equal(sandbox.intentFor(btn({ 'data-action-key': 'approve_terms' })), 'approve');
  assert.equal(sandbox.intentFor(btn({ 'data-action-key': 'send_to_rework' })), 'rework');
  assert.equal(sandbox.intentFor(btn({ 'data-action-key': 'reject_invoice' })), 'reject');
  assert.equal(sandbox.intentFor(btn({ 'data-action-key': 'invoice' })), 'invoice');
  assert.equal(sandbox.intentFor(btn({ 'data-action-key': 'fill' })), 'stage');
  assert.equal(sandbox.intentFor(btn({ 'data-dock': 'details' })), 'details');
});

test('onPointerUp activates inactive box without opening modal, opens active box', () => {
  const chunk = extractFunction(sceneSource, 'onPointerUp', 'onPointerCancel');
  let hitId = '2';
  let currentActive = '1';
  const activated = [];
  const opened = [];
  let frameRequests = 0;

  const sandbox = {
    Math,
    _vec2: { set() {} },
    state: {
      activePointerId: 1,
      isDragging: true,
      dragMoved: false,
      userDragYaw: 0.4,
      userDragPitch: 0.2,
      hoverCassetteId: '2',
      camera: {},
      raycastList: [{}],
      raycaster: {
        setFromCamera() {},
        intersectObjects() {
          return [{ object: { userData: { requestId: hitId } } }];
        },
      },
      domEl: {
        getBoundingClientRect: () => ({
          left: 0,
          right: 200,
          top: 0,
          bottom: 200,
          width: 200,
          height: 200,
        }),
      },
    },
    activeId: () => currentActive,
    activateSlide: (id) => activated.push(id),
    openViewModal: (id) => opened.push(id),
    requestFrame: () => {
      frameRequests += 1;
    },
  };

  vm.createContext(sandbox);
  vm.runInContext(chunk, sandbox);

  // Клик по неактивному боксу: перемещается на паллет, но не открывается.
  sandbox.onPointerUp({ pointerId: 1, clientX: 100, clientY: 100 });
  assert.deepEqual(activated, ['2']);
  assert.deepEqual(opened, []);
  assert.equal(sandbox.state.hoverCassetteId, '');
  assert.equal(sandbox.state.userDragYaw, 0);
  assert.equal(sandbox.state.userDragPitch, 0);
  assert.equal(frameRequests, 1);

  // Повторный клик по уже активному боксу на паллете: открывает просмотр.
  currentActive = '2';
  sandbox.state.activePointerId = 1;
  sandbox.state.isDragging = true;
  sandbox.state.dragMoved = false;
  sandbox.onPointerUp({ pointerId: 1, clientX: 100, clientY: 100 });
  assert.deepEqual(activated, ['2']);
  assert.deepEqual(opened, ['2']);
  assert.equal(frameRequests, 2);
});

test('two-phase detail opening sequences latches, lid, and interior cases smoothly', () => {
  const sandbox = { Math };
  vm.createContext(sandbox);
  vm.runInContext(extractFunction(sceneSource, 'nearestRepIndex', 'stepUserMotion'), sandbox);
  const { latchOpenAngle, lidOpenAngle, casesLiftOffset } = sandbox;

  assert.equal(latchOpenAngle(0), 0);
  assert.equal(lidOpenAngle(0), 0);
  assert.equal(casesLiftOffset(0), 0);

  // Фаза 1: сначала откидываются скобы, крышка и кейсы ещё на месте.
  assert.ok(latchOpenAngle(0.1) > 0);
  assert.equal(lidOpenAngle(0.1), 0);
  assert.equal(casesLiftOffset(0.1), 0);

  // Фаза 2: скобы открыты полностью, крышка идёт вверх, кейсы ещё ждут.
  assert.equal(latchOpenAngle(0.25), 0.55);
  assert.ok(lidOpenAngle(0.25) > 0 && lidOpenAngle(0.25) < 1.05);
  assert.equal(casesLiftOffset(0.25), 0);

  // Финиш: точные целевые значения без overshoot.
  assert.equal(latchOpenAngle(1), 0.55);
  assert.equal(lidOpenAngle(1), 1.05);
  assert.equal(casesLiftOffset(1), 0.04);

  // Монотонность на всём интервале.
  let prevLatch = 0;
  let prevLid = 0;
  let prevCases = 0;
  for (let i = 1; i <= 50; i += 1) {
    const t = i / 50;
    const l = latchOpenAngle(t);
    const d = lidOpenAngle(t);
    const c = casesLiftOffset(t);
    assert.ok(l >= prevLatch - 1e-12);
    assert.ok(d >= prevLid - 1e-12);
    assert.ok(c >= prevCases - 1e-12);
    prevLatch = l;
    prevLid = d;
    prevCases = c;
  }
});

test('stepSpawnT settles to 1 idle-safely and stepAdaptiveRatio recovers upward', () => {
  const sandbox = { Math };
  vm.createContext(sandbox);
  vm.runInContext(extractFunction(sceneSource, 'nearestRepIndex', 'stepUserMotion'), sandbox);
  const { stepSpawnT, stepAdaptiveRatio, applySlotFade } = sandbox;

  assert.equal(stepSpawnT(0, 0.2, true), 1, 'reduced motion snaps spawn immediately');
  let s = 0;
  for (let i = 0; i < 120 && s < 1; i += 1) {
    s = stepSpawnT(s, 0.2, false);
  }
  assert.equal(s, 1, 'spawnT must converge exactly to 1');

  const lowered = stepAdaptiveRatio(1.5, 1.5, 0.032);
  assert.ok(lowered < 1.5 && lowered >= 0.65, 'heavy frames reduce pixelRatio');
  assert.equal(stepAdaptiveRatio(lowered, 1.5, 0.02), lowered, 'neutral band keeps ratio');
  const recovered = stepAdaptiveRatio(lowered, 1.5, 0.014);
  assert.ok(recovered > lowered && recovered <= 1.5, 'smooth frames recover pixelRatio');

  // applySlotFade переводит полностью видимый бокс в opaque pass и сохраняет depthWrite=true при fade < 1 (без X-ray просвечивания).
  const mat = { opacity: 1, transparent: true, depthWrite: false };
  const cassette = { fadeMats: [mat], lastFadeOpacity: 0.5 };
  applySlotFade(cassette, 1);
  assert.equal(mat.transparent, false);
  assert.equal(mat.depthWrite, true);
  applySlotFade(cassette, 0.4);
  assert.equal(mat.transparent, true);
  assert.equal(mat.depthWrite, true);
});

test('LOD makePartBox simplifies tiny bevels on lowDetail and syncCassettes defers hidden OLED redraws', () => {
  const calls = [];
  const sandbox = {
    Math,
    THREE: {
      BoxGeometry: function BoxGeometry(w, h, d) {
        calls.push(['box', w, h, d]);
        return { kind: 'box' };
      },
      RoundedBoxGeometry: function RoundedBoxGeometry(w, h, d, segs, radius) {
        calls.push(['rounded', w, h, d, segs, radius]);
        return { kind: 'rounded', segs };
      },
    },
  };
  vm.createContext(sandbox);
  vm.runInContext(
    extractFunction(sceneSource, 'makePartBox', 'buildIndustrialPalletGeometries'),
    sandbox,
  );

  assert.equal(sandbox.makePartBox(0.1, 0.05, 0.03, 1, 0.01, true).kind, 'box');
  assert.equal(sandbox.makePartBox(0.1, 0.05, 0.03, 1, 0.01, false).kind, 'rounded');
  assert.equal(sandbox.makePartBox(1.9, 1.2, 0.14, 2, 0.035, true).segs, 1);
  assert.equal(sandbox.makePartBox(1.9, 1.2, 0.14, 2, 0.035, false).segs, 2);

  // Скрытая кассета при изменении данных не перерисовывает canvas синхронно, а ставит screenDirty,
  // обновляет цвет/срочность LED и запускает световой прогон при смене stageId.
  let screenDraws = 0;
  const waves = [];
  const hiddenCassette = {
    id: '5',
    signature: 'v1',
    lastStageId: 'ST-01',
    screenDirty: false,
    ledColor: '#B0B2B5',
    ledUrgency: 'normal',
    ledDirty: false,
    group: { visible: false },
  };
  const syncSandbox = {
    state: {
      entries: [{ id: '5', item: { id: 5, stageId: 'ST-02' } }],
      cassetteMap: new Map([['5', hiddenCassette]]),
      scene: { remove() {} },
      shared: {},
      cassetteList: [],
    },
    requestSignature: () => 'v2',
    screenIntentFor: () => '',
    urgencyLevelFor: () => 'soon',
    triggerLedWave: (c, color, dur) => waves.push({ id: c.id, color, dur }),
    updateScreen: () => {
      screenDraws += 1;
    },
    createCassette() {},
    window: { NovaData: { getNovaStageMeta: () => ({ color: '#22c55e' }) } },
  };
  vm.createContext(syncSandbox);
  vm.runInContext(extractFunction(sceneSource, 'syncCassettes', 'createCassette'), syncSandbox);
  syncSandbox.syncCassettes();
  assert.equal(screenDraws, 0, 'hidden cassette must defer OLED redraw until visible');
  assert.equal(hiddenCassette.screenDirty, true);
  assert.equal(hiddenCassette.ledColor, '#22c55e', 'LED color stays synced with stage metadata');
  assert.equal(hiddenCassette.ledUrgency, 'soon');
  assert.equal(hiddenCassette.ledDirty, true);
  assert.equal(waves.length, 1, 'stage change triggers LED wave');
  assert.equal(waves[0].color, '#22c55e');
});

test('iGPU detection routes integrated graphics to low tier and LED urgency + wave stay idle-safe', () => {
  const igpuReMatch = sceneSource.match(/var IGPU_RE\s*=\s*([\s\S]*?);/);
  assert.ok(igpuReMatch, 'IGPU_RE must exist');
  const qSandbox = {
    IGPU_RE: new Function(`return ${igpuReMatch[1]};`)(),
    navigator: { hardwareConcurrency: 12, deviceMemory: 16 },
    window: { matchMedia: () => ({ matches: false }) },
  };
  vm.createContext(qSandbox);
  vm.runInContext(extractFunction(sceneSource, 'detectQuality', 'prefersReducedMotion'), qSandbox);

  assert.equal(qSandbox.detectQuality(true, 'NVIDIA RTX 4090'), 'software');
  assert.equal(qSandbox.detectQuality(false, 'ANGLE (Intel, Intel(R) UHD Graphics 630)'), 'low');
  assert.equal(qSandbox.detectQuality(false, 'AMD Radeon(TM) Graphics'), 'low');
  assert.equal(qSandbox.detectQuality(false, 'NVIDIA GeForce RTX 4070'), 'high');

  // Срочность и световой прогон LED.
  const now = Date.UTC(2026, 11, 16, 12, 0, 0);
  const ledSandbox = {
    Math,
    Date,
    Number,
    actualFields: { deadlineZakup: 'deadline' },
    window: {},
  };
  vm.createContext(ledSandbox);
  vm.runInContext(extractFunction(sceneSource, 'hexToRgba', 'toCompatiblePart'), ledSandbox);
  vm.runInContext(extractFunction(sceneSource, 'nearestRepIndex', 'stepUserMotion'), ledSandbox);

  assert.equal(
    ledSandbox.urgencyLevelFor({ deadline: new Date(now - 3600000).toISOString() }, now),
    'overdue',
  );
  assert.equal(
    ledSandbox.urgencyLevelFor({ deadline: new Date(now + 2 * 86400000).toISOString() }, now),
    'soon',
  );
  assert.equal(
    ledSandbox.urgencyLevelFor({ deadline: new Date(now + 7 * 86400000).toISOString() }, now),
    'normal',
  );

  // stepLedWave доходит ровно до 1 за конечное число кадров и снапится при reducedMotion.
  assert.equal(ledSandbox.stepLedWave(0, 0.016, 0.65, true), 1);
  let t = 0;
  for (let i = 0; i < 60 && t < 1; i += 1) {
    t = ledSandbox.stepLedWave(t, 1 / 60, 0.65, false);
  }
  assert.equal(t, 1, 'LED wave must finish cleanly at 1 so tick returns to idle');

  // drawLedCanvas рисует 8 сегментов + ядра и различает urgent/normal цвета.
  const fills = [];
  const fakeCanvas = {
    width: 64,
    height: 8,
    getContext: () => ({
      clearRect() {},
      set fillStyle(v) {
        this._f = v;
      },
      fillRect() {
        fills.push(this._f);
      },
    }),
  };
  ledSandbox.drawLedCanvas(fakeCanvas, '#003594', 'overdue', 1, 1, '#003594');
  assert.ok(
    fills.some((c) => c.includes('239,68,68')),
    'overdue LED uses red alert segments',
  );
  fills.length = 0;
  ledSandbox.drawLedCanvas(fakeCanvas, '#003594', 'soon', 1, 1, '#003594');
  assert.ok(
    fills.some((c) => c.includes('245,158,11')),
    'soon deadline LED uses amber segments',
  );
});

test('hover intent debounce avoids repainting OLED on rapid button sweeps and dispose cleans cloned mats', () => {
  let scheduledFn = null;
  let clears = 0;
  const applied = [];
  const sandbox = {
    state: { intentTimer: null, disposed: false },
    clearTimeout(id) {
      if (id) clears += 1;
    },
    setTimeout(fn) {
      scheduledFn = fn;
      return clears + 1;
    },
    effectiveIntent: () => 'approve',
    setScreenIntent(key) {
      applied.push(key);
    },
  };
  vm.createContext(sandbox);
  vm.runInContext(extractFunction(sceneSource, 'scheduleHoverIntent', 'stagePagerInfo'), sandbox);

  sandbox.scheduleHoverIntent();
  sandbox.scheduleHoverIntent();
  sandbox.scheduleHoverIntent();
  assert.equal(applied.length, 0, 'rapid hover sweep must not repaint synchronously');
  assert.ok(clears >= 2, 'previous pending hover timers must be cancelled');
  scheduledFn();
  assert.deepEqual(applied, ['approve']);

  // Проверка очистки клонированных материалов и новых геометрий в dispose().
  const disposeBody = extractFunction(sceneSource, 'dispose', 'filterByStage');
  assert.match(disposeBody, /c\.fadeMats/);
  assert.match(disposeBody, /c\.shadowMat/);
  assert.match(disposeBody, /'ledGeo'/);
  assert.match(disposeBody, /'lidLatchesGeo'/);
  assert.match(disposeBody, /'interiorCasesHwGeo'/);
});
