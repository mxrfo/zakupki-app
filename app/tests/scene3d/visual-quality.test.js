const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const sceneSource = fs.readFileSync(
  path.join(__dirname, '..', '..', 'src', 'js', 'ui', 'nova-port', 'scene3d.js'),
  'utf8',
);
const cubeCss = fs.readFileSync(path.join(__dirname, '..', '..', 'src', 'css', 'cube.css'), 'utf8');

function extractFunction(source, name, nextName) {
  const start = source.indexOf(`function ${name}`);
  const end = source.indexOf(`function ${nextName}`, start + 1);
  assert.notEqual(start, -1, `${name} must exist`);
  assert.notEqual(end, -1, `${nextName} must follow ${name}`);
  return source.slice(start, end);
}

test('pallet materials, deck tint and hemisphere ground are lightened as specified', () => {
  const chassisAt = sceneSource.indexOf('palletChassisMat:');
  assert.notEqual(chassisAt, -1);
  const chassisBlock = sceneSource.slice(chassisAt, chassisAt + 260);
  assert.match(chassisBlock, /color: 0x2c333e/);
  assert.match(chassisBlock, /roughness: 0\.42/);
  assert.match(chassisBlock, /metalness: 0\.72/);

  const deckAt = sceneSource.indexOf('palletDeckMat:');
  assert.notEqual(deckAt, -1);
  const deckBlock = sceneSource.slice(deckAt, deckAt + 320);
  assert.match(deckBlock, /color: 0x4b5565/);
  assert.match(deckBlock, /bumpScale: 0\.022/);

  assert.ok(sceneSource.includes('0xd8d0c2'), 'hemisphere ground must be lighter than 0xc2bab2');
});

test('OLED bezel/screen shrink proportionally and screws stay outside the display', () => {
  assert.match(
    sceneSource,
    /bezelGeo: new THREE\.RoundedBoxGeometry\(1\.54, 0\.98, 0\.065, 3, 0\.04\)/,
  );
  assert.match(sceneSource, /screenGeo: new THREE\.PlaneGeometry\(1\.44, 0\.9\)/);
  assert.match(
    sceneSource,
    /screw\.position\.set\(sx \* 0\.74, SCREEN_CENTER_Y \+ sy \* 0\.45, front \+ 0\.068\)/,
  );
});

test('carousel compression keeps side OLEDs away from the edge arrows', () => {
  assert.match(sceneSource, /var STEP_X = 2\.5;/);
  const zLine = sceneSource.match(/var targetZ = ([^;]+);/);
  assert.ok(zLine, 'targetZ must exist');
  assert.match(zLine[1], /archSmooth \* 1\.35/);
  assert.match(zLine[1], /\* 1\.1$/);
  assert.match(sceneSource, /offset \* -0\.32 - 0\.05 \* sideSign/);

  const arrowAt = cubeCss.indexOf('.stage-arrow {');
  assert.notEqual(arrowAt, -1);
  const arrowBlock = cubeCss.slice(arrowAt, cubeCss.indexOf('}', arrowAt));
  assert.match(
    arrowBlock,
    /bottom: clamp\(32px, 14vh, 96px\)/,
    'arrows sit cleanly below the OLED band, not over it',
  );
  assert.doesNotMatch(arrowBlock, /translateY\(-50%\)/);
  assert.doesNotMatch(arrowBlock, /backdrop-filter:/);
});

test('body microtexture is shared, linear (no SRGB) and budgeted by QUALITY', () => {
  const bodyAt = sceneSource.indexOf('palletChassisMat:');
  assert.notEqual(bodyAt, -1);
  assert.ok(sceneSource.includes('bumpMap: s.bodyMicroTex'));
  assert.ok(sceneSource.includes('roughnessMap: s.bodyMicroTex'));
  assert.ok(sceneSource.includes('bumpScale: 0.005'));

  const microBlock = extractFunction(
    sceneSource,
    'createBodyMicroTexture',
    'createAlternativaLogoTexture',
  );
  assert.doesNotMatch(microBlock, /SRGBColorSpace/, 'bump/roughness texture must stay linear');
  assert.match(microBlock, /RepeatWrapping/);

  const procSizes = [...sceneSource.matchAll(/procTexSize: (\d+)/g)].map((m) => Number(m[1]));
  assert.deepEqual(procSizes, [256, 256, 512], 'software/low get quarter-size procedural textures');
});

