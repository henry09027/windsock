// Bundles src/ into lib/, then copies the site into www/ for the iOS app.
import { build } from 'esbuild';
import { cpSync, rmSync, mkdirSync } from 'node:fs';
await build({ entryPoints: ['src/cloud.js', 'src/native.js', 'src/recorder.js'], bundle: true, minify: true, format: 'esm', target: 'es2022', legalComments: 'eof', outdir: 'lib' });
rmSync('www', { recursive: true, force: true }); mkdirSync('www');
for (const f of ['index.html', 'config.js', 'css', 'data', 'flags', 'icons', 'js', 'lib', 'licenses']) cpSync(f, `www/${f}`, { recursive: true });
