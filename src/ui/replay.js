import { plugin } from './native.js';
import { store } from './state.js';

const duration = 8000, revealAt = 4000, resultAt = 5800;
const clamp = x => Math.min(1, Math.max(0,x));
const ease = x => (1-Math.cos(Math.PI*clamp(x)))/2;
const mix = (a,b,t) => a+(b-a)*t;
const pose = (a,b,t) => Object.fromEntries(['cx','cy','rot','s'].map(k=>[k,mix(a[k],b[k],t)]));

async function artwork(src) {
  const img = new Image();
  img.src = src;
  await img.decode();
  return img;
}

// Use the same cards, felt and seat layout as play. The camera never crosses the table.
function frame(ctx, m, ms) {
  const {deck,felt,width:w,y} = m;
  const rise = ease((ms-2150)/650), settle = ease((ms-5000)/700);
  const result = ease((ms-resultAt)/350), focus = rise-settle;
  const travel = ease((ms-200)/780);
  const turn = m.blind ? clamp((ms-3400)/1200) : m.mine ? 1 : rise;
  const pulse = Math.pow(Math.max(0,Math.cos(ms*.012)),6);
  ctx.setTransform(2,0,0,2,0,0);
  ctx.drawImage(felt,0,0,360,640);
  ctx.save();
  ctx.translate(0,42);
  function label(str,x,cy,size,color='#fff4db',font='Arial') {
    ctx.save();
    ctx.font = 'bold '+size+'px '+font;
    ctx.textAlign='center';
    ctx.textBaseline='middle';
    ctx.fillStyle=color;
    ctx.shadowColor='#041824';
    ctx.shadowBlur=6;
    ctx.fillText(str,x,cy,330);
    ctx.restore();
  }
  function card(p,c,flip=1,glow=0) {
    const index = c ? 'SHDC'.indexOf(c.suit)*13 + ['2','3','4','5','6','7','8','9','10','J','Q','K','A'].indexOf(c.rank) : 52;
    ctx.save();
    ctx.translate(p.cx,p.cy);
    ctx.rotate(p.rot*Math.PI/180);
    ctx.scale(p.s*Math.max(.016,flip),p.s);
    ctx.beginPath();
    ctx.roundRect(-w/2,-w*.7,w,w*1.4,w*.10);
    ctx.shadowColor=glow ? 'rgba(255,206,78,'+glow+')' : '#01102099';
    ctx.shadowBlur=glow ? 42 : 10;
    ctx.shadowOffsetY=glow ? 0 : 5;
    ctx.fillStyle='#fff';
    ctx.fill();
    ctx.shadowColor='transparent';
    ctx.clip();
    ctx.drawImage(deck,index%8*240,Math.floor(index/8)*336,240,336,-w/2,-w*.7,w,w*1.4);
    ctx.restore();
  }
  label('S H I P H E A D',180,-19,14,'#edcf94','Georgia');
  const last = m.cards.filter(p=>p.seat===m.seat);
  const pile = m.cards.filter(p=>p.seat===-1), top = pile.at(-1);
  const lead = top && m.previous != null;
  ctx.strokeStyle='#f7e7c444';
  ctx.beginPath();
  ctx.roundRect(180-w*.62,y-w*.83,w*1.24,w*1.66,12);
  ctx.stroke();
  for (const p of m.cards) {
    if (last.includes(p) || (lead && p===top)) continue;
    card(p,p.face);
  }
  if (lead) {
    const origin = m.origin || {cx:180,cy:m.previous===0?519:25,rot:0,s:m.previous===0?1:.5};
    const a = pose(origin,top,travel);
    a.s += .38*Math.sin(travel*Math.PI);
    a.cy -= 18*Math.sin(travel*Math.PI);
    const hidden = m.previous!==0 && !origin.face;
    card(a,hidden && travel<.5 ? null : top.face,hidden ? Math.abs(Math.cos(Math.PI*travel)) : 1);
  }
  if (m.burned) label('Burned  '+m.burned,m.burn,y+w*.63,11,'#d2dcd6');
  ctx.globalAlpha=1-focus;
  if (ms<5000) label(lead && ms<950 ? (m.previous===0?'Your turn':'Their turn') :
    (m.mine?'Your ':'Their ')+(m.blind?'last blind card':last.length>1?'last cards':'last card'),180,m.status+14,16);
  ctx.globalAlpha=1;
  ctx.fillStyle='rgba(2,13,24,'+(.57*focus+.26*result)+')';
  ctx.fillRect(0,-42,360,640);
  const count=m.played.length;
  m.played.forEach((c,i)=>{
    const from = last[i] || {cx:180,cy:m.mine?445:90,s:1,rot:0};
    const slot=i-(count-1)/2;
    const hero={cx:180+slot*48,cy:y+32,rot:slot*6,s:count>1?1.55:2.12};
    const end={cx:194+slot*26,cy:y+9,rot:7+slot*6,s:1};
    const p = pose(pose(from,hero,rise),end,settle);
    if (ms>2800 && ms<3400) p.rot+=Math.sin(ms*.047)*1.6;
    if (ms<2150 && ms>980) p.s*=1+.06*pulse;
    if (m.burnedOut && ms>5650) Object.assign(p,pose(p,{cx:m.burn,cy:y,rot:0,s:.62},ease((ms-5650)/460)));
    card(p,turn>=.5 ? c : null,Math.abs(Math.cos(turn*Math.PI)),ms>=4600?.93*focus:ms>980 && ms<2150?.4+.45*pulse:0);
  });
  if (ms>=resultAt) {
    ctx.globalAlpha=result;
    const cy=y+113;
    const band=ctx.createLinearGradient(0,0,360,0);
    band.addColorStop(0,'#06132200');band.addColorStop(.2,'#071a2eef');band.addColorStop(.8,'#071a2eef');band.addColorStop(1,'#06132200');
    ctx.fillStyle=band;
    ctx.fillRect(0,cy-39,360,78);
    ctx.fillStyle=m.lost?'#ffb69e':'#ffd681';
    for(const dy of [-39,38])ctx.fillRect(180-132*result,cy+dy,264*result,1);
    label(m.result,180,cy+10*(1-result),39,m.lost?'#ffc2ab':'#ffdf94','Georgia');
    ctx.globalAlpha=1;
  }
  ctx.restore();
}

