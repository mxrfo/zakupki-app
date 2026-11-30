const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname);
const CSS_DIR = path.join(ROOT, 'src', 'css');

// 新结构映射: 旧文件名 -> 新文件夹/文件名
const fileMap = {
  // design tokens
  'tokens.css': 'design/tokens.css',
  '': 'design/theme.css', // dark theme overrides
  
  // reset
  'reset.css': 'reset/reset.css',
  
  // typography
  'typography.css': 'typography/typography.css',
  
  // utilities
  'utilities.css': 'utilities/utilities.css',
  
  // layout
  'layout.css': 'layout/layout.css',
  
  // components
  'buttons.css': 'components/buttons.css',
  'cards.css': 'components/cards.css',
  'modals.css': 'components/modals.css',
  'table.css': 'components/tables.css',
  'badges.css': 'components/badges.css',
  'admin.css': 'components/admin.css',
  'suggest.css': 'components/suggest.css',
  'ai.css': 'components/ai.css',
  'toasts.css': 'components/toasts.css',
  
  // animations
  'animations.css': 'animations/animations.css',
  
  // responsive
  'mobile.css': 'responsive/responsive.css',
  
  // main entry
  'styles.css': 'styles.css'
};

// 创建目录
const folders = [
  'design', 'design/theme', 'reset', 'typography', 'utilities',
  'layout', 'components', 'components/buttons', 'components/cards',
  'components/modals', 'components/tables', 'components/badges',
  'components/admin', 'components/suggest', 'components/ai', 'components/toasts',
  'animations', 'responsive'
];

folders.forEach(folder => {
  fs.mkdirSync(path.join(ROOT, 'src', 'css', folder), { recursive: true });
});

// 复制文件到新位置
Object.entries(fileMap).forEach(([oldName, newPath]) => {
  const oldPath = path.join(CSS_DIR, oldName);
  const newFullPath = path.join(ROOT, 'src', 'css', newPath);
  
  if (fs.existsSync(oldPath)) {
    fs.copyFileSync(oldPath, newFullPath);
    console.log(`✅ Copied: ${oldName} -> ${newPath}`);
  } else {
    console.log(`⚠️ Not found: ${oldName}`);
  }
});

// 创建 main styles.css
const mainStyles = `
/* ============================================================
СБОРКА CSS — Альтернатива · Закупки v7
========================================================== */

/* ── ОСНОВНОЙ ИМПОРТ — порядок важен! ── */
@import url('design/tokens.css');
@import url('design/theme.css');
@import url(reset/reset.css);
@import url(typography/typography.css);
@import url(utilities/utilities.css);
@import url(layout/layout.css);
@import url/components/buttons.css;
@import url/components/cards.css;
@import url/components/modals.css;
@import url/components/tables.css;
@import url/components/badges.css;
@import url/components/admin.css;
@import url/components/suggest.css;
@import url/components/ai.css;
@import url/components/toasts.css;
@import url(animations/animations.css);
@import url(responsive/responsive.css);
`;

fs.writeFileSync(
  path.join(ROOT, 'src', 'css', 'styles.css'),
  mainStyles
);
console.log(`✅ Created: src/css/styles.css`);

console.log('\n🎉 Organization complete!');
console.log('Run `npm run lint:css` to verify');
