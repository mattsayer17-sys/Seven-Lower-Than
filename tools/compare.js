'use strict';
// Plays the reference build and the current build through the same scripted session and compares them.
//   node tools/compare.js [baseline.html] [seed ...]
// Same transcript and zero page errors in the current build = no behaviour change.
const { spawnSync } = require('child_process');
const path = require('path');
const root = path.join(__dirname, '..');
const args = process.argv.slice(2);
const baseline = args[0] && args[0].endsWith('.html') ? args.shift() : 'src/reference.html';
const seeds = args.length ? args : ['42', '7', '2026'];
const run = (file, seed) => {
  const r = spawnSync('node', [path.join(__dirname, 'drive.js'), file, '3'], { cwd: root, env: { ...process.env, SEED: seed }, encoding: 'utf8', maxBuffer: 1 << 26, timeout: 240000 });
  if (r.status !== 0) throw new Error('driver failed on ' + file + ' seed ' + seed + '\n' + r.stderr.slice(0, 600));
  return JSON.parse(r.stdout);
};
// Deliberate wording changes since the reference build. Applied to the baseline only, so behaviour still has to match exactly.
const REWORD = [
  // 13 Dec: the stinger is now a drawn SVG in the rules legend, not the bee emoji, so the text check drops the emoji from the reference
  ['🐝 ', ''],
  ["You're the Mouse", "You're the Shiphead"],
  ['Back to the shed.', 'Shuffle up and get revenge.'],
  [/ is the Mouse this round\./g, ' is the Shiphead this round.'],
  [/ is the Mouse\./g, ' is the Shiphead.'],
  ['is the Mouse.', 'is the Shiphead.'],
  // 12 Dec 2026: This table has Card reminders and Sound switches (same as Setup)
  [/Your turn always shows Close/, 'Your turn always shows Card reminders The first time a special card lands, say what it does Sound Card sounds and effects Close'],
  // 6 Dec 2026: header stats use drawn icons, so only the numbers remain as text
  [/ · 1st (\d+) · Mouse (\d+)/g, ' $1 $2'],
  [/· Mouse (\d+)/g, '· 🪨 $1'],
  [/1ST (\d+) MOUSE/g, '1ST $1 🪨 LAST'],
  ['🧀 Escape artist Avoid being the Mouse 5 games running', '😅 Escape artist Never the Shiphead 5 games running'],
  [/Profile 🐭 /g, 'Profile 🦊 '],
  // 6 Dec 2026: avatar picker draws the avatars, so the emoji row has no text
  [/ Rename 🐭 🦊 🐸 🐙 🦉 🐢/g, ' Rename'],
  ['The Mouse Shed', 'Shiphead'],
  // 21 Nov 2026: grammar fix in the move line
  [/\(You is out,/g, '(You are out,'],
  // Setup sheet headings: + Play against, + More, + Add a card rule, - Your own special cards, - Or pick one yourself
  [/^setup 7$/, 'setup 8'],
  // 21 Nov 2026: a stinger rule now lives in its own Stinger tick row, not the list of your own rules
  [/^custom 3 plays on anything\. Only the same rank can be played on it.*Your own rule×$/, 'custom '],
  [/^blocked \|2$/, 'blocked |1'],
  ['Games against other people will show here once online tables open. Records are saved on this device.', 'Play friends online and your record against each of them builds here, the same on their phone as on yours.'],
  // 24 Nov: policies, help and Delete my data under the profile
  [/Add profile Done$/, 'Add profile Done Privacy · Terms · Help · Delete my data'],
  // 6 Dec 2026: drawn avatars and no rock emoji in the profile (applied last, after the older rewordings)
  [/Profile 🦊 /g, 'Profile '],
  [/🪨 LAST/g, 'LAST'],
];
// Achievements added 20 Nov 2026. The current build lists and unlocks these on top of the original 13, so drop them from
// the current transcript and don't compare the unlocked count; which of the original 13 unlock is still compared via "ach=".
const NEW_ACH = ['clean', 'nosting', 'gotyou', 'lastcard', 'flawless', 'shutout', 'burn3', 'comeback', 'streak3', 'quick', 'full', 'win50', 'games25', 'daily7', 'banter', 'rules', 'host', 'collector'];
// the new ones are listed after the original 13, between the daily streak badge and the Add profile box
const NEW_ACH_TEXT = /(3 days in a row).*?(?= Add profile)/u;
const unNew = t => String(t)
  .replace(/ach=([\w,]*)/, (m, l) => 'ach=' + l.split(',').filter(x => x && !NEW_ACH.includes(x)).join(','))
  .replace(NEW_ACH_TEXT, '$1')
  .replace(/ACHIEVEMENTS \d+\/\d+/i, 'ACHIEVEMENTS #');
// 6 Dec 2026: the rules sheet says whether the table is standard and tags house rules HOUSE (current build only)
const unHouse = t => String(t).replace(/This table Standard rules[^.]*\.( [^.]*?(plain card here|does not burn)[^.]*\.)?/g, 'This table').replace(/HOUSE/g, '')
  // 6 Dec 2026 (later): a Move hints switch on the rules sheet (current only)
  .replace(/ ?Move hints What you can play each turn\. Your turn always shows/g, '')
  // 6 Dec 2026 (night): Save your progress card on the profile and nudge on the game-over sheet (current only)
  .replace(/ ?Save your progress Free\. Keeps your record, streaks and friends if you change phone Save Saved on another phone\? Sign in/g, '')
  .replace(/ ?Save your progress Keep your record, streaks and friends if you change phone Save Not now/g, '');
// 13 Dec 2026: profile redesign (close in header, Players / Your name / Avatar / Played-Won-Shiphead labels, achievements
// grouped as Unlocked and To unlock). Same behaviour, new layout; applied to both sides so only wording is ignored.
const unProfile = t => String(t)
  .replace(/Profile × /g, 'Profile ')
  .replace(/Players (.+?) Your name Save name Avatar Record/g, '$1 Rename Record')
  .replace(/Played (\d+) Won (\d+) Shiphead/g, 'Games $1 1st $2 Last')
  .replace(/Add a player Add player/g, 'Add profile Done')
  .replace(/(?:Achievements \d+\/31|ACHIEVEMENTS #) .*?(?= Add profile)/g, 'ACHIEVEMENTS # ');
const reword = t => REWORD.reduce((s, [a, b]) => typeof a === 'string' ? s.split(a).join(b) : s.replace(a, b), String(t));
let bad = 0;
for (const seed of seeds) {
  const a = run(baseline, seed), b = run('dist/index.html', seed);
  let diff = 0;
  for (let i = 0; i < Math.max(a.transcript.length, b.transcript.length); i++) {
    // innerText spacing depends on whether a panel is on screen, so compare with spaces removed
    // and case-insensitively: labels moved from CSS capitals to sentence case on 21 Nov 2026, which changes innerText, not behaviour
    const squash = t => String(t).replace(/\s+/g, '').toLowerCase();
    if (squash(unProfile(unHouse(unNew(reword(a.transcript[i]))))) !== squash(unProfile(unHouse(unNew(b.transcript[i]))))) { if (++diff <= 3) console.log('  differs at ' + i + '\n    baseline: ' + a.transcript[i] + '\n    current : ' + b.transcript[i]); }
  }
  const ok = diff === 0 && b.errors.length === 0;
  if (!ok) bad++;
  console.log((ok ? 'PASS' : 'FAIL') + ' seed ' + seed + ': ' + b.transcript.length + ' steps, ' + diff + ' differences, page errors baseline ' + a.errors.length + ' / current ' + b.errors.length);
  if (b.errors.length) console.log(b.errors.join('\n'));
}
process.exit(bad ? 1 : 0);
