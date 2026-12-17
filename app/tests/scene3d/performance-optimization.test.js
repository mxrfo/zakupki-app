const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const sceneSource = fs.readFileSync(
  path.join(__dirname, '..', '..', 'src', 'js', 'ui', 'nova-port', 'scene3d.js'),
  'utf8',
);

function extractFunction(source, name, nextName) {
  const start = source.indexOf(`function ${name}`);
  const end = source.indexOf(`function ${nextName}`, start + 1);
  assert.notEqual(start, -1, `${name} must exist`);
  assert.notEqual(end, -1, `${nextName} must follow ${name}`);
  return source.slice(start, end);
}

test('QUALITY.low включает чёткие on-demand тени 512×512 с плотным фрустумом', () => {
  const lowMatch = sceneSource.match(/low:\s*\{([\s\S]*?)\},/);
  assert.ok(lowMatch, 'QUALITY.low must exist');
  assert.match(lowMatch[1], /shadows:\s*true/);
  assert.match(lowMatch[1], /shadowMapSize:\s*512/);

  assert.match(sceneSource, /renderer\.shadowMap\.autoUpdate\s*=\s*false/);
  assert.match(sceneSource, /keyLight\.shadow\.camera\.left\s*=\s*-2\.35/);
  assert.match(sceneSource, /keyLight\.shadow\.camera\.right\s*=\s*2\.35/);
  assert.match(sceneSource, /keyLight\.shadow\.normalBias\s*=\s*0\.018/);
});

test('закрытые боксы объединяются в 3 draw call (closedGroup) и корректно освобождаются в dispose', () => {
  assert.match(sceneSource, /closedBodyGeo:\s*closedBodyGeo/);
  assert.match(sceneSource, /closedStrapsGeo:\s*closedStrapsGeo/);
  assert.match(sceneSource, /closedHardwareGeo:\s*closedHardwareGeo/);
  assert.match(sceneSource, /addMesh\(s\.closedBodyGeo, bodyMat, closedGroup, true\)/);
  assert.match(sceneSource, /addMesh\(s\.closedStrapsGeo, strapMat, closedGroup, false\)/);
  assert.match(sceneSource, /addMesh\(s\.closedHardwareGeo, hardwareMat, closedGroup, false\)/);
  assert.match(sceneSource, /openGroup\.visible\s*=\s*false/);

  const disposeBody = extractFunction(sceneSource, 'dispose', 'filterByStage');
  assert.match(disposeBody, /'closedBodyGeo'/);
  assert.match(disposeBody, /'closedStrapsGeo'/);
  assert.match(disposeBody, /'closedHardwareGeo'/);
});

test('матовые и вспомогательные материалы используют лёгкие Lambert/Phong вместо PBR', () => {
  assert.match(sceneSource, /palletBrandMat:\s*new THREE\.MeshLambertMaterial/);
  assert.match(sceneSource, /strapMat:\s*new THREE\.MeshLambertMaterial/);
  assert.match(sceneSource, /logoMat:\s*new THREE\.MeshLambertMaterial/);
  assert.match(sceneSource, /bezelMat:\s*new THREE\.MeshPhongMaterial/);
  assert.match(sceneSource, /casesMat:\s*new THREE\.MeshPhongMaterial/);
  assert.match(sceneSource, /screwMat:\s*new THREE\.MeshPhongMaterial/);
  assert.match(sceneSource, /hardwareMat:\s*lowDetail\s*\?\s*new THREE\.MeshPhongMaterial/);
});

test('статичные дочерние меши замораживают матрицу (matrixAutoUpdate = false)', () => {
  const sandbox = {};
  vm.createContext(sandbox);
  vm.runInContext(
    extractFunction(sceneSource, 'freezeStaticMatrix', 'buildIndustrialPalletGeometries'),
    sandbox,
  );

  let updated = 0;
  const obj = {
    matrixAutoUpdate: true,
    updateMatrix() {
      updated += 1;
    },
  };
  sandbox.freezeStaticMatrix(obj);
  assert.equal(updated, 1);
  assert.equal(obj.matrixAutoUpdate, false);

  assert.match(sceneSource, /freezeStaticMatrix\(mesh\)/);
  assert.match(sceneSource, /freezeStaticMatrix\(ground\)/);
});

test('неактивные OLED-канвасы стартуют 1×1 и разворачиваются лениво в updateScreen', () => {
  assert.match(sceneSource, /screenCanvas\.width\s*=\s*1;\s*\n\s*screenCanvas\.height\s*=\s*1;/);

  let drawn = 0;
  const cassette = {
    id: '2',
    screenCanvas: { width: 1, height: 1 },
    screenTex: { needsUpdate: false },
    screenCacheKey: '',
  };
  const sandbox = {
    Math,
    SCREEN_W: 1024,
    SCREEN_H: 640,
    state: { config: { screenW: 1024 } },
    screenCacheKeyFor: () => 'k1',
    drawScreenCanvas: () => {
      drawn += 1;
    },
    activeId: () => '1',
    queueScreenMirror: () => {},
    screenMirrorTextFor: () => '',
  };
  vm.createContext(sandbox);
  vm.runInContext(extractFunction(sceneSource, 'updateScreen', 'setScreenIntent'), sandbox);

  sandbox.updateScreen(cassette, { id: 2 }, '');
  assert.equal(drawn, 1);
  assert.equal(cassette.screenCanvas.width, 1024);
  assert.equal(cassette.screenCanvas.height, 640);
  assert.equal(cassette.screenTex.needsUpdate, true);
});

test('ленивая инициализация WebGL не поднимает сцену в списке и запускает её при входе в 3D', () => {
  let initCalls = 0;
  const classes = new Set(['nova-table-view']);
  const sandbox = {
    state: { ready: false, disposed: false },
    document: {
      body: {
        classList: {
          contains: (name) => classes.has(name),
        },
      },
    },
    init: () => {
      initCalls += 1;
      sandbox.state.ready = true;
    },
  };
  vm.createContext(sandbox);
  vm.runInContext(extractFunction(sceneSource, 'is3DViewVisible', 'getStats'), sandbox);

  assert.equal(sandbox.is3DViewVisible(), false);
  assert.equal(sandbox.ensureInitializedFor3D(), false);
  assert.equal(initCalls, 0);

  classes.delete('nova-table-view');
  assert.equal(sandbox.is3DViewVisible(), true);
  assert.equal(sandbox.ensureInitializedFor3D(), true);
  assert.equal(initCalls, 1);

  // Повторный вызов не переинициализирует уже готовую сцену
  assert.equal(sandbox.ensureInitializedFor3D(), true);
  assert.equal(initCalls, 1);

  assert.match(sceneSource, /getStats:\s*getStats/);
});
