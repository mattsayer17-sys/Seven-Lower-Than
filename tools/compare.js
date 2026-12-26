'use strict';
// Default transcripts were captured from ios-1.0-b34 (66371a8) with tools/drive.js.
// They include the face-up pickup rule. Account controls moved in Build 36.
// --historical preserves the previous adjusted comparison, --handover the original.
//   node tools/compare.js [baseline.html] [seed ...]
// Same transcript and zero page errors in the current build = no behaviour change.
const { spawnSync } = require('child_process');
const path = require('path');
const root = path.join(__dirname, '..');
const args = process.argv.slice(2);
const handover = args[0] === '--handover';
const historical = args[0] === '--historical';
if (handover || historical) args.shift();
const baseline = args[0]?.endsWith('.html') ? args.shift() : null;
const legacy = baseline && path.resolve(root, baseline) === path.resolve(root, 'src/reference.html');
const seeds = args.length ? args : ['42', '7', '2026'];
if (!seeds.every(s => /^\d+$/.test(s))) throw new Error('Expected numeric seeds');
const run = (file, seed) => {
  const r = spawnSync('node', [path.join(__dirname, 'drive.js'), file, '3'], { cwd: root, env: { ...process.env, SEED: seed }, encoding: 'utf8', maxBuffer: 1 << 26, timeout: 480000 });
  if (r.status !== 0) throw new Error('driver failed on ' + file + ' seed ' + seed + '\n' + (r.error || r.stderr.slice(0, 600)));
  if (process.env.SHOTS) require('fs').writeFileSync(path.join(process.env.SHOTS, path.basename(file) + '-' + seed + '.json'), r.stdout);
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
const fixture = handover || historical ? 'c108b1a' : 'ios-1.0-b34';
console.log('Comparison baseline:', baseline || fixture);
let bad = 0;
for (const seed of seeds) {
  const a = baseline ? run(baseline, seed) : require('../test/fixtures/' + fixture + '/' + seed + '.json');
  // Two scripted players used to force endless pickups. Keep the original
  // recordings intact and check every changed step against its exact new value.
  const update = !baseline && historical && require('../test/fixtures/repeated-leads.json')[seed];
  const expected = a.transcript.slice();
  if (!baseline && fixture === 'ios-1.0-b34') {
    // Preserve every Build 34 game step and the original recordings. The
    // profile now shows XP, local players, duel stats and analytics consent.
    // Check the exact additions for each deal, including the new numbers.
    const progress = {
      42: [30,'Lost 2 in a row','4 / 6','11 / 18'],
      7: [30,'Lost 2 in a row','6 / 5','14 / 12'],
      2026: [40,'Won the last hand','11 / 1','9 / 13']
    }[seed];
    const step = expected.findIndex(line => line.startsWith('profile My account'));
    if (step >= 0) expected[step] = expected[step].replace(
      'Guest player Back up your games or restore a previous record. Sign up Sign in Display name Save name',
      'Display name Save name Guest player Back up your games or restore a previous record. Sign up Sign in');
    if (step >= 0 && progress) {
      const [xp,form,burns,piles] = progress;
      expected[step] = expected[step]
        .replace('Sign in Player 1', 'Sign in Lookout '+xp+' XP '+(60-xp)+' XP to Navigator Profile frames · 2/7 Collection More ways to play Player 1')
        .replace('Players Player 1 Avatar','Players on this device Player 1 Add another local player Avatar')
        .replace('CPU Medium 2 games','CPU Medium 2 games Duels: '+form+' Burns '+burns+' · Biggest pickup '+piles)
        .replace('Add a player Add player Privacy','Share play statistics Game activity linked by a random device ID. No player names. Privacy');
    }
  }
  if (update) {
    const { start, lines } = update;
    if (!expected[start + lines.length - 1]?.startsWith('G1 capped ')) throw new Error('Unexpected fixture boundary');
    console.log('  Seed ' + seed + ': checking revised CPU moves at steps ' + start + '–' + (start + lines.length - 1));
    expected.splice(start, lines.length, ...lines);
  }
  // This fixture uses a table with blind follow disabled. Preserve every
  // move and the original transcripts, and check the revised help text exactly.
  if (!baseline && historical) {
    // A second click during a blind flip used to preselect that same card
    // after a pickup. Require a fresh Play and the identical resulting table.
    const unqueued = {7:[140,'26','35.9.26','9010|4330'],2026:[134,'32','30.32','4020|0330']}[seed];
    if (unqueued) {
      const [step, id, pile, seats] = unqueued;
      const move = `${id} \u2192 play 1 1 ${pile} ${seats} 0 `;
      if (expected[step] !== 'tap ' + move) throw new Error('Unexpected pickup fixture');
      expected[step] = 'play ' + move;
    }
    // This fixture is a guest with zero Daily attempts. Require all the new
    // labels and empty Daily counts, preserving the original CPU and game totals.
    // Seeds 42 and 2026 each unlock Down to the wire on their only win.
    const lastFlips = ['42', '2026'].includes(String(seed)) ? 1 : 0;
    // 42 ends L/L/W, 7 ends L/L and 2026 ends L/W. Capped games don't count.
    const rate = {42: 33, 7: 0, 2026: 50}[seed];
    const streak = String(seed) === '7' ? 0 : 1;
    const chat = expected.indexOf('chat Tali hello|1');
    if (chat >= 0) expected[chat] = 'chat Tali hello|temporary';
    const profile = expected.findIndex(line => line.startsWith('profile '));
    if (profile >= 0) expected[profile] = expected[profile].replace(
      'Save your progress Free. Keeps your record, streaks and friends if you change phone Save Saved on another phone? Sign in',
      rate + '% Win rate ' + streak + ' Win streak ' + streak + ' Best recorded Keep your record Sign in to back up your wins and streaks. Sign in Daily Deal 0 Day streak 0 Best streak 0 / 0 Won / played Winning moments ' + lastFlips + ' Last flip 0 Photo finish 0 Clean sweep Won on your final blind flip, with a rival one card away, or before anyone else played a table card.');
    const i = expected.findIndex(line => line.startsWith('legend This table '));
    if (i >= 0) expected[i] = expected[i]
      .replace('legend This table ', 'legend This table \u00d7 ')
      .replace('Tap a card, then tap a lifted card of the same rank to keep it back. Play sends the rest. Two queens, keep one: tap a queen, tap the other, then Play. Face-down tries After a face-down card goes on, tap another face-down card to try it. A match goes on and you try again. A miss goes into your hand and your go ends. Anyone can stop a try with a legal tap of their own face-down card. The first legal tap wins.',
        'Tap a card to lift all its matches. Tap any you want to keep, then tap Play. If you have or draw another match, tap it before the next player plays.')
      .replace('The first time a action card', 'The first time an action card');
  }
  const b = run('dist/index.html', seed);
  let diff = 0;
  for (let i = 0; i < Math.max(a.transcript.length, b.transcript.length); i++) {
    // innerText spacing depends on whether a panel is on screen, so compare with spaces removed
    // and case-insensitively: labels moved from CSS capitals to sentence case on 21 Nov 2026, which changes innerText, not behaviour
    const squash = t => String(t).replace(/\s+/g, '').toLowerCase();
    const left = expected[i], right = b.transcript[i];
    const same = legacy
      ? squash(unProfile(unHouse(unNew(reword(left))))) === squash(unProfile(unHouse(unNew(right))))
      : left === right;
    if (!same) { if (++diff <= 3) console.log('  differs at ' + i + '\n    baseline: ' + a.transcript[i] + '\n    current : ' + b.transcript[i]); }
  }
  const ok = diff === 0 && !a.errors.length && b.errors.length === 0;
  if (!ok) bad++;
  console.log((ok ? 'PASS' : 'FAIL') + ' seed ' + seed + ': ' + b.transcript.length + ' steps, ' + diff + ' differences, page errors baseline ' + a.errors.length + ' / current ' + b.errors.length);
  if (b.errors.length) console.log(b.errors.join('\n'));
}
process.exit(bad ? 1 : 0);
