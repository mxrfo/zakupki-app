const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const root = path.join(__dirname, '..');
const UTILS_SRC = fs.readFileSync(path.join(root, 'src/js/core/utils.js'), 'utf8');

function extractFunction(src, name) {
  const signature = `function ${name}(`;
  const start = src.indexOf(signature);
  assert.notEqual(start, -1, `function ${name} not found`);
  const bodyStart = src.indexOf('{', start);
  let depth = 0;
  for (let i = bodyStart; i < src.length; i += 1) {
    if (src[i] === '{') depth += 1;
    else if (src[i] === '}') {
      depth -= 1;
      if (depth === 0) return src.slice(start, i + 1);
    }
  }
  throw new Error(`unclosed function ${name}`);
}

function makeContext(settings) {
  const ctx = { settings: settings || {} };
  const snippet = [
    'escapeHtml',
    'parseDeadlineDate',
    'getDeadlineDaysLeft',
    'deadlineThreshold',
    'getDeadlineThresholds',
    'getDeadlineTone',
    'sanitizeCssColor',
    'deadlineTagText',
    'getDeadlineToneColor',
    'getDeadlineIconSvg',
    'getDeadlineDisplay',
  ]
    .map((name) => extractFunction(UTILS_SRC, name))
    .join('\n');
  vm.runInNewContext(snippet, ctx);
  return ctx;
}

