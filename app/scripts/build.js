#!/usr/bin/env node
/* ============================================================
   СБОРКА — Альтернатива · Закупки v7
   Инлайнит CSS (@import) и JS в dist/index.html, создаёт ZIP.
   ============================================================ */
'use strict';

const fs = require('fs');
const path = require('path');
const vm = require('vm');
const archiver = require('archiver');
const { execSync } = require('child_process');
const esbuild = require('esbuild');

const ROOT = path.resolve(__dirname, '..');
const INPUT_HTML = path.join(ROOT, 'src', 'index.html');
const OUTPUT_HTML = path.join(ROOT, 'dist', 'index.html');
const CSS_FILE = path.join(ROOT, 'src', 'css', 'styles.css');
const ZIP_OUTPUT_DIR = path.join(ROOT, 'dist', 'releases');

const now = new Date();
const timestamp =
  now.getFullYear() +
  String(now.getMonth() + 1).padStart(2, '0') +
  String(now.getDate()).padStart(2, '0') +
  '_' +
  String(now.getHours()).padStart(2, '0') +
  String(now.getMinutes()).padStart(2, '0') +
  String(now.getSeconds()).padStart(2, '0');
const ZIP_OUTPUT = path.join(ZIP_OUTPUT_DIR, `app_${timestamp}.zip`);

const FIXED_ENTRY_DATE = new Date('2000-01-01T00:00:00Z');
const EXTENSION_DIR = path.resolve(ROOT, '..', 'extension');
const EXTENSION_BUNDLE_FILES = [
  'manifest.json',
  'background.js',
  'lib.js',
  'parser.js',
  'popup.html',
  'popup.js',
  'README.md',
  'icons/icon16.png',
  'icons/icon32.png',
  'icons/icon48.png',
  'icons/icon128.png',
];

const BUILD_ID_FILE = 'src/js/core/config.js';

function ensureDir(dir) {
  fs.mkdirSync(dir, { recursive: true });
}

function getBuildId() {
  try {
    return execSync('git rev-parse --short HEAD', { encoding: 'utf8', cwd: ROOT }).trim();
  } catch (e) {
    return 'dev';
  }
}

