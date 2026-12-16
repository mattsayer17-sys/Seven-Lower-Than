'use strict';
// Only regenerate the terms. Support and privacy are maintained in public/.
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

fs.writeFileSync(path.join(__dirname, '..', 'public', 'terms.html'), terms);
console.log('wrote terms');
