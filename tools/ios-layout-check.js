// Injected at document start by the debug simulator bridge only.
window.__MS_NO_STATS = true;
window.addEventListener('load', async () => {
  const report = text => window.webkit.messageHandlers.layoutCheck.postMessage(text);
  window.addEventListener('error', e => report('FAIL ' + e.message + ' line ' + e.lineno));
  const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
  const wait = async (check, label) => {
    for (let i = 0; i < 200; i++) {
      if (check()) return;
      await sleep(100);
    }
    throw Error('Timed out waiting for ' + label);
  };
  const visible = selector => document.querySelector(selector)?.offsetWidth;
  const click = selector => document.querySelector(selector).click();
  const screen = async (name, selectors) => {
    await sleep(550);
    const app = getComputedStyle(document.querySelector('#app'));
    const top = parseFloat(app.paddingTop), bottom = innerHeight - parseFloat(app.paddingBottom);
    for (const selector of selectors) {
      const el = document.querySelector(selector);
      if (!el?.offsetWidth) throw Error(name + ' missing ' + selector);
      const r = el.getBoundingClientRect();
      if (r.top < top - 1 || r.bottom > bottom + 1 || r.left < -1 || r.right > innerWidth + 1)
        throw Error(name + ' clipped ' + selector + ' ' + JSON.stringify(r));
    }
    report(name + ' ' + innerWidth + 'x' + innerHeight + ' safe ' + top + '..' + bottom);
    await sleep(3000);
  };
  try {
    await wait(() => visible('#hLearn') && !document.querySelector('#boot'), 'home');
    if (window.Capacitor?.isNativePlatform() && !window.Capacitor.isPluginAvailable('ShipNative')) {
      throw Error('Missing ShipNative heartbeat plugin');
    }
    await screen('home', ['#hLearn','#hPlay','#hHow','#hProfile']);
    if (visible('#trules') || visible('#trules-gone')) throw Error('Rules visible behind home');
    click('#hProfile');
    await wait(() => visible('#saveGo2'), 'profile');
    click('#saveGo2');
    await screen('signin', ['#svApple','#svGoogle','#svMail','#svBack']);
    click('#svBack');
    click('#pClose');
    click('#hHow');
    await wait(() => visible('.guide'), 'guide');
    const guide = document.querySelector('.guide');
    if (guide.scrollWidth > guide.clientWidth + 1) throw Error('Guide overflows horizontally');
    await screen('guide', ['#pmDone','.guideMoves']);
    click('#pmDone');
    await wait(() => visible('#hDaily'), 'return from guide');
    click('#hDaily');
    await wait(() => visible('#dDeal'), 'daily');
    await screen('daily', ['#dDeal','#dBack','#dX']);
    click('#dBack');
    await wait(() => visible('#hLearn'), 'return from daily');
    report('starting lesson');
    click('#hLearn');
    report('waiting for lesson deal');
    await wait(() => visible('#capNext') && !document.querySelector('#capNext').disabled, 'deal');
    click('#capNext');
    await wait(() => visible('#capNext') && document.querySelector('#capT').textContent.includes('Your nine cards'), 'lesson');
    await screen('lesson', ['#cap','#capNext','#capSkip']);
    click('#capSkip');
    await wait(() => visible('#hPlay'), 'return from lesson');
    click('#hPlay');
    await screen('setup', ['#rNew','#rClose','#pickRules']);
    click('#rNew');
    await wait(() => visible('#trOk') && visible('#bReady'), 'deal');
    click('#trOk');
    const me = window.__ms.game().players[0];
    if (me.hand.length !== 3 || me.up.length !== 3 || me.down.length !== 3) throw Error('Wrong deal');
    await screen('swap', ['#bReady', ...me.hand.concat(me.up).map(c=>'#cards [data-id="'+c.id+'"]')]);
    click('#bReady');
    await wait(() => window.__ms.game().phase === 'play', 'first turn');
    await screen('play', ['#bNew','#bRules']);
    report('PASS');
  } catch (error) { report('FAIL ' + error.message); }
}, {once:true});
