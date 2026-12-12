// Screenshot of the Daily deal intro, to check the rules grid by eye. Usage: node tools/daily-rules-shot.js dist/index.html out.png
'use strict';
const puppeteer = require('puppeteer-core');
const path = require('path');
(async () => {
  const browser = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: 'new', args: ['--no-sandbox', '--disable-gpu'] });
  const page = await browser.newPage();
  await page.setViewport({ width: 390, height: 844, deviceScaleFactor: 2 });
  await page.goto('file://' + path.resolve(process.argv[2]), { waitUntil: 'load' });
  await new Promise(r => setTimeout(r, 1500));
  await page.evaluate(() => { const b = document.querySelector('#bDaily'); if (b) b.click(); });
  await new Promise(r => setTimeout(r, 900));
  await page.screenshot({ path: process.argv[3] || '/tmp/daily-rules.png' });
  await browser.close();
})().catch(e => { console.error(e); process.exit(1); });
