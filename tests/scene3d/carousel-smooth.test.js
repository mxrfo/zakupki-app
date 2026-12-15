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

function loadCarouselHelpers(extra = {}) {
  const sandbox = { Math, ...extra };
  vm.createContext(sandbox);
  vm.runInContext(extractFunction(sceneSource, 'nearestRepIndex', 'stepUserMotion'), sandbox);
  return sandbox;
}

function heroWeightAt(absOffset) {
  const arch = Math.min(1, absOffset);
  return 1 - arch * arch * (3 - 2 * arch);
}

test('nearest representative crosses the seam without offset teleport', () => {
  const { nearestRepIndex, wrappedCarouselOffset, carouselTargetRep } = loadCarouselHelpers();

  assert.equal(nearestRepIndex(0, 4, 5), 5);
  assert.equal(nearestRepIndex(0, 5, 5), 5);
  assert.equal(nearestRepIndex(4, 5, 5), 4);
  assert.equal(nearestRepIndex(2, 102, 5), 102);
  assert.equal(nearestRepIndex(3, 102, 5), 103);
  assert.equal(nearestRepIndex(0, -3, 5), -5);

  assert.equal(wrappedCarouselOffset(0, 4, 5), 1);
  assert.equal(wrappedCarouselOffset(0, 5, 5), 0);
  assert.equal(wrappedCarouselOffset(4, 5, 5), -1);
  assert.ok(Math.abs(wrappedCarouselOffset(0, 7.4, 5) - -2.4) < 1e-12);

  // Непрерывный проход через шов: offset меняется не быстрее самой позиции.
  let previous = null;
  for (let pos = 3.5; pos <= 5.001; pos += 0.25) {
    const offset = wrappedCarouselOffset(0, pos, 5);
    if (previous !== null) {
      assert.ok(Math.abs(offset - previous) <= 0.25 + 1e-9, `offset jump at pos=${pos}`);
      assert.ok(offset < previous, 'offset must keep moving toward the hero slot');
    }
    previous = offset;
  }

  // Цель через шов идёт вперёд к представителю 5, а не назад в канонический 0.
  assert.equal(carouselTargetRep(0, 4, 5, 1), 5);
  assert.equal(carouselTargetRep(4, 5, 5, -1), 4);
});

test('stepCarouselPos steps forward across the seam and settles canonical', () => {
  const { stepCarouselPos } = loadCarouselHelpers();

  let pos = 4;
  let settled = null;
  for (let i = 0; i < 200 && !settled; i += 1) {
    const stepped = stepCarouselPos(pos, 0, 5, 0.25, 1);
    if (stepped.moving) {
      assert.ok(stepped.pos >= 4, `pos teleported mid-flight: ${stepped.pos}`);
      assert.ok(stepped.pos < 5, `pos overshot the representative: ${stepped.pos}`);
      assert.equal(stepped.target, 5);
      pos = stepped.pos;
    } else {
      settled = stepped;
    }
  }
  assert.ok(settled, 'carousel must settle');
  assert.equal(settled.pos, 0, 'settled pos is canonical (offset-invariant)');

  // Реверс в другую сторону от канонического нуля уходит в отрицательного представителя.
  const backwards = stepCarouselPos(0, 4, 5, 0.25, -1);
  assert.equal(backwards.target, -1);
  assert.ok(backwards.pos < 0 && backwards.moving);
});

test('stepping next through every index settles at the active index, N=2 keeps direction', () => {
  const { stepCarouselPos, carouselTargetRep } = loadCarouselHelpers();

  let pos = 0;
  [1, 2, 3, 4, 0, 1].forEach((activeIdx) => {
    let settled = false;
    for (let i = 0; i < 500 && !settled; i += 1) {
      const stepped = stepCarouselPos(pos, activeIdx, 5, 0.25, 1);
      pos = stepped.pos;
      settled = stepped.settled;
    }
    assert.ok(settled, `must settle at ${activeIdx}`);
    assert.equal(pos, activeIdx);
  });

  // N=2: представители равноудалены, направление задаёт стрелка.
  assert.equal(carouselTargetRep(1, 0, 2, 1), 1);
  assert.equal(carouselTargetRep(1, 0, 2, -1), -1);
  assert.equal(stepCarouselPos(0, 1, 2, 0.5, -1).target, -1);

  let pos2 = 0;
  let settled2 = false;
  for (let i = 0; i < 500 && !settled2; i += 1) {
    const stepped = stepCarouselPos(pos2, 1, 2, 0.3, -1);
    pos2 = stepped.pos;
    settled2 = stepped.settled;
  }
  assert.ok(settled2);
  assert.equal(pos2, 1);
});

