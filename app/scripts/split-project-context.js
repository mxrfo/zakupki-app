#!/usr/bin/env node
'use strict';

const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');

const ROOT = path.resolve(__dirname, '..');
const DEFAULT_SOURCE = path.join(ROOT, 'docs', 'PROJECT_CONTEXT.md');
const DEFAULT_OUTPUT_DIR = path.join(ROOT, 'docs', 'context-chunks');
const DEFAULT_MAX_BYTES = 24000;
const FILE_HEADING =
  /^## ([^\r\n]+)\r?\n\r?\n\*\*Размер:\*\* (\d+) байт · \*\*Строк:\*\* (\d+) · \*\*SHA-256:\*\* `([a-f0-9]{64})`\r?\n\r?\n(`{3,})([a-zA-Z0-9_-]*)\r?\n/gm;

function parseArgs(argv) {
  const options = {
    source: DEFAULT_SOURCE,
    outputDir: DEFAULT_OUTPUT_DIR,
    maxBytes: DEFAULT_MAX_BYTES,
  };

  for (let index = 0; index < argv.length; index += 1) {
    const argument = argv[index];
    if (argument === '--source') options.source = path.resolve(argv[++index] || '');
    else if (argument === '--out-dir') options.outputDir = path.resolve(argv[++index] || '');
    else if (argument === '--max-bytes') options.maxBytes = Number(argv[++index]);
    else if (argument === '--help' || argument === '-h') options.help = true;
    else throw new Error(`Неизвестный параметр: ${argument}`);
  }

  if (!Number.isSafeInteger(options.maxBytes) || options.maxBytes < 1000) {
    throw new Error('--max-bytes должен быть целым числом не меньше 1000.');
  }
  return options;
}

function usage() {
  return [
    'Использование:',
    '  node scripts/split-project-context.js [--source <файл>] [--out-dir <папка>] [--max-bytes <байты>]',
    '',
    `По умолчанию делит docs/PROJECT_CONTEXT.md на части не более ${DEFAULT_MAX_BYTES} UTF-8 байт.`,
    'Большой исходный файл разбивается по строкам; все части содержат путь, SHA-256 и номера строк.',
  ].join('\n');
}

function sha256(content) {
  return crypto.createHash('sha256').update(content, 'utf8').digest('hex');
}

function splitSourceSections(document) {
  const matches = [...document.matchAll(FILE_HEADING)];
  if (matches.length === 0) {
    throw new Error('В источнике не найдены секции исходников с метаданными генератора.');
  }

  return matches.map((match, index) => {
    const sectionStart = match.index;
    const bodyStart = sectionStart + match[0].length;
    const nextStart = index + 1 < matches.length ? matches[index + 1].index : document.length;
    const section = document.slice(sectionStart, nextStart).trimEnd();
    const closingFencePattern = new RegExp('\\r?\\n(`{' + match[5].length + ',})\\r?\\n?$');
    const closingFence = closingFencePattern.exec(section);

    if (!closingFence) {
      throw new Error(`Не найдена закрывающая code fence для ${match[1]}.`);
    }

    const rawBody = section.slice(match[0].length, closingFence.index);
    const expectedBytes = Number(match[2]);
    const expectedHash = match[4];
    const candidates = [
      rawBody,
      `${rawBody}\n`,
      `${rawBody}\r\n`,
      rawBody.replace(/\r?\n$/, ''),
      rawBody.replace(/\r?\n$/, '\r\n'),
    ];
    const content = candidates.find(
      (candidate) =>
        Buffer.byteLength(candidate, 'utf8') === expectedBytes &&
        sha256(candidate) === expectedHash,
    );

    if (content === undefined) {
      throw new Error(
        `Не удалось восстановить исходный текст ${match[1]} по размеру и SHA-256. ` +
          'Сначала обновите контекст.',
      );
    }

    return {
      filePath: match[1],
      bytes: expectedBytes,
      lines: Number(match[3]),
      sha256: expectedHash,
      language: match[6],
      content,
    };
  });
}

function splitLines(content) {
  return content.match(/[^\n]*\n|[^\n]+$/g) || [];
}

