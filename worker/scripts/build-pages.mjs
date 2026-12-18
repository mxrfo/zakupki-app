import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const workerDir = path.resolve(__dirname, '..');
const srcDir = path.join(workerDir, 'src');
const outDir = path.join(workerDir, 'pages-dist');

fs.rmSync(outDir, { recursive: true, force: true });
fs.mkdirSync(outDir, { recursive: true });
fs.copyFileSync(path.join(srcDir, 'worker.js'), path.join(outDir, '_worker.js'));
fs.copyFileSync(path.join(srcDir, 'auth.mjs'), path.join(outDir, 'auth.mjs'));
fs.copyFileSync(path.join(srcDir, 'capture-queue.mjs'), path.join(outDir, 'capture-queue.mjs'));
fs.copyFileSync(path.join(srcDir, 'invoice-file.mjs'), path.join(outDir, 'invoice-file.mjs'));
fs.copyFileSync(path.join(srcDir, 'crm-catalog.mjs'), path.join(outDir, 'crm-catalog.mjs'));
fs.writeFileSync(path.join(outDir, 'robots.txt'), 'User-agent: *\nDisallow: /\n', 'utf8');
console.log('Built Pages bundle at', outDir);
