import { plugin } from './native.js';
import { store } from './state.js';

import { frame, timeline, WIDTH, HEIGHT } from './replay-frame.js';
import { T } from './reveal.js';

async function artwork(src) {
  const img = new Image();
  img.src = src;
  await img.decode();
  return img;
}

// Mix only the game's own samples. The same PCM feeds the preview and MP4.
async function mixTrack(m) {
  const rate=48000;
  const audio=new OfflineAudioContext(1,rate*m.duration/1000,rate);
  const samples={};
  const result=m.lost?'lose':'win';
  const names=['play',result];
  if(m.blind) names.push('heart','rise');
  if(m.burnedOut || m.moves.some(move=>move.burn)) names.push('burn');
  await Promise.all(names.map(async name=>{
    const response=await fetch('sfx/'+name+'.mp3');
    if(!response.ok)throw Error('Missing sound '+name);
    samples[name]=await audio.decodeAudioData(await response.arrayBuffer());
  }));
  const output=audio.createGain();
  output.gain.value=.8;
  output.connect(audio.destination);
  function play(name,ms) {
    const src=audio.createBufferSource();
    src.buffer=samples[name];
    src.connect(output);
    src.start(ms/1000);
  }
  m.plays.forEach((at,i)=>play(m.moves[i].burn?'burn':'play',at));
  if(m.blind) {
    for(const t of m.beats) play('heart',t);
    play('rise',m.lift);
    [523,659,784].forEach((hz,i)=>{
      const at=(m.lift+T.verdict)/1000+i*.06;
      const osc=audio.createOscillator(),gain=audio.createGain();
      osc.type='triangle';
      osc.frequency.value=hz;
      gain.gain.setValueAtTime(.1,at);
      gain.gain.exponentialRampToValueAtTime(.0001,at+.5);
      osc.connect(gain).connect(output);
      osc.start(at);osc.stop(at+.55);
    });
  }
  play(m.burnedOut?'burn':'play',m.land);
  play(result,m.resultAt);
  return audio.startRendering();
}

function soundtrack(stream,moment) {
  if(!moment.track)return;
  const audio=moment.context || new AudioContext();
  const dest=audio.createMediaStreamDestination();
  const src=audio.createBufferSource();
  src.buffer=moment.track;
  src.connect(dest);
  stream.addTrack(dest.stream.getAudioTracks()[0]);
  return {start:()=>src.start(),close:()=>{src.stop();dest.disconnect();if(!moment.context)audio.close();},resume:()=>audio.resume()};
}
// WebCodecs lets us set the timestamps ourselves, even when encoding is slow.
// Reserve space for AAC, container overhead and base64 on the native share bridge.
const videoRate=ms=>Math.min(3000000,Math.max(300000,Math.floor(80000000000/ms)-96000));
async function encode(canvas, moment, button) {
  if (!window.VideoEncoder) return record(canvas,moment,button);
  const { Output, BufferTarget, Mp4OutputFormat, CanvasSource, AudioBufferSource,
    canEncodeVideo, canEncodeAudio } = await import('mediabunny');
  const fps = 30, total = Math.ceil(moment.duration * fps / 1000);
  if (!await canEncodeVideo('avc',{width:WIDTH,height:HEIGHT,bitrate:videoRate(moment.duration)})) return record(canvas,moment,button);
  const output = new Output({format:new Mp4OutputFormat({fastStart:'in-memory'}),target:new BufferTarget()});
  const video = new CanvasSource(canvas,{codec:'avc',bitrate:videoRate(moment.duration)});
  output.addVideoTrack(video,{frameRate:fps});
  const sampleRate = 48000;
  let audio;
  if (moment.track && !await canEncodeAudio('aac',{numberOfChannels:1,sampleRate,bitrate:96000})) {
    return record(canvas,moment,button);
  }
  if (moment.track) {
    audio = new AudioBufferSource({codec:'aac',bitrate:96000});
    output.addAudioTrack(audio);
  }
  await output.start();
  try {
    if (audio) {
      await audio.add(moment.track);
      audio.close();
    }
    const ctx = canvas.getContext('2d',{alpha:false});
    for (let i=0;i<total;i++) {
      if (!button.isConnected || button.closest('.hidden')) throw new Error('Replay closed');
      frame(ctx,moment,i*1000/fps);
      await video.add(i/fps,1/fps);
      if (i%12===0) {
        button.textContent = 'Preparing '+Math.round(i*100/total)+'%';
        await new Promise(resolve=>setTimeout(resolve,0));
      }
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
  const {duration,resultAt}=moment;
  const ctx = canvas.getContext('2d');
  const mimeType = ['video/mp4;codecs="avc1.42E028,mp4a.40.2"','video/mp4;codecs=avc1.42E028','video/mp4','video/webm;codecs=vp8'].find(t => window.MediaRecorder?.isTypeSupported(t));
  if (!mimeType || !canvas.captureStream) throw new Error('Video unavailable');
  const stream = canvas.captureStream(30);
  let tick, limit, audio;
  try {
    audio = soundtrack(stream,moment);
    await audio?.resume();
    const options = {mimeType:audio ? mimeType : mimeType.replace(',mp4a.40.2',''),videoBitsPerSecond:videoRate(duration)};
    const recorder = new MediaRecorder(stream,options);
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
      audio?.start();
      frame(ctx,moment,0);
      tick = requestAnimationFrame(draw);
      limit = setTimeout(() => reject(new Error('Timed out')),duration+4000);
    });
  } finally {
    clearTimeout(limit);
    cancelAnimationFrame(tick);
    stream.getTracks().forEach(track => track.stop());
    audio?.close();
  }
}

