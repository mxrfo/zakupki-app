const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const sceneSource = fs.readFileSync(
  path.join(__dirname, '..', '..', 'src', 'js', 'ui', 'nova-port', 'scene3d.js'),
  'utf8',
);
const cubeCss = fs.readFileSync(path.join(__dirname, '..', '..', 'src', 'css', 'cube.css'), 'utf8');

function blockOf(css, selector) {
  const start = css.indexOf(`${selector} {`);
  assert.notEqual(start, -1, `${selector} must exist`);
  const open = css.indexOf('{', start);
  let depth = 0;
  for (let i = open; i < css.length; i += 1) {
    if (css[i] === '{') depth += 1;
    if (css[i] === '}') depth -= 1;
    if (depth === 0) return css.slice(start, i + 1);
  }
  assert.fail(`${selector} must close`);
}

function maskStops(block) {
  const match = block.match(/mask-image:\s*linear-gradient\(90deg,([^)]+)\)/);
  assert.ok(match, 'linear-gradient mask required');
  return match[1];
}

test('canvas edge mask fades the outer 12% and leaves hero fully opaque', () => {
  const canvas = blockOf(cubeCss, '.stage-canvas');
  assert.match(canvas, /-webkit-mask-image:/, 'Safari prefix required like the 2D carousel');
  const stops = maskStops(canvas);
  assert.match(stops, /transparent 0/);
  assert.match(stops, /#000 12%/);
  assert.match(stops, /#000 88%/);
  assert.match(stops, /transparent 100%/);

  // Hero OLED заканчивается максимум на ~82% ширины (aspect 0.55), при
  // aspect >= 1.35 — на ~74%, тело hero/паллеты — до ~87%: зона от 88% их не режет.
  const blackFrom = Number([...stops.matchAll(/#000 (\d+)%/g)][1][1]);
  assert.ok(blackFrom >= 88, `fade must start at >=88%, got ${blackFrom}%`);

  // Маска только на canvas: wrap (overflow) и стрелки внутри него не маскируются.
  assert.doesNotMatch(blockOf(cubeCss, '.stage-canvas-wrap'), /mask-image/);
});

test('narrow screens use a tighter 8% edge fade that still spares the hero OLED', () => {
  const mediaAt = cubeCss.indexOf('@media (max-width: 767px)');
  assert.notEqual(mediaAt, -1);
  assert.ok(mediaAt < cubeCss.indexOf('@media (max-height: 500px)'));
  const media = cubeCss.slice(mediaAt);
  const canvas = blockOf(media, '.stage-canvas');
  const stops = maskStops(canvas);
  assert.match(stops, /#000 8%/);
  assert.match(stops, /#000 92%/);
});

test('tick derives visibility from fade and applies it to per-cassette materials', () => {
  assert.match(sceneSource, /var FADE_SPAN = 0\.45;/);
  assert.match(
    sceneSource,
    /var fadeOpacity = slotFadeOpacity\(absOffset, VISIBLE_RANGE, FADE_SPAN\);/,
  );
  assert.match(sceneSource, /cassette\.slotVisible = fadeOpacity > 0;/);
  assert.match(sceneSource, /applySlotFade\(cassette, fadeOpacity\)/);

  // Общие материалы клонируются на кассету — иначе opacity гасила бы все боксы сразу.
  for (const name of [
    'foamMat',
    'casesMat',
    'strapMat',
    'hardwareMat',
    'logoMat',
    'bezelMat',
    'screwMat',
    'shadowMat',
  ]) {
    assert.ok(sceneSource.includes(`s.${name}.clone()`), `${name} must be cloned per cassette`);
  }
  const fadeMatsAt = sceneSource.indexOf('fadeMats: [');
  assert.notEqual(fadeMatsAt, -1);
  const fadeMats = sceneSource.slice(fadeMatsAt, sceneSource.indexOf(']', fadeMatsAt));
  for (const name of ['bodyMat', 'screenMat', 'logoMat', 'bezelMat']) {
    assert.ok(fadeMats.includes(name), `fadeMats must include ${name}`);
  }

  // Клоны прозрачны с создания: переключения флага в кадре нет.
  const bodyAt = sceneSource.indexOf('var bodyMat = new THREE.MeshStandardMaterial({');
  assert.match(sceneSource.slice(bodyAt, bodyAt + 700), /transparent: true/);
  assert.match(sceneSource, /toneMapped: false,\s*\n\s*transparent: true/);
});

test('cassette removal keeps cloned materials from disposing shared textures', () => {
  assert.match(sceneSource, /sharedTexs\.has\(child\.material\.map\)/);
  assert.match(sceneSource, /v && v\.isTexture/);
});
