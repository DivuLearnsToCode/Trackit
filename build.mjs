import { cp, mkdir, rm } from 'node:fs/promises';
import { spawn } from 'node:child_process';

const output = new URL('./www/', import.meta.url);
await rm(output, { recursive: true, force: true });
await mkdir(output, { recursive: true });

for (const file of ['index.html', 'style.css', 'steps.js', 'sw.js', 'manifest.json', 'icon-192.png', 'icon-512.png']) {
  await cp(new URL(`./${file}`, import.meta.url), new URL(`./www/${file}`, import.meta.url));
}

const esbuild = process.platform === 'win32' ? 'esbuild.cmd' : 'esbuild';
const result = await new Promise((resolve, reject) => {
  const child = spawn(esbuild, ['app.js', '--bundle', '--format=iife', '--target=es2020', '--outfile=www/app.js'], { stdio: 'inherit' });
  child.once('error', reject);
  child.once('exit', code => code === 0 ? resolve() : reject(new Error(`esbuild exited with code ${code}`)));
});
void result;
