// Bundle the edge function: server/entry.mjs + handler + table + the engine, into .release/supabase/functions/shed/index.ts.
// Usage: node tools/build-fn.js
'use strict';
const esbuild = require('esbuild');
const fs = require('fs');
const crypto = require('crypto');
fs.mkdirSync('.release/supabase/functions/shed', { recursive: true });
esbuild.buildSync({ entryPoints: ['server/entry.mjs'], bundle: true, format: 'esm', platform: 'neutral', mainFields: ['module', 'main'], external: ['jsr:*','npm:*'], outfile: '.release/supabase/functions/shed/index.ts', minifyWhitespace: true, minifySyntax: true, charset: 'ascii', logLevel: 'warning' });
const src = '// @ts-nocheck\n' + fs.readFileSync('.release/supabase/functions/shed/index.ts', 'utf8');
fs.writeFileSync('.release/supabase/functions/shed/index.ts', src);
console.log('.release/supabase/functions/shed/index.ts ' + (src.length / 1024).toFixed(1) + ' KB sha ' + crypto.createHash('sha256').update(src).digest('hex').slice(0, 12));
