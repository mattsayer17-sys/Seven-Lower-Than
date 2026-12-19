// Run against the staged iOS HTML. Optionally pass public/index.html from the build 19 IPA.
'use strict';
const fs = require('node:fs'), assert = require('node:assert/strict');
const puppeteer = require('puppeteer-core');
const out = process.env.SHOTS || '../evidence';
fs.mkdirSync(out,{recursive:true});
const candidate = fs.readFileSync('dist-ios/index.html');
const old = process.argv[2] && fs.readFileSync(process.argv[2]);
const wait = ms => new Promise(r=>setTimeout(r,ms));
(async()=>{
  const browser = await puppeteer.launch({executablePath:process.env.CHROME_PATH,headless:true});
  try {
    const page = await browser.newPage(), errors=[];
    page.on('pageerror',e=>errors.push(e.message));
    let html = old || candidate;
    await page.setRequestInterception(true);
    page.on('request',r=>{
      const audio=/^http:\/\/localhost\/sfx\/([a-z]+\.mp3)$/.exec(r.url());
      if(audio) return r.respond({contentType:'audio/mpeg',body:fs.readFileSync('dist-ios/sfx/'+audio[1])});
      return r.respond(r.isNavigationRequest()?{contentType:'text/html',body:html}:{status:204});
    });
    const goto = async () => {
      await page.goto('http://localhost/');
      await page.waitForSelector('#firstRandom,#hQuick',{visible:true});
      if (await page.$('#firstRandom')) await page.$eval('#firstRandom',b=>b.click());
      await page.waitForSelector('#hQuick',{visible:true});
    };
    const shot = name => page.screenshot({path:out+'/'+name+'.png'});
    const ev = (fn,...args)=>page.evaluate(fn,...args);
    const tap = s=>page.tap(s);
    const size = (width,height)=>page.setViewport({width,height,hasTouch:true});
    async function stinger(tag){
      const replay=await ev(()=>{
        const S=window.Shed;
        return [0,1].flatMap(turn=>[0,1].map(stock=>{
          const g=S.newGame({players:2,rules:S.makeRuleset({custom:[{rank:'3',effect:'stinger'}],transparentOn:true,transparentRank:'4'}),seed:3});
          const p=g.players[turn];
          g.phase='play';g.turn=turn;g.draw.length=stock;
          g.pile=[{rank:'3',suit:'H',id:101}];
          p.hand=[{rank:'2',suit:'C',id:102}];
          p.up=[{rank:'4',suit:'C',id:103},{rank:'J',suit:'H',id:104}];
          return [turn,stock,S.cpuChoose(g,turn).kind,S.play(g,turn,[103]).ok];
        }));
      });
      console.log(tag,'[seat, stock, CPU, face-up accepted]',replay);
      for(const [,stock,cpu,allowed] of replay){
        const bug=tag==='19'&&!stock;
        assert.equal(cpu,bug?'play':'pickup');
        assert.equal(allowed,bug);
      }
    }
    await size(390,844);
    await goto();
    await page.waitForSelector('#boot',{hidden:true});
    if(old){
      await wait(3500);
      assert.match(await page.$eval('#hQuick',e=>e.textContent),/Quick game/);
      assert.ok(await ev(()=>!!document.querySelector('#trules')));
      await stinger('19');
      await shot('19-home');
    }
    // Freeze CSS transitions on a real card, then seek to exact points on each side of 90 degrees.
    async function frames(tag) {
      const timing=await ev(()=>{
        const e=document.querySelector('.card.down');
        const clone=e.cloneNode(true);
        clone.className='card big down';
        clone.style.cssText='position:fixed;top:100px;left:100px;z-index:99999;--cw:100px;--flip-time:1800ms;background:transparent';
        clone.id='sample';
        clone.style.setProperty('--backimg',getComputedStyle(e).getPropertyValue('--backimg'));
        const felt=document.createElement('div');
        felt.style.cssText='position:fixed;inset:0;background:#104739;z-index:99998';
        document.body.append(felt);
        document.body.appendChild(clone);
        clone.querySelector('.inner').style.transitionDelay='';
        const inner=clone.querySelector('.inner');
        getComputedStyle(inner).transform;
        clone.classList.remove('down');
        window.transitions=clone.getAnimations({subtree:true}).filter(a=>a.transitionProperty);
        window.transitions.forEach(a=>a.pause());
        return window.transitions.map(a=>[a.transitionProperty,a.effect.getTiming().delay,a.effect.getTiming().duration]);
      });
      console.log(tag,timing);
      assert.ok(timing.some(([k,,d])=>k==='transform'&&d===1800));
      for(const ms of [450,870,900,930,1500]){
        const state=await ev(t=>{
          window.transitions.forEach(a=>a.currentTime=t);
          const el=document.getElementById('sample');
          const style=s=>getComputedStyle(el.querySelector(s));
          const m=new DOMMatrix(style('.inner').transform);
          return [m.m11,style('.back').visibility,getComputedStyle(el,'::before').width];
        },ms);
        console.log(tag,ms,state);
        if(ms===450) assert.equal(state[1],tag==='19'?'hidden':'visible');
        if(ms===900 && tag!=='19') assert.equal(state[2],'2px');
        await page.screenshot({path:out+'/'+tag+'-'+ms+'.png',clip:{x:85,y:90,width:130,height:160}});
      }
      await ev(()=>{const el=document.getElementById('sample');el.previousElementSibling.remove();el.remove();});
    }
    if(old) await frames('19');
    const name=await ev(()=>{
      const settings=JSON.parse(localStorage.getItem('ms.settings'));
      Object.assign(settings,{sound:false,transparentOn:true,transparentRank:'4',players:4,
        sevensLower:false,lowerRank:'J',skipOn:true,skipRank:'7',
        custom:[{rank:'10',power:1}],saved:[{name:'Old',opts:{sevensLower:false,lowerRank:'A',blindFollow:true}}]});
      localStorage.setItem('ms.settings',JSON.stringify(settings));
      return window.__ms.prof().name;
    });
    html=candidate;
    await goto();
    assert.deepEqual(await ev(()=>{
      const s=window.__ms.settings(), old=s.saved[0].opts;
      return [s.sevensLower,s.lowerRank,s.skipOn,s.custom,old.sevensLower,old.lowerRank,old.blindFollow];
    }),[true,'7',false,[],true,'7',true]);
    console.log('PASS legacy settings and saved preset migration');
    await stinger('candidate');
    await frames('candidate');
    for(const [w,h] of [[390,844],[320,568],[375,667],[844,390]]) {
      await size(w,h);
      for(const large of [false,true]) {
        const style=await page.addStyleTag({content:large?
          '.guide{font-size:24px!important}.club .homeBtns button{font-size:29px!important}.club small{font-size:19px!important}.club{padding-block:47px 34px!important}':'/* default */'});
        for(const view of ['home','guide']){
          await page.waitForSelector(view==='home'?'#hQuick':'#pmWatch',{visible:true});
          const layout=await ev(()=>{
            const sh=document.querySelector('#modal .sheet');
            return [sh.scrollWidth<=sh.clientWidth+1,document.querySelectorAll('#modal:not(.hidden) .sheet,#trules,#coach').length,
              [...sh.querySelectorAll('button,.guideMoves,.guide li')].filter(el=>el.scrollWidth>el.clientWidth+1).map(el=>el.id||el.tagName)];
          });
          assert.deepEqual(layout,[true,1,[]],w+' '+view+' '+JSON.stringify(layout));
          if(w===390||w===320) await shot(view+'-'+w+(large?'-large':''));
          if(view==='home') await page.click('#hHow');
          else {
            assert.ok(!await ev(()=>document.querySelector('.guideMoves').innerText.includes('4')));
            await page.click('#pmDone');
          }
        }
        await style.evaluate(e=>e.remove());
      }
      console.log('PASS home and guide, regular and 150%',w,h);
    }
    await size(390,844);
    await page.click('#hHow');
    await page.click('#pmWatch');
    await page.waitForFunction(()=>window.__ms.tour()?.exchange,{timeout:50000});
    const pair=await ev(()=>window.__ms.tour().exchange);
    assert.equal(await ev(()=>document.querySelectorAll('#modal:not(.hidden),#trules,#coach').length),0);
    await shot('swap');
    await tap('.card[data-id="'+pair.id+'"]');
    assert.equal(await ev(()=>window.__ms.ui().swapSel),pair.id);
    await tap('.card[data-id="'+pair.dest+'"]');
    await page.waitForFunction(id=>window.__ms.game().players[0].up.some(c=>c.id===id),{timeout:2000},pair.id);
    await tap('#capSkip');
    await page.waitForSelector('#hQuick',{visible:true});
    await goto();
    assert.deepEqual(await ev(()=>[window.__ms.prof().name,window.__ms.settings().players,window.__ms.settings().sound,window.__ms.settings().transparentOn]),[name,4,false,true]);
    console.log('PASS upgrade, manual swap, skip and saved preferences');
    await ev(()=>localStorage.clear());
    await goto();
    await page.waitForSelector('#boot',{hidden:true});
    await page.click('#hHow');
    assert.deepEqual(await ev(()=>[...document.querySelectorAll('.guideMoves .guideFace')].map(c=>c.ariaLabel)),['6','8','4']);
    await shot('standard-guide');
    await page.$eval('#pmWatch',e=>e.scrollIntoView());
    await shot('action-cards');
    await page.click('#pmDone');
    await ev(()=>{
      localStorage.clear();
      localStorage.setItem('ms.settings',JSON.stringify({players:2,transparentOn:true,custom:[{rank:'3',effect:'stinger'}]}));
    });
    await goto();
    await page.waitForSelector('#boot',{hidden:true});
    await ev(()=>{
      const m=window.__ms,g=m.game(),p=g.players[0];
      document.querySelector('#modal').classList.add('hidden');
      const deck=[...g.draw,...g.players.flatMap(q=>[...q.hand,...q.up,...q.down])];
      const take=code=>deck.splice(deck.findIndex(c=>c.rank+c.suit===code),1)[0];
      p.hand=[take('2C')];p.up=[take('JH'),take('4C')];p.down=['6D','7S','9C'].map(take);
      g.pile=[take('5H'),take('3H')];g.draw=[];
      const other=g.players[1];
      other.up=[take('7C'),take('7H')];other.down=deck.splice(0,3);other.hand=deck.splice(0,12);
      g.players.forEach(q=>{
        q.up.forEach((c,i)=>c._uslot=i);
        q.down.forEach((c,i)=>c._slot=i);
      });
      g.burned=deck;g.phase='play';g.turn=0;g.openingRank=null;
      m.render();
    });
    await wait(950);
    await shot('stinger');
    const state=await ev(()=>{
      const get=s=>document.querySelector(s);
      const face=get('.card[data-id="'+window.__ms.game().players[0].up[1].id+'"]');
      const lock=get('#lock').getBoundingClientRect(), status=get('#status').getBoundingClientRect();
      return [get('#lockT').textContent,get('#status').textContent,get('#drawCount').textContent,
        face.classList.contains('tap'),face.classList.contains('dim'),lock.top>=status.bottom||lock.bottom<=status.top];
    });
    assert.deepEqual(state,['3 or 4 only','Pick up the pile','Draw empty',false,true,true]);
    console.log('PASS legacy settings and Stinger display',state);
    assert.deepEqual(errors,[]);
    console.log('PASS fresh standard guide');
  } finally {await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