test('remappedCarouselPos keeps the nearest representative on list length change', () => {
  const { remappedCarouselPos, wrappedCarouselOffset } = loadCarouselHelpers();

  // Не канонический индекс 2, а ближайший представитель той же непрерывной позиции.
  assert.equal(remappedCarouselPos(102, 2, 5), 102);
  assert.equal(remappedCarouselPos(102, 3, 5), 103);
  assert.equal(remappedCarouselPos(102, 0, 7), 105);
  assert.equal(remappedCarouselPos(4.6, 0, 3), 6);

  assert.equal(remappedCarouselPos(-1, 3, 5), 3, 'uninitialized pos falls back to active');
  assert.equal(remappedCarouselPos(10, 0, 0), -1);

  // Представитель отличается от каноники на k*N: все offsets в новой длине совпадают.
  const remapped = remappedCarouselPos(102, 0, 7);
  for (let idx = 0; idx < 7; idx += 1) {
    assert.equal(wrappedCarouselOffset(idx, remapped, 7), wrappedCarouselOffset(idx, 0, 7));
  }
});

test('slot visibility uses hysteresis between show and hide thresholds', () => {
  const { nextSlotVisible } = loadCarouselHelpers();

  // Показ при <= 2.15, скрытие при > 2.45, между порогами — предыдущее состояние.
  assert.equal(nextSlotVisible(false, 2.15, 2), true);
  assert.equal(nextSlotVisible(false, 2.16, 2), false);
  assert.equal(nextSlotVisible(false, 2.45, 2), false);
  assert.equal(nextSlotVisible(true, 2.15, 2), true);
  assert.equal(nextSlotVisible(true, 2.45, 2), true);
  assert.equal(nextSlotVisible(true, 2.46, 2), false);
  assert.equal(nextSlotVisible(true, 0, 2), true);
  assert.equal(nextSlotVisible(false, 4, 2), false);

  // Осцилляция внутри мёртвой зоны не мерцает ни из одного начального состояния.
  let shown = true;
  let hidden = false;
  for (let i = 0; i < 10; i += 1) {
    shown = nextSlotVisible(shown, i % 2 ? 2.4 : 2.2, 2);
    hidden = nextSlotVisible(hidden, i % 2 ? 2.4 : 2.2, 2);
  }
  assert.equal(shown, true);
  assert.equal(hidden, false);
});

test('detail visibility keeps the hero through the middle of a transition', () => {
  const { detailAllowsVisible } = loadCarouselHelpers();

  assert.equal(detailAllowsVisible(false, 0, 4), true, 'outside detail everything in range shows');
  assert.equal(detailAllowsVisible(true, heroWeightAt(0), 0), true, 'at rest');
  assert.equal(detailAllowsVisible(true, heroWeightAt(0.25), 0.25), true, 'mid-transition');
  assert.equal(detailAllowsVisible(true, heroWeightAt(0.49), 0.49), true);
  assert.equal(detailAllowsVisible(true, heroWeightAt(0.75), 0.75), false);
  assert.equal(
    detailAllowsVisible(true, heroWeightAt(0.5), 0.5),
    false,
    'boundary: neither heroWeight > 0.5 nor absOffset < 0.5',
  );
  assert.equal(detailAllowsVisible(true, 0.9, 0.9), true, 'heroWeight alone is sufficient');
  assert.equal(detailAllowsVisible(true, 0.1, 0.1), true, 'absOffset alone is sufficient');
});

test('advanceCassettePose spawns snapped, then damps without teleporting', () => {
  const { advanceCassettePose } = loadCarouselHelpers();

  const cassette = {
    currentX: 99,
    currentY: 99,
    currentZ: 99,
    currentScale: 9,
    currentRotY: 9,
    placed: false,
    visible: false,
  };
  // Спавн скрытой кассеты: поза ставится в слот сразу, полёта из центра нет.
  assert.equal(advanceCassettePose(cassette, 5.5, 1, -0.4, 0.8, 0.3, 0.2), false);
  assert.equal(cassette.currentX, 5.5);
  assert.equal(cassette.currentScale, 0.8);
  assert.equal(cassette.placed, true);

  // Дальше — только damp, даже когда цель дальше старого порога снапа (1.6 * STEP_X):
  // скрытая кассета продолжает обновляться и не замораживается на старой позе.
  assert.equal(advanceCassettePose(cassette, 8.25, 1, -0.4, 0.8, 0.3, 0.2), true);
  assert.ok(cassette.currentX > 5.5 && cassette.currentX < 8.25);

  let moving = true;
  let frames = 0;
  while (moving && frames < 200) {
    moving = advanceCassettePose(cassette, 8.25, 1, -0.4, 0.8, 0.3, 0.2);
    frames += 1;
  }
  assert.equal(moving, false, 'pose must converge and stop reporting motion');
  assert.ok(Math.abs(cassette.currentX - 8.25) <= 0.002);
});

