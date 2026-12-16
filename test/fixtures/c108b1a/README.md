# Three sessions from the handover

The inputs are the independent source files in Git commit `c108b1aa60f4238d597d18ea02d17b65784a37d0`. The current game is never the source of these fixtures.

The original `src/reference.html` predates the hand-first rule. In seed 42, step 23, the old page plays card 41 and leaves three hand cards and two face-up. The handover plays card 33 and leaves two in hand and three face-up. Comparing subsequent moves to the old page would require restoring that defect. Use `node tools/compare.js src/reference.html 42` to examine that divergence.

The default comparison checks every recorded line exactly, including both players’ zone counts, card IDs on the pile, turns, results, rule setup, profile, chat and tutorial achievements. Both sides must have zero page errors. The historical wording substitutions apply only to the explicit historical HTML. During rapid play the driver reads the pile in the same browser task as the tap so an intervening CPU turn cannot race the assertion.

## Repeated leads, 16 December

The default comparison now uses the exact 37 revised steps in [repeated-leads.json](../repeated-leads.json) for game two of seeds 7 and 2026. The old high-card script kept picking up the same pile. On the third repeated lead the computer now varies its play. The changed spans run from step 88 through 98 and 75 through 100 respectively, up to the existing script cutoff. The other 418 steps still use the original recordings. Both extended sessions also reached an ordinary finish after the change. Run `node tools/compare.js --handover` for the unmodified comparison.

## Reproduce independently

From the project root with dependencies installed and CHROME_PATH set, use a fresh scratch directory. In PowerShell run

```powershell
$env:SHOTS = (New-Item -ItemType Directory -Path (Join-Path $env:TEMP ([guid]::NewGuid().ToString()))).FullName
git archive --format=tar --output="$env:SHOTS/pre.tar" c108b1aa60f4238d597d18ea02d17b65784a37d0 src
New-Item -ItemType Directory "$env:SHOTS/before"
tar -xf "$env:SHOTS/pre.tar" -C "$env:SHOTS/before"
@'

const fs=require('fs'),path=require('path');
const out=process.env.SHOTS;
const js=require('esbuild').buildSync({entryPoints:[out+'/before/src/ui/main.js'],nodePaths:[path.resolve('node_modules')],bundle:true,write:false,minify:true}).outputFiles[0].text;
const css=fs.readFileSync(out+'/before/src/styles.css','utf8');
fs.writeFileSync(out+'/before.html',fs.readFileSync(out+'/before/src/index.template.html','utf8').replace('/*{{CSS}}*/',()=>css).replace('/*{{JS}}*/',()=>js));

'@ | node
npm.cmd run build
node tools/compare.js "$env:SHOTS/before.html" 42 7 2026
```

Inspect the before.html-*.json transcripts in the scratch directory. Review changed lines and explain any intended gameplay change before replacing a fixture. Each seed drives three games with the existing 60-move limit per player session, followed by four-seat setup and the tutorial. A capped game is explicitly marked in its transcript.
