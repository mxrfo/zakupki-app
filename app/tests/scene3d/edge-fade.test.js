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

test('stage canvas does not chop outer crates with a 2D CSS edge mask', () => {
  const canvas = blockOf(cubeCss, '.stage-canvas');
  assert.doesNotMatch(canvas, /mask-image:/);
  assert.doesNotMatch(canvas, /-webkit-mask-image:/);

  const mediaAt = cubeCss.indexOf('@media (max-width: 767px)');
  assert.notEqual(mediaAt, -1);
  const media = cubeCss.slice(mediaAt);
  assert.doesNotMatch(media, /mask-image:/);
});

test('3D ribbon uses curved depth arc, atmospheric Three.Fog fade, and per-cassette materials', () => {
  assert.match(sceneSource, /scene\.fog = new THREE\.Fog\(/);
  assert.match(sceneSource, /var outerDepth = outer \* 1\.45;/);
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

  const bodyAt = sceneSource.indexOf('var bodyMat = new THREE.MeshStandardMaterial({');
  assert.match(sceneSource.slice(bodyAt, bodyAt + 700), /transparent: true/);
  assert.match(sceneSource, /toneMapped: false,\s*\n\s*transparent: true/);
});

test('cassette removal keeps cloned materials from disposing shared textures', () => {
  assert.match(sceneSource, /sharedTexs\.has\(child\.material\.map\)/);
  assert.match(sceneSource, /v && v\.isTexture/);
});