// Original sound effects go directly into the video. No device audio is captured.
function score(audio, dest, moment) {
    const tone = (time, hz, end, length, volume) => {
      const start = audio.currentTime + time, osc = audio.createOscillator(), gain = audio.createGain();
      osc.frequency.setValueAtTime(hz,start);
      osc.frequency.exponentialRampToValueAtTime(end,start+length);
      gain.gain.setValueAtTime(.0001,start);
      gain.gain.exponentialRampToValueAtTime(volume,start+.012);
      gain.gain.exponentialRampToValueAtTime(.0001,start+length);
      osc.connect(gain).connect(dest);
      osc.start(start);
      osc.stop(start+length);
    };
    for (const time of [.1,1.02,1.82,2.49,3.04,3.48]) {
      tone(time,184,72,.21,.44);
      tone(time+.14,156,68,.15,.28);
    }
    tone(revealAt/1000,420,1190,.16,.18);
    const notes = moment.lost ? [392,330,247,196] : [392,494,587,784];
    notes.forEach((hz,i)=>tone(resultAt/1000+i*.135,hz,hz,.85,.22));
}

function soundtrack(stream, moment) {
  if (!window.AudioContext || !store.settings.sound) return;
  const audio = new AudioContext();
  try {
    const dest = audio.createMediaStreamDestination();
    score(audio,dest,moment);
    stream.addTrack(dest.stream.getAudioTracks()[0]);
    return audio;
  } catch { audio.close(); }
}

