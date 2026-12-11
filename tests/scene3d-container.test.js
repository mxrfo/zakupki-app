const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const sceneSource = fs.readFileSync(
  path.join(__dirname, '..', 'src', 'js', 'ui', 'nova-port', 'scene3d.js'),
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
  vm.runInContext(extractFunction(sceneSource, 'syncCassettes', 'attachPalletLogo'), sandbox);

  sandbox.syncCassettes();

  assert.deepEqual(renderedIntents, ['invoice']);
});

test('screen signature tracks invoice name changes inside file objects', () => {
  const utilsSource = fs.readFileSync(
    path.join(__dirname, '..', 'src', 'js', 'core', 'utils.js'),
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
  vm.runInContext(extractFunction(sceneSource, 'syncCassettes', 'attachPalletLogo'), sandbox);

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
  const sandbox = {
    THREE: { Mesh: FakeMesh },
    q: { screws: true },
    s: { screwMat: {} },
    group: {
      add(mesh) {
        screws.push(mesh);
      },
    },
    front: 0.65,
    Math,
  };
  vm.createContext(sandbox);
  vm.runInContext(extractBracedBlock(sceneSource, 'if (q.screws)'), sandbox);

  const screwRadius = 0.018;
  const screenCenterY = -0.05;
  const screenHalfW = 0.8;
  const screenHalfH = 0.5;
  const bezelHalfW = 0.85;
  const bezelHalfH = 0.54;

  assert.equal(screws.length, 4);
  for (const screw of screws) {
    const { x, y } = screw.position;
    const dx = Math.abs(x);
    const dy = Math.abs(y - screenCenterY);
    const outsideScreen = dx - screwRadius >= screenHalfW || dy - screwRadius >= screenHalfH;
    const insideBezel = dx + screwRadius <= bezelHalfW && dy + screwRadius <= bezelHalfH;
    assert.equal(outsideScreen, true, `screw at ${x},${y} overlaps OLED`);
    assert.equal(insideBezel, true, `screw at ${x},${y} falls outside bezel`);
  }
});