function injectBuildId(content, buildId) {
  const re = /\blet\s+APP_BUILD_ID\s*=\s*(['"])[^'"]*\1\s*;/;
  if (!re.test(content)) {
    throw new Error(`В ${BUILD_ID_FILE} не найден маркер APP_BUILD_ID`);
  }
  return content.replace(re, `let APP_BUILD_ID = '${buildId}';`);
}

function getApplicationJsFiles(html) {
  const scripts = [];
  const scriptPattern =
    /<script\b(?=[^>]*\bsrc\s*=)[^>]*\bsrc\s*=\s*(["'])(.*?)\1[^>]*>\s*<\/script>/gi;
  let match;

  while ((match = scriptPattern.exec(html))) {
    const scriptPath = match[2].split('?')[0];
    if (scriptPath.startsWith('src/js/') || scriptPath.startsWith('src/vendor/')) {
      if (
        scriptPath === 'src/js/core/bx24-standalone.js' &&
        !fs.existsSync(path.join(ROOT, scriptPath))
      ) {
        continue;
      }
      if (!scriptPath.endsWith('.js')) {
        throw new Error(`Неподдерживаемый путь JS-модуля: ${match[2]}`);
      }
      scripts.push(scriptPath);
    }
  }

  if (scripts.length === 0) {
    throw new Error('В src/index.html не найдены локальные JS-модули для сборки');
  }
  if (new Set(scripts).size !== scripts.length) {
    throw new Error('В src/index.html обнаружены повторяющиеся локальные JS-модули');
  }

  return scripts;
}

/**
 * Рекурсивно разворачивает все @import в CSS-файле.
 */
function inlineCssImports(filePath, importStack = new Set()) {
  const resolved = path.resolve(filePath);
  if (importStack.has(resolved)) {
    throw new Error(`Циклический импорт CSS: ${path.relative(ROOT, resolved)}`);
  }
  if (!fs.existsSync(resolved)) {
    throw new Error(`CSS-файл не найден: ${path.relative(ROOT, resolved)}`);
  }

  importStack.add(resolved);
  try {
    let content = fs.readFileSync(resolved, 'utf8');
    const dir = path.dirname(resolved);

    content = content.replace(
      /url\(\s*(["']?)([^"')]+\.woff2)\1\s*\)/gi,
      (match, quote, assetPath) => {
        if (/^(https?:)?\/\//i.test(assetPath) || assetPath.startsWith('data:')) return match;
        const fontPath = path.resolve(dir, assetPath);
        if (!fs.existsSync(fontPath)) {
          throw new Error(`Font asset not found: ${path.relative(ROOT, fontPath)}`);
        }
        const base64 = fs.readFileSync(fontPath).toString('base64');
        return `url("data:font/woff2;base64,${base64}")`;
      },
    );

    const importRe = /@import\s+(?:url\()?\s*(['"])([^'"]+)\1\s*\)?\s*;/g;

    content = content.replace(importRe, (match, quote, importPath) => {
      if (/^(https?:)?\/\//i.test(importPath)) return match;
      const importFile = path.resolve(dir, importPath);
      const inlined = inlineCssImports(importFile, importStack);
      return `\n/* ===== ${importPath} ===== */\n${inlined}\n`;
    });

    return content;
  } finally {
    importStack.delete(resolved);
  }
}

function replaceCssLink(html, css) {
  const cssLinkPattern =
    /<link\b(?=[^>]*\bhref\s*=\s*["'][^"']*styles\.css(?:\?[^"']*)?["'])[^>]*>/gi;
  const matches = html.match(cssLinkPattern) || [];
  if (matches.length !== 1) {
    throw new Error(`Ожидалась одна ссылка на styles.css, найдено: ${matches.length}`);
  }
  return html.replace(cssLinkPattern, `<style>\n${css}\n</style>`);
}

function removeApplicationJsScripts(html) {
  const sourceScriptPattern =
    /<script\b(?=[^>]*\bsrc\s*=\s*["']src\/(?:js|vendor)\/)[^>]*\bsrc\s*=\s*["']src\/(?:js|vendor)\/[^"']+\.js(?:\?[^"']*)?["'][^>]*>\s*<\/script>/gi;
  return html.replace(sourceScriptPattern, (match) => {
    if (
      match.includes('bx24-standalone.js') &&
      !fs.existsSync(path.join(ROOT, 'src/js/core/bx24-standalone.js'))
    ) {
      return '';
    }
    return '';
  });
}

function serializeInlineJson(value) {
  return JSON.stringify(value)
    .replace(/</g, '\\u003c')
    .replace(/\u2028/g, '\\u2028')
    .replace(/\u2029/g, '\\u2029');
}

function injectApplicationJs(html, js) {
  if (/<\/script/i.test(js)) {
    throw new Error('Встраиваемый JS содержит </script>, что сломает HTML-парсер браузера');
  }
  new vm.Script(js, { filename: 'dist/index.html (inline script)' });
  if (/<\/body>/i.test(html)) {
    // Функция-замена отключает подстановку $& / $' в минифицированном JS
    return html.replace(/<\/body>/i, () => `<script>\n${js}\n</script>\n</body>`);
  }
  throw new Error('В src/index.html не найден закрывающий тег </body>');
}

function zipExtensionEntries(entries) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    const archive = archiver('zip', { zlib: { level: 9 } });
    archive.on('data', (chunk) => chunks.push(chunk));
    archive.on('warning', (error) => {
      if (error.code !== 'ENOENT') reject(error);
    });
    archive.on('error', reject);
    archive.on('end', () => {
      resolve(Buffer.concat(chunks).toString('base64'));
    });
    for (const entry of entries) {
      archive.append(entry.content, { name: entry.name, date: FIXED_ENTRY_DATE });
    }
    archive.finalize().catch(reject);
  });
}

async function buildExtensionZipBase64() {
  if (!fs.existsSync(EXTENSION_DIR)) return null;
  const manifestPath = path.join(EXTENSION_DIR, 'manifest.json');
  if (!fs.existsSync(manifestPath)) return null;

  let version = '';
  try {
    version = String(JSON.parse(fs.readFileSync(manifestPath, 'utf8')).version || '');
  } catch (e) {
    version = '';
  }

  const files = [];
  const rawZipEntries = [];
  for (const file of EXTENSION_BUNDLE_FILES) {
    const fullPath = path.join(EXTENSION_DIR, file);
    if (!fs.existsSync(fullPath)) continue;
    const isBinary = /\.png$/i.test(file);
    if (isBinary) {
      const buf = fs.readFileSync(fullPath);
      files.push({
        path: file,
        content: buf.toString('base64'),
        encoding: 'base64',
      });
      rawZipEntries.push({ name: file, content: buf });
    } else {
      const text = fs.readFileSync(fullPath, 'utf8');
      files.push({
        path: file,
        content: text,
      });
      rawZipEntries.push({ name: file, content: text });
    }
  }

  const zipBase64 = await zipExtensionEntries(rawZipEntries);

  let firefoxZipBase64 = '';
  const firefoxManifestPath = path.join(EXTENSION_DIR, 'manifest.firefox.json');
  if (fs.existsSync(firefoxManifestPath)) {
    const firefoxManifest = fs.readFileSync(firefoxManifestPath, 'utf8');
    const firefoxEntries = rawZipEntries.map((entry) => ({
      name: entry.name,
      content: entry.name === 'manifest.json' ? firefoxManifest : entry.content,
    }));
    firefoxZipBase64 = await zipExtensionEntries(firefoxEntries);
  }

  return {
    version,
    zipBase64,
    firefoxZipBase64,
    files,
  };
}

function createZip() {
  ensureDir(ZIP_OUTPUT_DIR);
  return new Promise((resolve, reject) => {
    const output = fs.createWriteStream(ZIP_OUTPUT);
    const archive = archiver('zip', { zlib: { level: 9 } });

    output.on('close', () => {
      console.log(
        `✅ ZIP-архив создан: ${ZIP_OUTPUT} (${(archive.pointer() / 1024).toFixed(1)} КБ)`,
      );
      resolve();
    });
    output.on('error', reject);
    archive.on('warning', (error) => {
      if (error.code === 'ENOENT') console.warn('⚠️ Предупреждение архива:', error.message);
      else reject(error);
    });
    archive.on('error', reject);
    archive.pipe(output);

    archive.file(OUTPUT_HTML, { name: 'index.html', date: FIXED_ENTRY_DATE });
    archive.finalize().catch(reject);
  });
}

function ensureThreeBundle() {
  const bundlePath = path.join(ROOT, 'src', 'vendor', 'three.global.js');
  const sources = [
    'src/vendor/three/entry.js',
    'src/vendor/three/three.module.js',
    'src/vendor/three/RoundedBoxGeometry.js',
    'src/vendor/three/RoomEnvironment.js',
  ].map((file) => path.join(ROOT, file));
  if (fs.existsSync(bundlePath)) {
    const bundleTime = fs.statSync(bundlePath).mtimeMs;
    const stale = sources.some(
      (file) => fs.existsSync(file) && fs.statSync(file).mtimeMs > bundleTime,
    );
    if (!stale) return;
    console.log('♻️ three.global.js устарел, пересобираю…');
  }
  ensureDir(path.dirname(bundlePath));
  console.log('📦 Собираю IIFE-бандл three…');
  execSync(
    'npx esbuild src/vendor/three/entry.js --bundle --minify --format=iife --global-name=THREE ' +
      '--alias:three=./src/vendor/three/three.module.js --outfile=src/vendor/three.global.js',
    { cwd: ROOT, stdio: 'inherit' },
  );
}

async function build() {
  console.log('🔨 Начинаю сборку...\n');
  ensureDir(path.dirname(OUTPUT_HTML));
  ensureThreeBundle();

  if (!fs.existsSync(INPUT_HTML)) throw new Error(`HTML-файл не найден: ${INPUT_HTML}`);

  const buildId = getBuildId();
  console.log(`🏷️ APP_BUILD_ID: ${buildId}`);

  let html = fs.readFileSync(INPUT_HTML, 'utf8');

  // CSS
  const rawCss = inlineCssImports(CSS_FILE);
  const css = esbuild.transformSync(rawCss, { loader: 'css', minify: true }).code;
  console.log(
    `✅ CSS собран и минифицирован: ${CSS_FILE} (${(rawCss.length / 1024).toFixed(1)} → ${(css.length / 1024).toFixed(1)} КБ)`,
  );

  // JS
  let js = '';
  const extBundle = await buildExtensionZipBase64();
  if (extBundle && extBundle.zipBase64) {
    js += `window.__ZAKUPKI_EXT_BUNDLE = ${serializeInlineJson(extBundle)};\n`;
    console.log(
      `✅ Встроен ZIP расширения (v${extBundle.version || '?'}, ${(extBundle.zipBase64.length / 1024).toFixed(1)} КБ base64)`,
    );
  }
  const jsFiles = getApplicationJsFiles(html);
  for (const file of jsFiles) {
    const fullPath = path.join(ROOT, file);
    if (!fs.existsSync(fullPath)) {
      if (file === 'src/js/core/bx24-standalone.js') continue;
      throw new Error(`Обязательный JS-файл не найден: ${file}`);
    }
    let content = fs.readFileSync(fullPath, 'utf8');
    if (file === BUILD_ID_FILE) {
      content = injectBuildId(content, buildId);
    }
    js += `${js ? '\n\n' : ''}// Source: ${file}\n${content.trimEnd()}\n`;
    console.log(`✅ JS модуль: ${file} (${(content.length / 1024).toFixed(1)} КБ)`);
  }
  const rawJsLen = js.length;
  js = esbuild.transformSync(js, { loader: 'js', minify: true, charset: 'utf8' }).code;
  console.log(
    `🗜️ JS минифицирован: ${(rawJsLen / 1024).toFixed(1)} → ${(js.length / 1024).toFixed(1)} КБ`,
  );

  // HTML
  html = replaceCssLink(html, css);
  html = removeApplicationJsScripts(html);
  html = injectApplicationJs(html, js);

  fs.writeFileSync(OUTPUT_HTML, html, 'utf8');
  console.log(`\n🎉 Сборка HTML завершена!`);
  console.log(`📦 Результат: ${OUTPUT_HTML} (${(html.length / 1024).toFixed(1)} КБ)`);

  // ZIP
  console.log('\n🗜️ Создаю ZIP-архив...');
  await createZip();
  console.log('\n🚀 Приложение готово к загрузке в Битрикс24!');
  console.log(`\n📋 Следующие шаги:`);
  console.log(`   1. npm run check          # линт + аудит CSS`);
  console.log(`   2. Откройте dist/index.html в браузере для проверки`);
  console.log(`   3. Загрузите ${ZIP_OUTPUT} в Битрикс24`);
}

build().catch((error) => {
  console.error('\n❌ Ошибка сборки:', error);
  process.exitCode = 1;
});
