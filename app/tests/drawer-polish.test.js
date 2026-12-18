const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const root = path.join(__dirname, '..');
const viewSource = fs.readFileSync(path.join(root, 'src', 'js', 'ui', 'modals', 'view.js'), 'utf8');
const commentsJsSource = fs.readFileSync(path.join(root, 'src', 'js', 'ui', 'comments.js'), 'utf8');
const cssSource = fs.readFileSync(path.join(root, 'src', 'css', 'drawer.css'), 'utf8');
const commentsCssSource = fs.readFileSync(path.join(root, 'src', 'css', 'comments.css'), 'utf8');

function extractFn(source, name) {
  const marker = `function ${name}(`;
  const start = source.indexOf(marker);
  assert.notEqual(start, -1, `${name} must exist`);
  const bodyStart = source.indexOf('{', start);
  let depth = 0;
  for (let i = bodyStart; i < source.length; i += 1) {
    if (source[i] === '{') depth += 1;
    else if (source[i] === '}') {
      depth -= 1;
      if (depth === 0) return source.slice(start, i + 1);
    }
  }
  throw new Error(`Unclosed function ${name}`);
}

function runRenderViewFiles({ fileInfo, opts, activeTab = 'my', currentRole = 'user' }) {
  const filesEl = { innerHTML: 'stale' };
  const actionsEl = { innerHTML: '<button>action</button>' };
  const footerEl = { hidden: false };
  const sandbox = {
    URL,
    activeTab,
    currentRole,
    actualFields: { fileInvoice: 'ufCrmInvoice' },
    cleanText: (v) => String(v ?? '').trim(),
    getFileInfo: () => fileInfo,
    viewIcon: (name) => `<svg data-icon="${name}"></svg>`,
    isSafeHttpUrl: (u) => /^https?:\/\//.test(u),
    escapeHtml: (v) => String(v ?? ''),
    document: {
      getElementById: (id) => {
        if (id === 'view-files') return filesEl;
        if (id === 'view-actions') return actionsEl;
        return null;
      },
      querySelector: (sel) => (sel === '#modal-view .purchase-modal__footer' ? footerEl : null),
    },
  };
  vm.createContext(sandbox);
  vm.runInContext(
    `${extractFn(viewSource, 'viewInvoiceFileMeta')}\n${extractFn(viewSource, 'syncViewFooter')}\n${extractFn(viewSource, 'renderViewFiles')}`,
    sandbox,
  );
  sandbox.renderViewFiles({ id: 1 }, opts);
  return { filesHtml: filesEl.innerHTML, footerHidden: footerEl.hidden };
}

test('renderViewFiles скрывает заглушку «Счёт не прикреплён» до стадии оплаты и при отмене', () => {
  const st04 = runRenderViewFiles({
    fileInfo: null,
    opts: { stageCodeNum: 4, isCancelledStage: false },
  });
  assert.equal(st04.filesHtml, '');
  assert.equal(st04.footerHidden, false);

  const st09 = runRenderViewFiles({
    fileInfo: null,
    opts: { stageCodeNum: 9, isCancelledStage: true },
  });
  assert.equal(st09.filesHtml, '');

  const st05 = runRenderViewFiles({
    fileInfo: null,
    opts: { stageCodeNum: 5, isCancelledStage: false },
  });
  assert.match(st05.filesHtml, /Счёт не прикреплён/);

  const withFile = runRenderViewFiles({
    fileInfo: { url: 'https://example.com/inv.pdf', name: 'inv.pdf' },
    opts: { stageCodeNum: 4, isCancelledStage: false },
  });
  assert.match(withFile.filesHtml, /inv\.pdf/);

  const bitrixAjax = runRenderViewFiles({
    fileInfo: {
      url: 'https://smk-alternative.bitrix24.ru/bitrix/services/main/ajax.php?action=crm.controller.item.getFile',
      name: 'Файл',
    },
    opts: { stageCodeNum: 8, isCancelledStage: false },
  });
  assert.match(bitrixAjax.filesHtml, /Прикреплённый файл/);
  assert.doesNotMatch(bitrixAjax.filesHtml, />ajax\.php<|>PHP</);
});

test('раздел и направление выводятся в шапке hero без отдельной рамки .pm-taxonomy', () => {
  assert.match(viewSource, /<div class="pm-hero__top">/);
  assert.match(viewSource, /<span class="pm-hero__taxonomy">/);
  assert.doesNotMatch(viewSource, /class="pm-taxonomy"/);
  assert.match(cssSource, /\.pm-hero__top\s*\{/);
  assert.match(cssSource, /\.pm-hero__taxonomy\s*\{/);
});

test('шапка детализации, порядок блоков, акценты стадии, маршрут и нижняя навигация соответствуют плану', () => {
  assert.match(cssSource, /max-width:\s*clamp\(510px,\s*38vw,\s*560px\)/);
  assert.match(viewSource, /Итого по всем \$\{positionCount\} поз\.:/);
  assert.match(viewSource, /class="pm-audit__preview"/);
  assert.match(cssSource, /\.pm-audit__more\[open\] \.pm-audit__preview\s*\{[^}]*display:\s*none/);
  assert.match(commentsJsSource, /class="pm-comment__label"/);
  assert.match(cssSource, /\.pm-link-btn\s*\{[^}]*height:\s*26px/);
  assert.match(cssSource, /\.pm-calc-edit\s*\{[^}]*height:\s*26px/);
  assert.match(cssSource, /\.pm-pos-pager__btn\s*\{[^}]*height:\s*26px/);
  assert.match(
    viewSource,
    /\$\{kpiHtml\}\$\{attentionHtml\}\$\{heroHtml\}\$\{detailsHtml\}\$\{auditHtml\}/,
  );
  assert.match(commentsCssSource, /\.pm-comment\s*\{[^}]*var\(--purchase-modal-accent/);
  assert.match(cssSource, /\.pm-empty__action svg\s*\{[^}]*var\(--purchase-modal-accent/);
  assert.match(cssSource, /\.pm-calc-edit svg\s*\{[^}]*var\(--purchase-modal-accent/);
  assert.match(viewSource, /<ol class="pm-route__list">/);
  assert.match(cssSource, /\.purchase-modal__nav\s*\{[^}]*display:\s*contents/);
  assert.match(cssSource, /\.purchase-modal__nav-btn:first-child\s*\{[^}]*order:\s*1/);
  assert.match(cssSource, /\.purchase-modal__actions\s*\{[^}]*order:\s*2/);
  assert.match(cssSource, /\.purchase-modal__nav-btn:last-child\s*\{[^}]*order:\s*3/);
});