test('spinActive accumulates the target instead of overwriting mid-spin', () => {
  let frames = 0;
  const sandbox = {
    Math,
    state: {
      reducedMotion: false,
      spinYaw: 1,
      spinTarget: Math.PI * 2,
      spinVelocity: Math.PI * 2 - 1,
    },
    requestFrame() {
      frames += 1;
    },
  };
  vm.createContext(sandbox);
  vm.runInContext(extractFunction(sceneSource, 'spinActive', 'resize'), sandbox);

  sandbox.spinActive();
  assert.ok(Math.abs(sandbox.state.spinTarget - Math.PI * 4) < 1e-12);
  assert.ok(Math.abs(sandbox.state.spinVelocity - (Math.PI * 4 - 1)) < 1e-12);

  sandbox.spinActive();
  assert.ok(Math.abs(sandbox.state.spinTarget - Math.PI * 6) < 1e-12);
  assert.equal(frames, 2);

  sandbox.state.reducedMotion = true;
  sandbox.spinActive();
  assert.ok(Math.abs(sandbox.state.spinTarget - Math.PI * 6) < 1e-12, 'reduced motion: no spin');
  assert.equal(frames, 2);
});

test('stepSpinYaw normalizes yaw only at rest', () => {
  const sandbox = { Math };
  vm.createContext(sandbox);
  vm.runInContext(extractFunction(sceneSource, 'normalizeYawAtRest', 'tick'), sandbox);

  assert.equal(sandbox.normalizeYawAtRest(0), 0);
  assert.equal(sandbox.normalizeYawAtRest(Math.PI * 2), 0);
  assert.equal(sandbox.normalizeYawAtRest(Math.PI * 4), 0);
  assert.equal(sandbox.normalizeYawAtRest(-Math.PI * 2), 0);
  assert.ok(Math.abs(sandbox.normalizeYawAtRest(Math.PI * 1.5) - -Math.PI / 2) < 1e-12);
  assert.equal(sandbox.normalizeYawAtRest(Math.PI), -Math.PI);

  const delta = 1 / 60;
  let yaw = 0;
  let target = Math.PI * 2;
  let max = 0;
  let landedFrame = null;
  for (let i = 0; i < 120; i += 1) {
    const stepped = sandbox.stepSpinYaw(yaw, target, delta);
    yaw = stepped.yaw;
    target = stepped.target;
    max = Math.max(max, Math.abs(yaw));
    if (stepped.moving && Math.abs(yaw - Math.PI * 2) < 1e-12 && landedFrame === null) {
      landedFrame = { yaw, target };
    }
  }
  assert.ok(landedFrame, 'the arrival frame must still show the full turn');
  assert.equal(landedFrame.target, Math.PI * 2, 'no normalization on the arrival frame itself');
  assert.ok(max > Math.PI * 2 - 0.05, `spin reached only ${max.toFixed(3)} rad`);
  assert.equal(yaw, 0, 'normalized once at rest');
  assert.equal(target, 0);
});

test('queued spins travel the accumulated angle through stepUserMotion', () => {
  const sandbox = {
    Math,
    state: {
      isDragging: false,
      userDragYaw: 0,
      userDragPitch: 0,
      spinYaw: 1,
      spinTarget: Math.PI * 2,
      spinVelocity: Math.PI * 2 - 1,
    },
    requestFrame() {},
  };
  vm.createContext(sandbox);
  vm.runInContext(extractFunction(sceneSource, 'spinActive', 'resize'), sandbox);
  vm.runInContext(extractFunction(sceneSource, 'stepUserMotion', 'tick'), sandbox);

  sandbox.spinActive(); // второй оборот в очередь: цель 4π, yaw ещё ~1
  assert.ok(Math.abs(sandbox.state.spinTarget - Math.PI * 4) < 1e-12);

  const delta = 1 / 60;
  const damp14 = 1 - Math.exp(-14 * delta);
  let max = 0;
  for (let i = 0; i < 400; i += 1) {
    sandbox.stepUserMotion(delta, damp14);
    max = Math.max(max, Math.abs(sandbox.state.spinYaw));
  }
  assert.ok(max > Math.PI * 4 - 0.05, `queued spin reached only ${max.toFixed(3)} rad`);
  assert.equal(sandbox.state.spinYaw, 0);
  assert.equal(sandbox.state.spinTarget, 0);
  assert.equal(sandbox.state.spinVelocity, 0);
});