function isoOffset(days) {
  const d = new Date();
  d.setDate(d.getDate() + days);
  const pad = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

test('далёкий дедлайн показывается спокойной датой без бейджа', () => {
  const ctx = makeContext({ deadlineRedDays: 3, deadlineYellowDays: 14 });
  const html = ctx.getDeadlineDisplay(isoOffset(30));
  assert.doesNotMatch(html, /deadline-badge/);
  assert.match(html, /\d{2}\.\d{2}\.\d{4}/);
});

test('жёлтый порог из настроек включает предупреждающий бейдж в цвете ST-04', () => {
  const ctx = makeContext({ deadlineRedDays: 3, deadlineYellowDays: 14 });
  const html = ctx.getDeadlineDisplay(isoOffset(10));
  assert.match(html, /deadline-badge--soon/);
  assert.match(html, /--deadline-tone: #ff6d00/);
  assert.match(html, />10 дн\.</);
});

test('красный порог из настроек включает критичный бейдж', () => {
  const ctx = makeContext({ deadlineRedDays: 3, deadlineYellowDays: 14 });
  const html = ctx.getDeadlineDisplay(isoOffset(2));
  assert.match(html, /deadline-badge--soon/);
  assert.match(html, /--deadline-tone: #d62828/);
  assert.match(html, />2 дн\.</);
});

test('сегодня и завтра подписываются словами, просроченное — красным тегом', () => {
  const ctx = makeContext({ deadlineRedDays: 3, deadlineYellowDays: 14 });
  assert.match(ctx.getDeadlineDisplay(isoOffset(0)), />Сегодня</);
  assert.match(ctx.getDeadlineDisplay(isoOffset(1)), />Завтра</);
  const overdue = ctx.getDeadlineDisplay(isoOffset(-1));
  assert.match(overdue, /deadline-badge--overdue/);
  assert.match(overdue, />Просрочено</);
});

test('жёлтый порог не может быть раньше красного', () => {
  const ctx = makeContext({ deadlineRedDays: 10, deadlineYellowDays: 5 });
  const t = ctx.getDeadlineThresholds();
  assert.equal(t.redDays, 10);
  assert.equal(t.yellowDays, 10);
  assert.equal(ctx.getDeadlineTone(7), 'critical');
});

test('пустые и битые пороги откатываются к значениям по умолчанию', () => {
  const ctx = makeContext({ deadlineRedDays: 'abc', deadlineYellowDays: -4 });
  const t = ctx.getDeadlineThresholds();
  assert.equal(t.redDays, 3);
  assert.equal(t.yellowDays, 7);
});

test('цвета тонов настраиваются в админке', () => {
  const ctx = makeContext({
    deadlineRedDays: 3,
    deadlineYellowDays: 14,
    deadlineWarningColor: '#123456',
    deadlineCriticalColor: 'hsl(1, 2%, 3%)',
  });
  assert.match(ctx.getDeadlineDisplay(isoOffset(5)), /--deadline-tone: #123456/);
  assert.match(ctx.getDeadlineDisplay(isoOffset(1)), /--deadline-tone: hsl\(1, 2%, 3%\)/);
});

test('небезопасный цвет откатывается к палитре по умолчанию', () => {
  const ctx = makeContext({
    deadlineRedDays: 3,
    deadlineYellowDays: 14,
    deadlineWarningColor: 'red; background: url(evil)',
  });
  const html = ctx.getDeadlineDisplay(isoOffset(5));
  assert.match(html, /--deadline-tone: #ff6d00/);
  assert.doesNotMatch(html, /url\(/);
});

test('подписи бейджа и шаблон дней настраиваются', () => {
  const ctx = makeContext({
    deadlineRedDays: 3,
    deadlineYellowDays: 14,
    deadlineTagToday: 'Сегодня!',
    deadlineTagTomorrow: 'Завтра!',
    deadlineTagDays: 'осталось {n}',
    deadlineTagOverdue: 'Опоздание',
  });
  assert.match(ctx.getDeadlineDisplay(isoOffset(0)), />Сегодня!</);
  assert.match(ctx.getDeadlineDisplay(isoOffset(1)), />Завтра!</);
  assert.match(ctx.getDeadlineDisplay(isoOffset(5)), />осталось 5</);
  assert.match(ctx.getDeadlineDisplay(isoOffset(-2)), />Опоздание</);
});

test('иконку часов можно отключить', () => {
  const on = makeContext({ deadlineRedDays: 3, deadlineYellowDays: 14 });
  assert.match(on.getDeadlineDisplay(isoOffset(2)), /deadline-badge__icon/);
  const off = makeContext({
    deadlineRedDays: 3,
    deadlineYellowDays: 14,
    deadlineBadgeShowIcon: false,
  });
  assert.doesNotMatch(off.getDeadlineDisplay(isoOffset(2)), /deadline-badge__icon/);
});

test('пользовательские подписи экранируются', () => {
  const ctx = makeContext({
    deadlineRedDays: 3,
    deadlineYellowDays: 14,
    deadlineTagToday: '<img src=x onerror=alert(1)>',
  });
  const html = ctx.getDeadlineDisplay(isoOffset(0));
  assert.doesNotMatch(html, /<img/);
  assert.match(html, /&lt;img/);
});

test('withStatus=false отдаёт только дату', () => {
  const ctx = makeContext({ deadlineRedDays: 3, deadlineYellowDays: 14 });
  const text = ctx.getDeadlineDisplay(isoOffset(0), false);
  assert.doesNotMatch(text, /deadline-badge/);
  assert.match(text, /^\d{2}\.\d{2}\.\d{4}$/);
});

test('дату можно скрыть, окрасить в тон или сменить стиль тега', () => {
  const base = makeContext({ deadlineRedDays: 3, deadlineYellowDays: 14 });
  assert.match(base.getDeadlineDisplay(isoOffset(2)), /deadline-badge__date/);

  const noDate = makeContext({
    deadlineRedDays: 3,
    deadlineYellowDays: 14,
    deadlineBadgeShowDate: false,
  });
  assert.doesNotMatch(noDate.getDeadlineDisplay(isoOffset(2)), /deadline-badge__date/);

  const tinted = makeContext({
    deadlineRedDays: 3,
    deadlineYellowDays: 14,
    deadlineBadgeTintDate: true,
  });
  assert.match(tinted.getDeadlineDisplay(isoOffset(2)), /deadline-badge--tinted/);

  const filled = makeContext({
    deadlineRedDays: 3,
    deadlineYellowDays: 14,
    deadlineBadgeStyle: 'filled',
  });
  assert.match(filled.getDeadlineDisplay(isoOffset(2)), /deadline-badge--filled/);
});

test('жёлтый уровень можно скрыть, критичный и просроченный остаются', () => {
  const ctx = makeContext({
    deadlineRedDays: 3,
    deadlineYellowDays: 14,
    deadlineBadgeHideWarning: true,
  });
  assert.doesNotMatch(ctx.getDeadlineDisplay(isoOffset(10)), /deadline-badge/);
  assert.match(ctx.getDeadlineDisplay(isoOffset(2)), /deadline-badge--soon/);
  assert.match(ctx.getDeadlineDisplay(isoOffset(-1)), /deadline-badge--overdue/);
});

test('KPI срока в детальном просмотре использует компактный бейдж', () => {
  const viewSrc = fs.readFileSync(path.join(root, 'src/js/ui/modals/view.js'), 'utf8');
  assert.match(viewSrc, /pm-kpi__value pm-kpi__value--deadline/);
  const drawerCss = fs.readFileSync(path.join(root, 'src/css/drawer.css'), 'utf8');
  assert.match(
    drawerCss,
    /\.pm-kpi__value--deadline \.deadline-badge__date\s*\{[^}]*font-family:\s*var\(--font-mono\)/,
  );
});

test('таблица: просрочка по дням (без дубля «Просрочено» на сегодня) и бейдж без переноса', () => {
  const renderSrc = fs.readFileSync(path.join(root, 'src/js/ui/render.js'), 'utf8');
  assert.match(
    renderSrc,
    /const overdueActive = deadlineDaysLeftT !== null && deadlineDaysLeftT < 0;/,
  );
  const novaCss = fs.readFileSync(path.join(root, 'src/css/nova.css'), 'utf8');
  assert.match(novaCss, /\.deadline-badge\s*\{[^}]*flex-wrap:\s*nowrap/);
  assert.match(
    novaCss,
    /\.deadline-badge--soon \.deadline-badge__tag\s*\{[^}]*color:\s*var\(--deadline-tone\)/,
  );
});

test('админка содержит поля внешнего вида бейджа и сохраняет их', () => {
  const html = fs.readFileSync(path.join(root, 'src/index.html'), 'utf8');
  [
    'set-deadline-warning-color',
    'set-deadline-critical-color',
    'set-deadline-show-icon',
    'set-deadline-show-date',
    'set-deadline-tint-date',
    'set-deadline-hide-warning',
    'set-deadline-badge-style',
    'set-deadline-tag-today',
    'set-deadline-tag-tomorrow',
    'set-deadline-tag-days',
    'set-deadline-tag-overdue',
  ].forEach((id) => {
    assert.match(html, new RegExp(`id="${id}"`), `нет поля ${id}`);
  });
  const settingsSrc = fs.readFileSync(path.join(root, 'src/js/logic/settings/core.js'), 'utf8');
  [
    'deadlineWarningColor',
    'deadlineBadgeShowIcon',
    'deadlineBadgeShowDate',
    'deadlineBadgeTintDate',
    'deadlineBadgeHideWarning',
    'deadlineBadgeStyle',
    'deadlineTagDays',
  ].forEach((key) => {
    assert.match(settingsSrc, new RegExp(`${key}:`), `нет сохранения ${key}`);
  });
  assert.match(settingsSrc, /Object\.assign\(settings, readDeadlineSettingsFromDom\(\)\)/);
  assert.match(settingsSrc, /function applyDeadlineSettingsLive\(/);
  assert.match(settingsSrc, /function cancelSettings\(/);
  assert.match(html, /onclick="cancelSettings\(\)"/);
  assert.doesNotMatch(html, /onclick="closeModal\('modal-settings'\)"/);
});