test('stage pill text always has the higher contrast against its background', () => {
  const sandbox = { Math };
  vm.createContext(sandbox);
  vm.runInContext(extractFunction(sceneSource, 'parseHexColor', 'screenStageShortName'), sandbox);

  const pick = (meta) => sandbox.oledStagePillColors(meta).text;

  // Светлые стадии: тёмный текст, даже если meta.text ошибочно белый (кастомный цвет).
  assert.equal(pick({ color: '#B0B2B5', text: '#141414' }), '#141414');
  assert.equal(pick({ color: '#FFE100', text: '#ffffff' }), '#141414');
  // Тёмные стадии: белый текст, даже если meta.text ошибочно тёмный.
  assert.equal(pick({ color: '#003594', text: '#141414' }), '#ffffff');
  assert.equal(pick({ color: '#4B00FF', text: '#141414' }), '#ffffff');
  // Не-hex фон: прежнее поведение через meta.text.
  assert.equal(pick({ color: 'accent', text: '#123456' }), '#123456');
});

test('OLED short description is 46px and direction is separated from the section tag', () => {
  const drawBlock = extractFunction(sceneSource, 'drawScreenCanvas', 'parseHexColor');
  assert.match(drawBlock, /600 46px/);
  assert.match(drawBlock, /52 \+ badgeW \+ 36/, 'direction starts 36px after the section badge');
  assert.match(drawBlock, /pillColors\.frame/, 'stage pill draws a contrasting frame');
  assert.match(drawBlock, /strokeRect\(pillX \+ 1, pillY \+ 1, pillW - 2, pillH - 2\)/);
});

test('hover target gates and stepHoverT settles exactly on 0 and 1 (idle-safe)', () => {
  const sandbox = { Math };
  vm.createContext(sandbox);
  vm.runInContext(extractFunction(sceneSource, 'nearestRepIndex', 'stepUserMotion'), sandbox);
  const { hoverTargetFor, stepHoverT } = sandbox;

  assert.equal(hoverTargetFor(true, 0, false, false, false), 1);
  assert.equal(
    hoverTargetFor(true, 0.95, false, false, false),
    0,
    'hero slot has no hover approach',
  );
  assert.equal(hoverTargetFor(true, 0, true, false, false), 0, 'detail view disables hover');
  assert.equal(hoverTargetFor(true, 0, false, true, false), 0, 'drag disables hover');
  assert.equal(hoverTargetFor(true, 0, false, false, true), 0, 'reduced motion disables hover');
  assert.equal(hoverTargetFor(false, 0, false, false, false), 0);

  let up = 0;
  let framesUp = 0;
  while (up !== 1 && framesUp < 300) {
    const next = stepHoverT(up, 1, 0.2);
    assert.ok(next >= up && next <= 1, 'approach must be monotonic without overshoot');
    up = next;
    framesUp += 1;
  }
  assert.equal(up, 1, 'hover must settle exactly at 1');

  let down = 1;
  let framesDown = 0;
  while (down !== 0 && framesDown < 300) {
    const next = stepHoverT(down, 0, 0.2);
    assert.ok(next <= down && next >= 0, 'return must be monotonic without undershoot');
    down = next;
    framesDown += 1;
  }
  assert.equal(down, 0, 'hover must settle exactly at 0 so tick can go idle');
});

