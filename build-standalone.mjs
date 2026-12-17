import { readFile, writeFile, unlink } from 'node:fs/promises';
import { execFileSync } from 'node:child_process';
let src = await readFile('src.js', 'utf8');
src = src.replace("import './style.css';", '');
let a = await Promise.all(
  ['red', 'blue'].map(
    async (c) =>
      'data:model/gltf-binary;base64,' +
      (await readFile(`public/assets/football-${c}.glb`)).toString('base64'),
  ),
);
src = src.replace("'/assets/football-'+(t?'blue':'red')+'.glb'", JSON.stringify(a) + '[t]');
await writeFile('standalone-entry.js', src);
try {
  execFileSync('./node_modules/.bin/esbuild', [
    'standalone-entry.js',
    '--bundle',
    '--format=iife',
    '--minify',
    '--outfile=standalone-bundle.tmp',
  ]);
  let html = await readFile('index.html', 'utf8'),
    css = await readFile('style.css', 'utf8'),
    js = (await readFile('standalone-bundle.tmp', 'utf8')).replaceAll('</script', '<\\/script');
  html = html
    .replace('</head>', () => `<style>${css.slice(css.indexOf(':root'))}</style></head>`)
    .replace('<script type="module" src="/src.js"></script>', () => `<script>${js}</script>`);
  await writeFile('/home/user/Juego-futbol-mejorado.html', html);
} finally {
  await unlink('standalone-entry.js');
  await unlink('standalone-bundle.tmp').catch(() => {});
}