// Some devices can advertise MP4 support but return an audio-only file under load.
async function checkVideo(blob,duration) {
  const video = document.createElement('video'), url = URL.createObjectURL(blob);
  video.muted = video.playsInline = true;
  let timeout;
  try {
    await new Promise((resolve,reject) => {
      timeout = setTimeout(reject,6000);
      video.onerror = reject;
      video.onloadeddata = () => {
        if (video.videoWidth !== WIDTH || video.videoHeight !== HEIGHT || video.duration < duration/1000-.5) reject(new Error('Invalid replay ' + video.videoWidth + 'px ' + video.duration + 's'));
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
  const box=document.createElement('div');
  box.className='clip';
  box.innerHTML='<button class="btn">Watch &amp; share replay</button>';
  const highlight = moment.blind ? 'Blind finish' : moment.burnedOut ? 'Burn to finish' :
    moment.moves?.length >= 3 ? 'Winning run' : moment.played?.length > 1 ? 'Multi-card finish' : '';
  if (highlight) {
    const tag=document.createElement('strong');
    tag.textContent=highlight;
    box.prepend(tag);
  }
  host.before(box);
  const button=box.querySelector('button');
  let cached;
  button.onclick=()=>{
    if (document.querySelector('.replayPlayer')) return;
    // A top-layer dialog fills the WKWebView without requesting video fullscreen
    // (which would replace our share controls and needs another user gesture).
    const dialog=document.createElement('dialog');
    dialog.className='replayPlayer';
    dialog.setAttribute('aria-label','Winning sequence replay');
    dialog.innerHTML='<canvas aria-label="Final card replay"></canvas>'+
      '<button class="replayClose" aria-label="Close replay">×</button>'+
      '<div class="replayActions"><p class="replayNotice">Replay includes player names</p><p role="status">Loading replay…</p>'+
      '<button class="btn again" hidden>Watch again</button>'+
      '<button class="btn primary send" disabled>Preparing…</button></div>';
    document.body.append(dialog);
    dialog.showModal();
    const canvas=dialog.querySelector('canvas'), status=dialog.querySelector('[role=status]');
    const send=dialog.querySelector('.send'), again=dialog.querySelector('.again');
    canvas.width=WIDTH;
    canvas.height=HEIGHT;
    const m={...moment,...timeline(moment)};
    const sound=store.settings.sound;
    let audio,tick,source,started,pausedAt=0,closed=false,file;
    if(sound && window.AudioContext) {
      try { audio=new AudioContext(); audio.resume().catch(()=>{}); } catch {}
    }
    m.context=audio;
    function stop() {
      cancelAnimationFrame(tick);
      source?.stop();
      source=null;
    }
    function close() {
      if(closed)return;
      closed=true;
      stop();
      audio?.close().catch(()=>{});
      cleanup.disconnect();
      document.removeEventListener('visibilitychange',visibility);
      dialog.close();
      dialog.remove();
      if(button.isConnected)button.focus({preventScroll:true});
    }
    const cleanup=new MutationObserver(()=>{
      if (!box.isConnected || box.closest('.hidden')) close();
    });
    cleanup.observe(document.querySelector('#modal'),{childList:true,attributes:true});
    dialog.querySelector('.replayClose').onclick=close;
    dialog.oncancel=e=>{ e.preventDefault(); close(); };
    const ctx=canvas.getContext('2d',{alpha:false});
    function draw(now) {
      const elapsed=Math.max(0,now-started);
      frame(ctx,m,elapsed);
      if(elapsed<m.duration) tick=requestAnimationFrame(draw);
      else {
        tick=null;
        pausedAt=0;
        again.hidden=false;
        again.textContent='Watch again';
        dialog.classList.remove('playing');
        if(file)status.textContent=m.daily?'Daily spoiler':'';
      }
    }
    function play() {
      stop();
      again.hidden=true;
      dialog.classList.add('playing');
      if(audio && m.track) {
        audio.resume().catch(()=>{});
        source=audio.createBufferSource();
        source.buffer=m.track;
        source.connect(audio.destination);
        source.start(0,pausedAt/1000);
      }
      started=performance.now()-pausedAt;
      draw(performance.now());
    }
    function pause() {
      if(!tick)return;
      pausedAt=Math.min(m.duration-1,performance.now()-started);
      stop();
      tick=null;
      dialog.classList.remove('playing');
      again.hidden=false;
      again.textContent='Resume';
    }
    function visibility() { if(document.hidden)pause(); }
    document.addEventListener('visibilitychange',visibility);
    canvas.onclick=()=>{ if(tick)pause(); else if(m.deck)play(); };
    again.onclick=play;
    send.onclick=async()=>{
      if(!file)return;
      pause();
      send.disabled=true;
      try { await share(file); } catch(e) {
        if(e.name!=='AbortError')status.textContent='Couldn’t share. Try again.';
      } finally {send.disabled=false;}
    };
    function ready(blob) {
      if (closed)return;
      cached={blob,sound};
      const ext=blob.type==='video/mp4'?'mp4':'webm';
      file=new File([blob],'Shiphead-last-card.'+ext,{type:blob.type});
      const canShare=(plugin('ShipNative')?.shareReplay && ext==='mp4') || navigator.canShare?.({files:[file]});
      send.textContent=canShare?'Share replay':'Save replay';
      send.disabled=false;
      status.textContent=m.daily?'Daily spoiler':'';
    }
    async function prepare() {
      [m.deck,m.felt,m.header,m.track]=await Promise.all([
        artwork('deck.webp'),artwork('felt.webp'),artwork('replay-header.webp'),
        sound ? mixTrack(m) : null
      ]);
      if(closed)return;
      status.textContent='';
      play();
      if(cached?.sound===sound)return ready(cached.blob);
      const output=document.createElement('canvas');
      output.width=WIDTH;
      output.height=HEIGHT;
      const blob=await encode(output,m,send);
      if(closed)return;
      await checkVideo(blob,m.duration);
      ready(blob);
    }
    prepare().catch(error=>{
      if(closed)return;
      console.warn('Replay unavailable',error?.message);
      status.textContent='Couldn’t prepare the video.';
      send.textContent='Try again';
      send.disabled=false;
      send.onclick=()=>{close();button.click();};
    });
  };
}