test('EVA foam is graphite with microtexture, pager status sits on a solid light backing', () => {
  const foamAt = sceneSource.indexOf('foamMat:');
  assert.notEqual(foamAt, -1);
  const foamBlock = sceneSource.slice(foamAt, foamAt + 320);
  assert.match(foamBlock, /color: 0x252b36/);
  assert.match(foamBlock, /bumpMap: bodyMicroTex/);

  const statusAt = cubeCss.indexOf('.stage-pager__status {');
  assert.notEqual(statusAt, -1);
  const statusBlock = cubeCss.slice(statusAt, cubeCss.indexOf('}', statusAt));
  assert.match(
    statusBlock,
    /background: var\(--surface\)/,
    'pager digits need a solid light backing',
  );
  assert.match(statusBlock, /border: 1px solid var\(--line-strong\)/);
  assert.doesNotMatch(statusBlock, /rgba\(251, 250, 249, 0\.92\)/);
});

test('updateScreen skips canvas redraw and texture upload when data is unchanged', () => {
  let draws = 0;
  const cassette = {
    id: '1',
    screenCanvas: {},
    screenTex: { needsUpdate: false },
    screenCacheKey: undefined,
  };
  const sandbox = {
    Math,
    Date,
    window: {
      NovaData: {
        isPurchaseOverdue() {
          return false;
        },
      },
    },
    actualFields: {},
    requestSignature(item) {
      return 'sig-' + item.id + '-' + item.title;
    },
    drawScreenCanvas() {
      draws += 1;
    },
    activeId() {
      return '1';
    },
    queueScreenMirror() {},
    screenMirrorTextFor() {
      return 'mirror';
    },
  };
  vm.createContext(sandbox);
  vm.runInContext(
    extractFunction(sceneSource, 'screenCacheKeyFor', 'updateScreen') +
      extractFunction(sceneSource, 'updateScreen', 'setScreenIntent'),
    sandbox,
  );

  const item = { id: 1, title: 'A' };
  sandbox.updateScreen(cassette, item, '');
  sandbox.updateScreen(cassette, item, '');
  assert.equal(draws, 1, 'unchanged data must not repaint the OLED canvas');

  sandbox.updateScreen(cassette, item, 'invoice');
  assert.equal(draws, 2, 'intent change must repaint');

  item.title = 'B';
  sandbox.updateScreen(cassette, item, 'invoice');
  assert.equal(draws, 3, 'data change must repaint');
});

test('screenStageShortName in data.js and scene3d.js maps ST-02 «расчет» to СБОР ДАННЫХ, not СЧЁТ', () => {
  const dataSource = fs.readFileSync(
    path.join(__dirname, '..', '..', 'src', 'js', 'ui', 'nova-port', 'data.js'),
    'utf8',
  );
  const dataSandbox = { window: {} };
  vm.createContext(dataSandbox);
  vm.runInContext(dataSource, dataSandbox);

  const sceneSandbox = { window: {} };
  vm.createContext(sceneSandbox);
  vm.runInContext(extractFunction(sceneSource, 'screenStageShortName', 'hexToRgba'), sceneSandbox);

  const cases = [
    ['Создание запроса', 'СОЗДАНИЕ'],
    ['Сбор данных и расчет', 'СБОР ДАННЫХ'],
    ['Согласование условий', 'СОГЛАСОВАНИЕ'],
    ['Корректировка данных', 'КОРРЕКТИРОВКА'],
    ['Загрузка входящего счёта', 'ЗАГРУЗКА'],
    ['Обработка входящего счёта', 'СЧЁТ'],
    ['Получение заказа', 'ПОЛУЧЕНИЕ'],
    ['Исполнен', 'ВЫПОЛНЕНО'],
    ['Отменено', 'ОТМЕНЕНО'],
  ];

  for (const [label, expected] of cases) {
    assert.equal(
      dataSandbox.window.NovaData.screenStageShortName(label),
      expected,
      `data.js: "${label}"`,
    );
    assert.equal(sceneSandbox.screenStageShortName({ label }), expected, `scene3d.js: "${label}"`);
  }
});