// WebCodecs lets us set the timestamps ourselves, even when encoding is slow.
async function encode(canvas, moment, button) {
  if (!window.VideoEncoder) return record(canvas,moment,button);
  const { Output, BufferTarget, Mp4OutputFormat, CanvasSource, AudioBufferSource,
    canEncodeVideo, canEncodeAudio } = await import('mediabunny');
  const fps = 24, total = duration * fps / 1000;
  if (!await canEncodeVideo('avc',{width:720,height:1280,bitrate:3000000})) return record(canvas,moment,button);
  const output = new Output({format:new Mp4OutputFormat({fastStart:'in-memory'}),target:new BufferTarget()});
  const video = new CanvasSource(canvas,{codec:'avc',bitrate:3000000});
  output.addVideoTrack(video,{frameRate:fps});
  const sampleRate = 48000;
  let audio;
  if (store.settings.sound && window.OfflineAudioContext && await canEncodeAudio('aac',{numberOfChannels:1,sampleRate,bitrate:96000})) {
    audio = new AudioBufferSource({codec:'aac',bitrate:96000});
    output.addAudioTrack(audio);
  }
  await output.start();
  try {
    if (audio) {
      const mixer = new OfflineAudioContext(1,sampleRate*duration/1000,sampleRate);
      score(mixer,mixer.destination,moment);
      await audio.add(await mixer.startRendering());
      audio.close();
    }
    const ctx = canvas.getContext('2d',{alpha:false});
    for (let i=0;i<total;i++) {
      if (!button.isConnected || button.closest('.hidden')) throw new Error('Replay closed');
      frame(ctx,moment,i*1000/fps);
      await video.add(i/fps,1/fps);
      if (i%12===0) button.textContent = 'Making replay… ' + Math.round(i*100/total) + '%';
    }
    video.close();
    await output.finalize();
    return new Blob([output.target.buffer],{type:'video/mp4'});
  } catch (e) {
    await output.cancel();
    throw e;
  }
}

async function record(canvas, moment, button) {
  const ctx = canvas.getContext('2d');
  const mimeType = ['video/mp4;codecs="avc1.42E01F,mp4a.40.2"','video/mp4;codecs=avc1.42E01F','video/mp4','video/webm;codecs=vp8'].find(t => window.MediaRecorder?.isTypeSupported(t));
  if (!mimeType || !canvas.captureStream) throw new Error('Video unavailable');
  const stream = canvas.captureStream(30);
  let tick, limit, audio;
  try {
    audio = soundtrack(stream,moment);
    const options = {mimeType:audio ? mimeType : mimeType.replace(',mp4a.40.2',''),videoBitsPerSecond:3500000};
    let recorder;
    try { recorder = new MediaRecorder(stream,options); }
    catch {
      for (const track of stream.getAudioTracks()) { stream.removeTrack(track); track.stop(); }
      recorder = new MediaRecorder(stream,options);
    }
    const chunks = [];
    return await new Promise((resolve,reject) => {
      recorder.ondataavailable = e => { if (e.data.size) chunks.push(e.data); };
      recorder.onerror = reject;
      recorder.onstop = () => chunks.length ? resolve(new Blob(chunks,{type:mimeType.split(';')[0]})) : reject(new Error('No video'));
      let start, verdictAt;
      const draw = () => {
        const now = performance.now();
        start ??= now;
        const elapsed = now-start;
        if (!button.isConnected || document.hidden || elapsed > duration+1600) {
          reject(new Error('Interrupted at ' + Math.round(elapsed) + 'ms'));
          recorder.stop();
          return;
        }
        frame(ctx,moment,elapsed);
        if (elapsed >= resultAt) verdictAt ??= now;
        if (elapsed >= duration && now - verdictAt >= 2000) recorder.stop();
        else tick = requestAnimationFrame(draw);
      };
      recorder.start();
      frame(ctx,moment,0);
      tick = requestAnimationFrame(draw);
      limit = setTimeout(() => reject(new Error('Timed out')),12000);
    });
  } finally {
    clearTimeout(limit);
    cancelAnimationFrame(tick);
    stream.getTracks().forEach(track => track.stop());
    audio?.close();
  }
}

