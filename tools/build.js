'use strict';
// Bundles src/ui/main.js and src/styles.css into one self-contained dist/index.html.
//   node tools/build.js [--minify]
const fs = require('fs');
const path = require('path');
const esbuild = require('esbuild');
const root = path.join(__dirname, '..');
const minify = process.argv.includes('--minify');

const js = esbuild.buildSync({
  entryPoints: [path.join(root, 'src/ui/main.js')],
  bundle: true, format: 'iife', target: 'es2020', minify, write: false, legalComments: 'none', charset: 'utf8',
}).outputFiles[0].text;
const css = fs.readFileSync(path.join(root, 'src/styles.css'), 'utf8');
let html = fs.readFileSync(path.join(root, 'src/index.template.html'), 'utf8');
// function replacers so "$" in the code is never treated as a replacement pattern
html = html.replace('/*{{CSS}}*/', () => css).replace('/*{{JS}}*/', () => js.replace(/<\/script>/gi, '<\\/script>'));
// Prevent legacy server assets and local screenshots leaking into a web release.
fs.rmSync(path.join(root, 'dist'), { recursive: true, force: true });
fs.mkdirSync(path.join(root, 'dist'), { recursive: true });
fs.writeFileSync(path.join(root, 'dist/index.html'), html);
// static files next to the page: icons, share image, web app manifest
// (folders too: .well-known holds the file that lets invite links open the iPhone app)
fs.cpSync(path.join(root, 'public'), path.join(root, 'dist'), { recursive: true });
console.log('dist/index.html', (html.length / 1024).toFixed(1) + ' KB');

// Capacitor copies the entire webDir. Only stage app assets, never the
// server bundle, stale review screenshots, or other local build output.
const nativeDir = path.join(root, 'dist-ios');
fs.rmSync(nativeDir, { recursive: true, force: true });
fs.mkdirSync(nativeDir);
for (const file of ['index.html', 'sfx', 'deck.webp', 'felt.webp', 'replay-header.webp', 'apple-touch-icon.png', 'icon-192.png', 'icon-512.png', 'manifest.webmanifest', 'og.png']) {
  fs.cpSync(path.join(root, 'dist', file), path.join(nativeDir, file), { recursive: true });
}
