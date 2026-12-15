'use strict';
// Writes terms.html and support.html from one template, so the three pages share a look
// and the contact details live in one place. Run: node tools/legal-pages.js
const fs = require('fs');
const path = require('path');
const CONTACT = 'hello@playshiphead.com';
const UPDATED = '24 November 2026';
const page = (title, body) => `<!doctype html>
<html lang="en-GB"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<title>${title} · Shiphead</title><meta name="robots" content="index,follow"><link rel="icon" href="/icon-192.png">
<style>
:root{color-scheme:dark}body{margin:0;background:#0f1a14;color:#ece7da;font:16px/1.6 -apple-system,BlinkMacSystemFont,"Inter Tight","Segoe UI",sans-serif}
main{max-width:680px;margin:0 auto;padding:max(28px,env(safe-area-inset-top)) 22px 60px}
h1{font-size:28px;line-height:1.2;margin:0 0 4px}h2{font-size:18px;margin:28px 0 6px;color:#d8b55a}
p,li{color:#cfc9b9}a{color:#e2c06b}small{color:#8f8a7c}ul{padding-left:20px}
.top{display:flex;align-items:center;gap:10px;margin-bottom:24px;text-decoration:none;color:#ece7da;font-weight:700}
.top img{width:32px;height:32px;border-radius:8px}
</style></head><body><main>
<a class="top" href="/"><img src="/icon-192.png" alt="">Shiphead</a>
<h1>${title}</h1><small>Last updated ${UPDATED}</small>
${body}
<h2>Contact</h2><p>Email <a href="mailto:${CONTACT}">${CONTACT}</a>. We reply within 5 working days.</p>
</main></body></html>
`;

// privacy.html is maintained directly alongside the app privacy manifest.
const privacy = fs.readFileSync(path.join(__dirname, '..', 'public', 'privacy.html'), 'utf8');

const terms = page('Terms of use', `
<p>By playing Shiphead you agree to these terms. They are short on purpose.</p>
<h2>The game</h2>
<p>Shiphead is free to play. It is a game of cards and skill with no gambling, no cash prizes and nothing of real-world value to win.</p>
<h2>Playing fair</h2>
<ul><li>Pick a name that is not offensive and does not pretend to be someone else.</li>
<li>Don't harass other players, cheat, or try to break, overload or reverse-engineer the service.</li></ul>
<p>We can remove names, end tables, or close accounts that break these rules.</p>
<h2>The service</h2>
<p>We work hard to keep the game running but can't promise it will always be available or free of bugs. The game is provided as it is, and to the extent the law allows we are not liable for losses from using it. Nothing here affects your statutory rights.</p>
<h2>Changes</h2>
<p>We may update these terms. If the change matters we will say so in the game. These terms are governed by the law of England and Wales.</p>
`);

const support = page('Help', `
<h2>How do I play?</h2><p>Open the game and the first hand is already dealt. The welcome card shows the house rules; tap <b>Rules</b> for the full list, or replay the tour from the menu.</p>
<h2>How do I play with friends?</h2><p>Tap <b>Online</b>, make a table and share the link or code. Friends tap the link and sit down, no sign-up needed.</p>
<h2>Someone is being abusive</h2><p>Press and hold their name at the table to block or report them. Blocked players' reactions are hidden from you.</p>
<h2>How do I delete my data?</h2><p>Open your profile and tap <b>Delete my data</b> at the bottom. See the <a href="/privacy">privacy policy</a>.</p>
<h2>Something is broken</h2><p>Email us with what happened, your phone model and, if you can, a screenshot.</p>
`);

const out = path.join(__dirname, '..', 'public');
fs.writeFileSync(path.join(out, 'privacy.html'), privacy);
fs.writeFileSync(path.join(out, 'terms.html'), terms);
fs.writeFileSync(path.join(out, 'support.html'), support);
console.log('wrote privacy, terms, support');