function makeCodeFence(content) {
  const runs = content.match(/`{3,}/g) || [];
  return '`'.repeat(Math.max(3, ...runs.map((run) => run.length + 1)));
}

function renderFileBlock(file, part) {
  const isSplit = part.total > 1;
  const title = isSplit
    ? `## ${file.filePath} — часть ${part.index}/${part.total}`
    : `## ${file.filePath}`;
  const lineDescription = isSplit
    ? ` · исходные строки ${part.firstLine}–${part.lastLine} из ${file.lines}`
    : '';
  const content = part.content;
  const fence = makeCodeFence(content);
  const separator = content.endsWith('\n') ? '' : '\n';

  return (
    `${title}\n\n` +
    `**Полный размер файла:** ${file.bytes} байт · **SHA-256:** \`${file.sha256}\`${lineDescription}\n\n` +
    `${fence}${file.language}\n${content}${separator}${fence}\n`
  );
}

function makeChunks(files, preamble, maxBytes) {
  const shell = (number, manifest, blocks) =>
    `# Контекст проекта — часть ${String(number).padStart(3, '0')}\n\n` +
    `${preamble}\n\n` +
    '## Содержимое этой части\n\n' +
    `${manifest.map((filePath) => `- ${filePath}`).join('\n')}\n\n` +
    blocks.join('\n');

  const chunks = [];
  let blocks = [];
  let manifest = [];

  function flush() {
    if (blocks.length === 0) return;
    chunks.push({ blocks, manifest });
    blocks = [];
    manifest = [];
  }

  function addBlock(block, filePath) {
    const nextManifest = manifest.includes(filePath) ? manifest : [...manifest, filePath];
    const candidate = shell(chunks.length + 1, nextManifest, [...blocks, block]);

    if (Buffer.byteLength(candidate, 'utf8') <= maxBytes) {
      blocks.push(block);
      manifest = nextManifest;
      return;
    }

    flush();
    const single = shell(chunks.length + 1, [filePath], [block]);
    if (Buffer.byteLength(single, 'utf8') > maxBytes) {
      throw new Error(
        `Одна часть ${filePath} превышает --max-bytes. ` +
          'Попробуйте увеличить лимит или уменьшить размер вводного контекста.',
      );
    }
    blocks.push(block);
    manifest = [filePath];
  }

  const preambleBytes = Buffer.byteLength(preamble, 'utf8');
  const overheadBytes = 1200;
  const maxPartContentBytes = maxBytes - preambleBytes - overheadBytes;
  if (maxPartContentBytes < 256) {
    throw new Error(
      `Вводная часть занимает ${preambleBytes} байт, лимит слишком мал. ` +
        'Увеличьте --max-bytes.',
    );
  }

  for (const file of files) {
    const completeBlock = renderFileBlock(file, {
      index: 1,
      total: 1,
      content: file.content,
    });
    const trial = shell(chunks.length + 1, [file.filePath], [completeBlock]);

    if (Buffer.byteLength(trial, 'utf8') <= maxBytes) {
      addBlock(completeBlock, file.filePath);
      continue;
    }

    const lines = splitLines(file.content);
    const fragments = [];
    let fragmentLines = [];
    let fragmentBytes = 0;
    let firstLine = 1;

    for (let lineIndex = 0; lineIndex < lines.length; lineIndex += 1) {
      const line = lines[lineIndex];
      const lineBytes = Buffer.byteLength(line, 'utf8');
      if (lineBytes > maxPartContentBytes) {
        throw new Error(
          `Строка ${lineIndex + 1} файла ${file.filePath} (${lineBytes} байт) ` +
            'не помещается в одну часть. Увеличьте --max-bytes.',
        );
      }

      if (fragmentLines.length > 0 && fragmentBytes + lineBytes > maxPartContentBytes) {
        fragments.push({
          content: fragmentLines.join(''),
          firstLine,
          lastLine: lineIndex,
        });
        fragmentLines = [];
        fragmentBytes = 0;
        firstLine = lineIndex + 1;
      }
      fragmentLines.push(line);
      fragmentBytes += lineBytes;
    }

    if (fragmentLines.length > 0) {
      fragments.push({
        content: fragmentLines.join(''),
        firstLine,
        lastLine: lines.length,
      });
    }

    fragments.forEach((fragment, index) => {
      const block = renderFileBlock(file, {
        ...fragment,
        index: index + 1,
        total: fragments.length,
      });
      addBlock(block, file.filePath);
    });
  }

  flush();
  return chunks.map((chunk, index) => {
    const rendered = shell(index + 1, chunk.manifest, chunk.blocks);
    const bytes = Buffer.byteLength(rendered, 'utf8');
    if (bytes > maxBytes) {
      throw new Error(`Внутренняя ошибка: чанк ${index + 1} превышает лимит (${bytes} байт).`);
    }
    return rendered;
  });
}

function writeChunks(outputDir, chunks) {
  fs.mkdirSync(outputDir, { recursive: true });
  const prefix = 'project-context-';
  const generatedName = /^project-context-\d{3,}\.md$/;

  for (const entry of fs.readdirSync(outputDir, { withFileTypes: true })) {
    if (entry.isFile() && generatedName.test(entry.name)) {
      fs.unlinkSync(path.join(outputDir, entry.name));
    }
  }

  const padding = Math.max(3, String(chunks.length).length);
  const written = [];
  chunks.forEach((content, index) => {
    const name = `${prefix}${String(index + 1).padStart(padding, '0')}.md`;
    const fullPath = path.join(outputDir, name);
    fs.writeFileSync(fullPath, content, 'utf8');
    written.push({
      path: fullPath,
      bytes: Buffer.byteLength(content, 'utf8'),
    });
  });
  return written;
}

function main() {
  const options = parseArgs(process.argv.slice(2));
  if (options.help) {
    console.log(usage());
    return;
  }

  if (!fs.existsSync(options.source)) {
    throw new Error(
      `Не найден файл контекста: ${options.source}. Сначала выполните npm run context:update.`,
    );
  }

  const document = fs.readFileSync(options.source, 'utf8');
  const registryMarker = '## Реестр включённых файлов и целостность';
  const registryIndex = document.indexOf(registryMarker);
  if (registryIndex < 0) {
    throw new Error(
      'В файле контекста не найдена вводная часть/реестр. Обновите контекст генератором.',
    );
  }

  const projectTitle = document.match(/^# Контекст проекта:[^\r\n]*/);
  const snapshot = document.match(/^> \*\*Снимок:\*\*[^\r\n]*/m);
  const preamble =
    `${projectTitle ? projectTitle[0] : '# Контекст проекта'}\n\n` +
    `${snapshot ? snapshot[0] : ''}\n\n` +
    'Это локальное приложение Битрикс24 на HTML/CSS/Vanilla JS. Основные закупки хранятся в CRM Smart Process, задачи и уведомления используют REST API портала; собственной базы/backend нет. Код Cloudflare Worker, к которому обращаются парсеры, в проекте отсутствует.\n\n' +
    'Карта исходников: src/index.html — UI и порядок скриптов; src/js/core — конфигурация/состояние/инициализация; src/js/api — REST и интеграции; src/js/logic — бизнес-правила; src/js/ui — рендер/формы/модалки/парсеры; src/css — base/layout/components/forms/modals/animations/responsive; scripts — сборка и проверки.\n\n' +
    'JS-файлы используют общую область видимости и жёсткий порядок загрузки, который задан и в src/index.html, и в scripts/build.js. Сохранённые аудиторские отчёты являются гипотезами: проверяйте их по исходникам. При исправлении учитывайте взаимосвязанные модули, возвращайте полный текст каждого изменённого файла без сокращений и перечисляйте проверки.\n\n' +
    '> Чанк содержит только перечисленные ниже файлы/части файлов. Если файл разделён, загрузите все части по порядку, соберите полный модуль и лишь затем предлагайте полную замену.';
  const files = splitSourceSections(document);
  const chunks = makeChunks(files, preamble, options.maxBytes);
  const written = writeChunks(options.outputDir, chunks);

  console.log(`Создано частей: ${written.length}`);
  console.log(`Размер каждой части ограничен ${options.maxBytes} UTF-8 байтами:`);
  for (const chunk of written) {
    console.log(`  ${path.relative(ROOT, chunk.path)} — ${chunk.bytes} байт`);
  }
}

try {
  main();
} catch (error) {
  console.error('Не удалось разбить контекст проекта:', error.message);
  process.exitCode = 1;
}