// Some devices can advertise MP4 support but return an audio-only file under load.
async function checkVideo(blob) {
  const video = document.createElement('video'), url = URL.createObjectURL(blob);
  video.muted = video.playsInline = true;
  let timeout;
  try {
    await new Promise((resolve,reject) => {
      timeout = setTimeout(reject,6000);
      video.onerror = reject;
      video.onloadeddata = () => {
        if (!video.videoWidth || !video.videoHeight || video.duration < 7.3) reject(new Error('Invalid replay ' + video.videoWidth + 'px ' + video.duration + 's'));
        else resolve();
      };
      video.preload = 'auto';
      video.src = url;
      video.load();
    });
  } finally {
    clearTimeout(timeout);
    URL.revokeObjectURL(url);
  }
}

async function share(file) {
  const native = plugin('ShipNative');
  if (native?.shareReplay && file.type !== 'video/webm') {
    const data = await new Promise((resolve,reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result.split(',')[1]);
      reader.onerror = reject;
      reader.readAsDataURL(file);
    });
    return native.shareReplay({ data });
  }
  if (navigator.canShare?.({files:[file]})) return navigator.share({files:[file]});
  const link = document.createElement('a');
  link.href = URL.createObjectURL(file);
  link.download = file.name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href),30000);
}

export function wireReplay(host, moment) {
  if (!moment) return;
  const box = document.createElement('div');
  box.className = 'clip';
  box.innerHTML = '<button class="btn">Watch &amp; share last card</button><p role="status"></p>';
  host.before(box);
  const button = box.querySelector('button'), status = box.querySelector('p');
  let file;
  button.onclick = async () => {
    if (file) {
      try { await share(file); } catch (e) {
        if (e.name !== 'AbortError') status.textContent = 'Couldn’t share. Try again.';
      }
      return;
    }
    button.disabled = true;
    const canvas = document.createElement('canvas');
    canvas.width = 720;
    canvas.height = 1280;
    canvas.setAttribute('aria-label', 'Final card replay');
    box.prepend(canvas);
    button.textContent = 'Making replay…';
    canvas.scrollIntoView({block:'center'});
    try {
      [moment.deck,moment.felt] = await Promise.all([artwork('deck.webp'),artwork('felt.webp')]);
      const blob = await encode(canvas,moment,button);
      await checkVideo(blob);
      if (!button.isConnected) return;
      const ext = blob.type === 'video/mp4' ? 'mp4' : 'webm';
      file = new File([blob],'Shiphead-last-card.'+ext,{type:blob.type});
      const send = (plugin('ShipNative')?.shareReplay && ext !== 'webm') || navigator.canShare?.({files:[file]});
      button.textContent = (send ? 'Share ' : 'Save ') + 'replay';
      status.textContent = moment.result + ' · 8 seconds' +
        (moment.mode.startsWith('DAILY') ? ' · Daily spoiler' : '');
      if (button.isConnected) {
        const video = document.createElement('video');
        video.controls = video.playsInline = true;
        frame(canvas.getContext('2d'),moment,0);
        video.poster = canvas.toDataURL('image/jpeg',.85);
        video.setAttribute('aria-label','Final card replay. ' + moment.result);
        video.src = URL.createObjectURL(file);
        const cleanup = new MutationObserver(() => {
          if (box.isConnected) return;
          video.pause();
          URL.revokeObjectURL(video.src);
          cleanup.disconnect();
        });
        cleanup.observe(document.querySelector('#modal'),{childList:true,attributes:true});
        canvas.replaceWith(video);
        video.play().catch(() => {});
      }
    } catch (error) {
      console.warn('Replay unavailable',error?.message);
      status.textContent = 'Video unavailable. Try again.';
      canvas.remove();
      button.textContent = 'Try replay again';
    } finally { button.disabled = false; }
  };
}
