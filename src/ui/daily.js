import { trackShare } from './feedback.js';
import { $ } from './dom.js';
import { prof } from './profile.js';

// ---------- daily deal ----------
const dayKey = () => new Date().toISOString().slice(0, 10);

const isoDay = d => d.toISOString().slice(0, 10);

function hashSeed(s) {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0 & 0x7fffffff;
}

// Streak: days in a row with a counted daily, and one missed day a week forgiven (agreed 6 Dec).
// Today not played yet does not break it.
function dailyStreak(p) {
  const d = new Date(dayKey() + 'T00:00:00Z');
  if (!p.daily[isoDay(d)]) d.setUTCDate(d.getUTCDate() - 1);
  let n = 0, i = 0, lastFree = -99;
  for (; i < 800; i++) {
    if (p.daily[isoDay(d)]) n++;
    else {
      const prev = new Date(d); prev.setUTCDate(prev.getUTCDate() - 1);
      if (n && i - lastFree >= 7 && p.daily[isoDay(prev)]) lastFree = i;
      else break;
    }
    d.setUTCDate(d.getUTCDate() - 1);
  }
  return n;
}

// Daily #1 was 1 Dec 2026
const dailyNo = day => Math.round((Date.parse(day + 'T00:00:00Z') - Date.parse('2026-12-01T00:00:00Z')) / 864e5) + 1;
const tries = () => { const p = prof(); return (p.dailyTry = p.dailyTry || {}); };
const dailyTried = day => !!tries()[day] || !!prof().daily[day];
function markDailyTry(day) { tries()[day] = 1; }

const dailyLine = d => (d.res === 'win' ? 'Won' : d.res === 'mouse' ? 'Hit Rock Bottom' : 'Safe') + ' in ' + d.turns + ' turns' + (d.picked != null ? ', picked up ' + d.picked : '');

function shareText(day, d) {
  if (!d) return '';
  const st = dailyStreak(prof());
  const line = d.res === 'win' ? 'Won in ' + d.turns + ' turns, picked up ' + (d.picked || 0)
    : d.res === 'mouse' ? 'Hit Rock Bottom with ' + d.left + ' card' + (d.left === 1 ? '' : 's') + ' left'
    : 'Safe in ' + d.turns + ' turns, picked up ' + (d.picked || 0);
  return 'Shiphead Daily #' + dailyNo(day) + '\n' + line + (st > 1 ? '\nStreak ' + st : '') + '\nplayshiphead.com';
}

// time to the next deal (a new one every midnight UTC, the same for everyone)
function nextDealIn() {
  const ms = Date.parse(dayKey() + 'T00:00:00Z') + 864e5 - Date.now();
  const h = Math.floor(ms / 36e5), m = Math.max(1, Math.floor(ms % 36e5 / 6e4));
  return h ? h + 'h ' + m + 'm' : m + 'm';
}

function copyText(t, btn) {
  const fb = () => {
    const sh = document.querySelector('.sheet');
    if (!sh || sh.querySelector('.copyta')) return;
    const ta = document.createElement('textarea');
    ta.readOnly = true;
    ta.value = t;
    ta.className = 'copyta';
    sh.appendChild(ta);
    ta.focus();
    ta.select();
    btn.textContent = 'Select and copy';
  };
  try {
    navigator.clipboard.writeText(t).then(() => {
      btn.textContent = 'Copied';
    }, fb);
  } catch (e) {
    fb();
  }
}

function dailyBlock(day, counted) {
  const p = prof(),
    d = p.daily[day];
  const practice = counted ? '' : 'Practice game, not counted. ';
  if (!d) return '<h3>Daily #' + dailyNo(day) + '</h3><p style="margin-bottom:8px">' + practice + 'Next deal in ' + nextDealIn() + '</p>';
  const st = dailyStreak(p);
  return '<h3>Daily #' + dailyNo(day) + '</h3><p style="margin-bottom:8px">' + practice + (counted ? '' : 'Your go today: ') + dailyLine(d) + (st > 1 ? ' · ' + st + ' day streak' : '') + '. Next deal in ' + nextDealIn() + '</p><div class="btns" style="margin:0 0 6px"><button class="btn primary" id="dShare2">Share result</button></div>';
}

// The phone's own share sheet where there is one (WhatsApp, Messages), otherwise copy to the clipboard
function shareResult(t, btn) {
  trackShare('daily');
  if (navigator.share) { navigator.share({ text: t }).catch(e => { if (!e || e.name !== 'AbortError') copyText(t, btn); }); return; }
  copyText(t, btn);
}

function wireShare(day) {
  const b = $('#dShare2');
  if (b && day) b.onclick = () => shareResult(shareText(day, prof().daily[day]), b);
}

function topPanel() {
  const p = prof(),
    k = dayKey(),
    d = p.daily[k],
    st = dailyStreak(p),
    streak = st > 1 ? ' · ' + st + ' day streak' : '';
  const daily = d
    ? '<div class="row"><span>Daily #' + dailyNo(k) + '<small>' + dailyLine(d) + streak + '. Next deal in ' + nextDealIn() + '</small></span><span class="ctl"><button class="btn sm primary" id="dShare">Share</button><button class="btn sm" id="dPlay">Practise</button></span></div>'
    : dailyTried(k)
      ? '<div class="row"><span>Daily #' + dailyNo(k) + '<small>Today\'s go is used up' + streak + '. Next deal in ' + nextDealIn() + '</small></span><span class="ctl"><button class="btn sm" id="dPlay">Practise</button></span></div>'
      : '<div class="row"><span>Daily #' + dailyNo(k) + '<small>Same cards for everyone today. One go counts' + streak + '</small></span><span class="ctl"><button class="btn sm primary" id="dPlay">Play</button></span></div>';
  return daily + '<div class="row"><span>How to play<small>Watch a short walkthrough or read it</small></span><span class="ctl"><button class="btn sm" id="tourBtn">Watch</button><button class="btn sm" id="primerBtn">Read</button></span></div>' + '<div class="row"><span>Practise a rules vote<small>See how a house-rules vote works before you play friends online</small></span><span class="ctl"><button class="btn sm" id="voteBtn">Try it</button></span></div>';
}

// ---------- effects: motion that explains play ----------

export { copyText, dailyBlock, dailyNo, dailyStreak, dailyTried, dayKey, hashSeed, markDailyTry, nextDealIn, shareResult, shareText, topPanel, wireShare };
