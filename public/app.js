'use strict';

// ── Constants ────────────────────────────────────────────────────
const NOTE_NAMES = ['C4','D4','E4','F4','G4','A4','B4','C5','D5','E5','F5','G5','A5','B5','C6','—'];
const NOTE_FREQS = [261.63,293.66,329.63,349.23,392.00,440.00,493.88,523.25,
                    587.33,659.25,698.46,783.99,880.00,987.77,1046.50,0];
const SOLFEGE  = ['Do','Re','Mi','Fa','Sol','La','Si','Do·','Re·','Mi·','Fa·','Sol·','La·','Si·','Do··','—'];
const PARITY_IDX = [0,1,3];

// ── State ─────────────────────────────────────────────────────────
const state = { melody:[0,0,4,4,5,5,4,3], errorRate:0.15, result:null };

// ── Color helpers (adapted for white bg) ─────────────────────────
const noteHue   = i => i===15 ? 220 : i*17;
const noteBg    = i => `hsl(${noteHue(i)},65%,91%)`;
const noteBdr   = i => `hsl(${noteHue(i)},55%,68%)`;
const noteTxt   = i => `hsl(${noteHue(i)},60%,28%)`;
const intTo4    = n => [(n>>3)&1,(n>>2)&1,(n>>1)&1,n&1];
const bitsToInt = b => b[0]*8+b[1]*4+b[2]*2+b[3];

// ── Background (subtle light particles) ──────────────────────────
(function initBg(){
  const cv=document.getElementById('bg-canvas'), ctx=cv.getContext('2d');
  const resize=()=>{ cv.width=innerWidth; cv.height=innerHeight; };
  resize(); addEventListener('resize',resize);
  const pts=Array.from({length:60},()=>({
    x:Math.random()*innerWidth, y:Math.random()*innerHeight,
    vx:(Math.random()-.5)*.18,  vy:(Math.random()-.5)*.18,
    r:Math.random()*1.2+.3, op:Math.random()*.25+.05, h:Math.random()*40+220,
  }));
  let frame=0, lines=[];
  const buildLines=()=>{
    lines=[];
    for(let i=0;i<pts.length;i++)
      for(let j=i+1;j<pts.length;j++){
        const d=Math.hypot(pts[i].x-pts[j].x, pts[i].y-pts[j].y);
        if(d<90) lines.push([i,j,d]);
      }
  };
  const draw=()=>{
    requestAnimationFrame(draw);
    ctx.clearRect(0,0,cv.width,cv.height);
    pts.forEach(p=>{ p.x=(p.x+p.vx+cv.width)%cv.width; p.y=(p.y+p.vy+cv.height)%cv.height; });
    if(++frame%4===0) buildLines();
    lines.forEach(([i,j,d])=>{
      ctx.strokeStyle=`hsla(240,70%,60%,${(1-d/90)*.08})`; ctx.lineWidth=.6;
      ctx.beginPath(); ctx.moveTo(pts[i].x,pts[i].y); ctx.lineTo(pts[j].x,pts[j].y); ctx.stroke();
    });
    pts.forEach(p=>{
      ctx.beginPath(); ctx.arc(p.x,p.y,p.r,0,Math.PI*2);
      ctx.fillStyle=`hsla(${p.h},65%,50%,${p.op})`; ctx.fill();
    });
  };
  draw();
})();

// ── Scroll reveal ─────────────────────────────────────────────────
const io=new IntersectionObserver(es=>es.forEach(e=>{ if(e.isIntersecting) e.target.classList.add('visible'); }),{threshold:.08});
document.querySelectorAll('.card.reveal').forEach(c=>io.observe(c));

// ── API ───────────────────────────────────────────────────────────
async function api(method,path,body){
  const r=await fetch(path,{method,headers:body?{'Content-Type':'application/json'}:{},body:body?JSON.stringify(body):undefined});
  if(!r.ok){ const e=await r.json().catch(()=>({error:r.statusText})); throw new Error(e.error||r.statusText); }
  return r.json();
}

// ── Audio ─────────────────────────────────────────────────────────
let actx=null;
function getCtx(){ if(!actx) actx=new(window.AudioContext||window.webkitAudioContext)(); if(actx.state==='suspended') actx.resume(); return actx; }

function previewNote(noteIdx){
  const freq=NOTE_FREQS[noteIdx]; if(!freq) return;
  const ctx=getCtx(), osc=ctx.createOscillator(), env=ctx.createGain();
  osc.type='triangle'; osc.frequency.value=freq;
  osc.connect(env); env.connect(ctx.destination);
  const t=ctx.currentTime;
  env.gain.setValueAtTime(0,t); env.gain.linearRampToValueAtTime(.35,t+.01); env.gain.exponentialRampToValueAtTime(.001,t+.3);
  osc.start(t); osc.stop(t+.32);
}

let waveRAF=null;
function playMelody(indices,wave='triangle',bpm=420,label=''){
  const ctx=getCtx(), master=ctx.createGain(), analyser=ctx.createAnalyser();
  analyser.fftSize=256; master.gain.value=.35;
  master.connect(analyser); analyser.connect(ctx.destination);
  const step=60/bpm, now=ctx.currentTime+.06;
  indices.forEach((ni,i)=>{
    const freq=NOTE_FREQS[ni]; if(!freq) return;
    const osc=ctx.createOscillator(), env=ctx.createGain();
    osc.type=wave; osc.frequency.value=freq; osc.connect(env); env.connect(master);
    const t=now+i*step;
    env.gain.setValueAtTime(0,t); env.gain.linearRampToValueAtTime(.9,t+.016);
    env.gain.setValueAtTime(.9,t+step*.55); env.gain.exponentialRampToValueAtTime(.001,t+step*.93);
    osc.start(t); osc.stop(t+step+.02);
  });
  document.querySelectorAll('.btn-play').forEach(b=>b.classList.remove('playing'));
  const btnId=label==='Original'?'btn-orig':label==='Corrompida'?'btn-crpt':'btn-crtd';
  document.getElementById(btnId)?.classList.add('playing');
  const ms=(indices.length*step+.3)*1000;
  setTimeout(()=>document.getElementById(btnId)?.classList.remove('playing'),ms);
  document.getElementById('waveform-label').textContent=label;
  startWaveform(analyser); setTimeout(stopWaveform,ms);
}

function startWaveform(analyser){
  const cv=document.getElementById('waveform'), ctx=cv.getContext('2d');
  cv.width=cv.offsetWidth;
  const buf=new Uint8Array(analyser.frequencyBinCount);
  const draw=()=>{
    waveRAF=requestAnimationFrame(draw);
    analyser.getByteTimeDomainData(buf);
    ctx.clearRect(0,0,cv.width,cv.height);
    const grad=ctx.createLinearGradient(0,0,cv.width,0);
    grad.addColorStop(0,'rgba(79,70,229,.15)'); grad.addColorStop(.5,'rgba(79,70,229,.8)'); grad.addColorStop(1,'rgba(37,99,235,.3)');
    ctx.strokeStyle=grad; ctx.lineWidth=2;
    ctx.fillStyle='rgba(79,70,229,.04)';
    ctx.beginPath(); ctx.moveTo(0,cv.height/2);
    buf.forEach((v,i)=>{ const x=(i/buf.length)*cv.width, y=((v/128)-1)*(cv.height/2)+cv.height/2; ctx.lineTo(x,y); });
    ctx.lineTo(cv.width,cv.height/2); ctx.closePath(); ctx.fill();
    ctx.beginPath();
    buf.forEach((v,i)=>{ const x=(i/buf.length)*cv.width, y=((v/128)-1)*(cv.height/2)+cv.height/2; i===0?ctx.moveTo(x,y):ctx.lineTo(x,y); });
    ctx.stroke();
  };
  if(waveRAF) cancelAnimationFrame(waveRAF); draw();
}
function stopWaveform(){
  if(waveRAF){ cancelAnimationFrame(waveRAF); waveRAF=null; }
  document.getElementById('waveform').getContext('2d').clearRect(0,0,800,56);
  document.getElementById('waveform-label').textContent='';
}

// ── Note grid ─────────────────────────────────────────────────────
function renderGrid(){
  const grid=document.getElementById('note-grid');
  grid.innerHTML=state.melody.map((ni,i)=>`
    <div class="note-slot">
      <div class="note-key-wrap">
        <button class="nc-arrow up" data-i="${i}" title="Subir">▲</button>
        <div class="note-card" data-i="${i}"
             style="background:${noteBg(ni)};border-color:${noteBdr(ni)};color:${noteTxt(ni)};">
          <div class="note-pitch-bar" style="background:${noteBdr(ni)};"></div>
          <span class="nname">${SOLFEGE[ni]}</span>
          <span class="noctave">${NOTE_NAMES[ni]}</span>
        </div>
        <button class="nc-arrow dn" data-i="${i}" title="Bajar">▼</button>
      </div>
      <span class="note-slot-label">♩${i+1}</span>
    </div>`).join('');

  grid.querySelectorAll('.nc-arrow.up').forEach(btn=>btn.addEventListener('click',e=>{
    e.stopPropagation(); const i=+btn.dataset.i;
    state.melody[i]=(state.melody[i]+1+16)%16; previewNote(state.melody[i]); refreshGrid(); clearPresets();
  }));
  grid.querySelectorAll('.nc-arrow.dn').forEach(btn=>btn.addEventListener('click',e=>{
    e.stopPropagation(); const i=+btn.dataset.i;
    state.melody[i]=(state.melody[i]-1+16)%16; previewNote(state.melody[i]); refreshGrid(); clearPresets();
  }));
  grid.querySelectorAll('.note-card').forEach(card=>{
    card.addEventListener('click',()=>previewNote(state.melody[+card.dataset.i]));
    card.addEventListener('wheel',e=>{
      e.preventDefault(); const i=+card.dataset.i;
      state.melody[i]=(state.melody[i]+(e.deltaY<0?1:-1)+16)%16; previewNote(state.melody[i]); refreshGrid(); clearPresets();
    },{passive:false});
  });
  renderPianoRoll();
}

function refreshGrid(){
  document.getElementById('note-grid').querySelectorAll('.note-slot').forEach((slot,i)=>{
    const ni=state.melody[i], card=slot.querySelector('.note-card'); if(!card) return;
    card.style.background=noteBg(ni); card.style.borderColor=noteBdr(ni); card.style.color=noteTxt(ni);
    card.querySelector('.nname').textContent=SOLFEGE[ni];
    card.querySelector('.noctave').textContent=NOTE_NAMES[ni];
    card.querySelector('.note-pitch-bar').style.background=noteBdr(ni);
  });
  renderPianoRoll();
}

function clearPresets(){ document.querySelectorAll('.preset-btn').forEach(b=>b.classList.remove('active')); }

// ── Piano roll ─────────────────────────────────────────────────────
function renderPianoRoll(){
  const cv=document.getElementById('piano-roll'); if(!cv) return;
  cv.width=cv.offsetWidth||800;
  const ctx=cv.getContext('2d'), W=cv.width, H=cv.height, slotW=W/8, barH=13, PAD=5;
  ctx.clearRect(0,0,W,H);

  // Vertical slot separators
  for(let i=1;i<8;i++){
    ctx.strokeStyle='rgba(79,70,229,.07)'; ctx.lineWidth=1;
    ctx.beginPath(); ctx.moveTo(i*slotW,0); ctx.lineTo(i*slotW,H); ctx.stroke();
  }
  // Octave guide lines
  [{ni:0,lbl:'C4'},{ni:7,lbl:'C5'},{ni:14,lbl:'C6'}].forEach(({ni,lbl})=>{
    const y=noteY(ni,H,barH,PAD)+barH/2;
    ctx.strokeStyle='rgba(79,70,229,.1)'; ctx.lineWidth=1; ctx.setLineDash([3,4]);
    ctx.beginPath(); ctx.moveTo(0,y); ctx.lineTo(W,y); ctx.stroke(); ctx.setLineDash([]);
    ctx.fillStyle='rgba(79,70,229,.35)'; ctx.font=`bold 8px 'JetBrains Mono',monospace`;
    ctx.textBaseline='middle'; ctx.textAlign='left'; ctx.fillText(lbl,3,y);
  });
  // Connector line
  const pts=state.melody.map((ni,i)=>ni===15?null:{x:i*slotW+slotW/2,y:noteY(ni,H,barH,PAD)+barH/2}).filter(Boolean);
  if(pts.length>1){
    ctx.strokeStyle='rgba(79,70,229,.18)'; ctx.lineWidth=1.5; ctx.setLineDash([4,4]);
    ctx.beginPath(); pts.forEach((p,i)=>i===0?ctx.moveTo(p.x,p.y):ctx.lineTo(p.x,p.y)); ctx.stroke(); ctx.setLineDash([]);
  }
  // Bars
  state.melody.forEach((ni,i)=>{
    if(ni===15){
      ctx.strokeStyle='rgba(100,116,139,.2)'; ctx.lineWidth=1.5; ctx.setLineDash([3,3]);
      const y=noteY(7,H,barH,PAD)+barH/2;
      ctx.beginPath(); ctx.moveTo(i*slotW+4,y); ctx.lineTo((i+1)*slotW-4,y); ctx.stroke(); ctx.setLineDash([]);
      return;
    }
    const h=noteHue(ni), x=i*slotW+4, w=slotW-8, y=noteY(ni,H,barH,PAD);
    ctx.save();
    ctx.shadowColor=`hsl(${h},60%,55%)`; ctx.shadowBlur=6;
    ctx.fillStyle=`hsl(${h},60%,62%)`;
    roundRect(ctx,x,y,w,barH,3); ctx.fill();
    ctx.restore();
    ctx.fillStyle='rgba(255,255,255,.85)'; ctx.font=`bold 9px 'JetBrains Mono',monospace`;
    ctx.textAlign='center'; ctx.textBaseline='middle'; ctx.fillText(NOTE_NAMES[ni],x+w/2,y+barH/2);
  });
}
function noteY(ni,H,barH,PAD){ return PAD+(1-ni/14)*(H-barH-PAD*2); }
function roundRect(ctx,x,y,w,h,r){
  ctx.beginPath(); ctx.moveTo(x+r,y);
  ctx.lineTo(x+w-r,y); ctx.arcTo(x+w,y,x+w,y+r,r); ctx.lineTo(x+w,y+h-r); ctx.arcTo(x+w,y+h,x+w-r,y+h,r);
  ctx.lineTo(x+r,y+h); ctx.arcTo(x,y+h,x,y+h-r,r); ctx.lineTo(x,y+r); ctx.arcTo(x,y,x+r,y,r); ctx.closePath();
}

// ── Preview melody button ─────────────────────────────────────────
document.getElementById('btn-preview-melody').addEventListener('click',()=>
  playMelody(state.melody,'triangle',420,'Original'));

// ── Presets ───────────────────────────────────────────────────────
async function loadPresets(){
  try{
    const {presets}=await api('GET','/api/presets');
    const row=document.getElementById('preset-row');
    row.innerHTML=[
      ...presets.map(p=>`<button class="preset-btn${state.melody.join()===p.melody.join()?' active':''}" data-melody='${JSON.stringify(p.melody)}'>${p.name}</button>`),
      `<button class="preset-btn" data-random>🎲 Aleatoria</button>`,
    ].join('');
    row.querySelectorAll('.preset-btn').forEach(btn=>btn.addEventListener('click',()=>{
      state.melody=btn.hasAttribute('data-random')?Array.from({length:8},()=>Math.floor(Math.random()*15)):JSON.parse(btn.dataset.melody);
      clearPresets(); btn.classList.add('active'); renderGrid();
    }));
  }catch(e){ console.error(e); }
}

// ── Channel canvas ────────────────────────────────────────────────
let chAnim=null;
function animateChannel(errorRate){
  const cv=document.getElementById('ch-canvas'); cv.width=cv.offsetWidth; cv.height=68;
  const ctx=cv.getContext('2d'), W=cv.width, H=cv.height, MID=H/2;
  if(chAnim) cancelAnimationFrame(chAnim);
  const DURATION=1100, COUNT=30;
  const bits=Array.from({length:COUNT},(_,k)=>({
    x:-14-k*(W/(COUNT*.72)), y:MID+(Math.random()-.5)*20,
    speed:(W+30)/(DURATION*.001*60),
    isErr:Math.random()<errorRate, errAt:.35+Math.random()*.3,
    color:'#4f46e5', corrupted:false, flashed:false,
  }));
  const t0=performance.now();
  function draw(now){
    const elapsed=now-t0;
    ctx.clearRect(0,0,W,H);
    // Wire
    ctx.save(); ctx.strokeStyle='rgba(79,70,229,.2)'; ctx.lineWidth=2; ctx.setLineDash([5,5]);
    ctx.shadowColor='rgba(79,70,229,.1)'; ctx.shadowBlur=4;
    ctx.beginPath(); ctx.moveTo(0,MID); ctx.lineTo(W,MID); ctx.stroke(); ctx.restore();
    // Noise zone
    const nAmt=Math.sin(elapsed/DURATION*Math.PI)*errorRate;
    if(nAmt>.01){
      ctx.save(); ctx.strokeStyle=`rgba(220,38,38,${nAmt*.5})`; ctx.lineWidth=1;
      ctx.beginPath(); const ns=W*.38, ne=W*.62; ctx.moveTo(ns,MID);
      for(let x=ns;x<=ne;x+=2) ctx.lineTo(x,MID+Math.sin(x*.35+now*.012)*9*nAmt*3);
      ctx.stroke(); ctx.restore();
    }
    // Bits
    bits.forEach(b=>{
      b.x+=b.speed;
      if(b.isErr&&!b.corrupted&&b.x/W>b.errAt){ b.corrupted=true; b.color='#dc2626'; b.flashed=true; }
      if(b.flashed){
        const prog=b.x/W;
        ctx.save(); ctx.fillStyle=`rgba(220,38,38,${.15*Math.max(0,1-(prog-b.errAt)*10)})`;
        ctx.fillRect(b.x-16,0,32,H); ctx.restore(); if((prog-b.errAt)>.08) b.flashed=false;
      }
      if(b.x<0||b.x>W+14) return;
      ctx.save(); ctx.fillStyle=b.color; ctx.shadowColor=b.color; ctx.shadowBlur=8;
      ctx.globalAlpha=.85; ctx.fillRect(b.x-5,b.y-5,10,10); ctx.restore();
    });
    if(elapsed<DURATION+200) chAnim=requestAnimationFrame(draw);
    else{ ctx.clearRect(0,0,W,H); drawIdleWire(); }
  }
  chAnim=requestAnimationFrame(draw);
  document.getElementById('ch-tx').classList.add('active');
  document.getElementById('ch-rx').classList.remove('active');
  setTimeout(()=>document.getElementById('ch-rx').classList.add('active'),DURATION*.85);
  setTimeout(()=>{ document.getElementById('ch-tx').classList.remove('active'); document.getElementById('ch-rx').classList.remove('active'); },DURATION+300);
}
function drawIdleWire(){
  const cv=document.getElementById('ch-canvas'); if(!cv.width) return;
  const ctx=cv.getContext('2d');
  ctx.strokeStyle='rgba(79,70,229,.18)'; ctx.lineWidth=2; ctx.setLineDash([5,5]);
  ctx.beginPath(); ctx.moveTo(0,34); ctx.lineTo(cv.width,34); ctx.stroke();
}
requestAnimationFrame(()=>{ const cv=document.getElementById('ch-canvas'); cv.width=cv.offsetWidth||400; cv.height=68; drawIdleWire(); });

// ── Transmit ──────────────────────────────────────────────────────
document.getElementById('btn-transmit').addEventListener('click',async()=>{
  const btn=document.getElementById('btn-transmit');
  btn.classList.add('loading');
  btn.querySelector('.btn-tx-inner').innerHTML=`<span class="spinner">↻</span><span>Transmitiendo...</span>`;
  animateChannel(state.errorRate);
  try{
    const [{notes,stats}]=await Promise.all([
      api('POST','/api/transmit',{melody:state.melody,errorRate:state.errorRate}),
      new Promise(r=>setTimeout(r,700)),
    ]);
    state.result={notes,stats};
    renderStats(stats); renderTable(notes);
    // Show analysis + playback sections
    ['sec-analysis','sec-playback'].forEach(id=>{
      const el=document.getElementById(id);
      el.classList.remove('hidden');
      requestAnimationFrame(()=>el.classList.add('visible'));
    });
    // Show inline plays in channel section
    document.getElementById('inline-plays').classList.remove('hidden');
    document.getElementById('sec-analysis').scrollIntoView({behavior:'smooth',block:'nearest'});
  }catch(err){ alert('Error: '+err.message); }
  finally{
    btn.classList.remove('loading');
    btn.querySelector('.btn-tx-inner').innerHTML=`<span>Re-transmitir</span><span class="tx-arrow">⟶</span>`;
  }
});

// ── Inline play buttons (channel section) ─────────────────────────
document.getElementById('btn-crpt-inline').addEventListener('click',()=>{
  if(!state.result) return;
  const crpt=state.result.notes.map(n=>bitsToInt([n.received[2],n.received[4],n.received[5],n.received[6]]));
  playMelody(crpt,'sawtooth',420,'Corrompida');
  document.getElementById('sec-playback').scrollIntoView({behavior:'smooth',block:'nearest'});
});
document.getElementById('btn-crtd-inline').addEventListener('click',()=>{
  if(!state.result) return;
  playMelody(state.result.notes.map(n=>n.decodedIdx),'triangle',420,'Corregida');
  document.getElementById('sec-playback').scrollIntoView({behavior:'smooth',block:'nearest'});
});

// ── Stats ─────────────────────────────────────────────────────────
function animateNum(el,target,ms=550){
  const t0=performance.now();
  const tick=now=>{ const p=Math.min((now-t0)/ms,1), e=1-Math.pow(1-p,3);
    el.textContent=Math.round(target*e); if(p<1) requestAnimationFrame(tick); };
  requestAnimationFrame(tick);
}
function renderStats({total,clean,corrected,failed}){
  const affected=total-clean;
  document.getElementById('stats-row').innerHTML=`
    <div class="stat clean"><span class="stat-icon">✅</span>
      <div><div class="stat-num" data-val="${clean}">0</div><div class="stat-label">notas sin error</div></div></div>
    ${corrected?`<div class="stat fixed"><span class="stat-icon">🔧</span>
      <div><div class="stat-num" data-val="${corrected}">0</div><div class="stat-label">error${corrected!==1?'es':''} corregido${corrected!==1?'s':''}</div></div></div>`:''}
    ${failed?`<div class="stat failed"><span class="stat-icon">❌</span>
      <div><div class="stat-num" data-val="${failed}">0</div><div class="stat-label">fallo${failed!==1?'s':''} de corrección</div></div></div>`:''}
    <div class="stat pct"><span class="stat-icon">📊</span>
      <div><div class="stat-num" data-val="${affected}">0</div><div class="stat-label">de ${total} notas afectadas</div></div></div>`;
  document.getElementById('stats-row').querySelectorAll('[data-val]').forEach(el=>animateNum(el,+el.dataset.val));
}

// ── Bit rendering ─────────────────────────────────────────────────
function renderBits(bits,{parity=[],errors=[],corrected=[],isSyn=false}={}){
  return `<div class="bits">${bits.map((b,i)=>{
    let c='bit';
    if(b===1&&!isSyn) c+=' b1';
    if(parity.includes(i)) c+=' par';
    if(errors.includes(i)) c+=' err';
    else if(corrected.includes(i)) c+=' corr';
    if(isSyn&&b===1) c+=' syn1';
    return `<span class="${c}">${b}</span>`;
  }).join('')}</div>`;
}
function noteBadge(i,gone=false){
  return `<span class="nb${gone?' gone':''}" style="color:${noteTxt(i)};background:${noteBg(i)};border:1px solid ${noteBdr(i)};">${NOTE_NAMES[i]}</span>`;
}

// ── Decode table ──────────────────────────────────────────────────
function renderTable(notes){
  document.getElementById('dt-body').innerHTML=notes.map((n,i)=>{
    const rowCls=n.errBits?.length===0?'row-clean':n.isOk?'row-fixed':'row-fail';
    const corrPos=(n.pos>0&&n.pos<=7)?[n.pos-1]:[];
    const ep=n.pos===0?`<span class="epos none">−</span>`:`<span class="epos has">${n.pos}</span>`;
    const syn=renderBits(n.syn,{isSyn:true})+`<button class="syn-btn" data-row="${i}">?</button>`;
    const status=n.errBits?.length===0?`<span class="status-ok">✓ limpia</span>`
                 :n.isOk?`<span class="status-fix">⟳ corregida</span>`:`<span class="status-fail">✗ fallo</span>`;
    return `<tr class="${rowCls}" style="animation-delay:${i*40}ms">
      <td style="color:var(--muted);font-size:.7rem;">${i+1}</td>
      <td>${noteBadge(n.noteIdx)}</td>
      <td>${renderBits(n.orig4)}</td>
      <td>${renderBits(n.encoded,{parity:PARITY_IDX})}</td>
      <td>${renderBits(n.received,{parity:PARITY_IDX,errors:n.errBits})}</td>
      <td style="display:flex;align-items:center;">${syn}</td>
      <td>${ep}</td>
      <td>${renderBits(n.corrected,{parity:PARITY_IDX,corrected:corrPos})}</td>
      <td>${noteBadge(n.decodedIdx,n.decodedIdx!==n.noteIdx)}</td>
      <td>${status}</td>
    </tr>`;
  }).join('');
  document.getElementById('dt-body').querySelectorAll('.syn-btn')
    .forEach(b=>b.addEventListener('click',()=>showSyndrome(+b.dataset.row)));
}

// ── Column help content ───────────────────────────────────────────
const COL_HELP = {
  bits4: {
    title: '¿Qué son los Bits (4)?',
    html: `
      <p class="ch-intro">
        Cada nota musical tiene un <strong>índice numérico</strong> (Do=0, Re=1, Mi=2…).
        Ese número se convierte a <strong>binario de 4 dígitos</strong> — los datos que Hamming va a proteger.
      </p>
      <div class="ch-formula">
        <div class="f-line"><span class="f-lhs">índice</span><span class="f-rhs">= D1·8 + D2·4 + D3·2 + D4</span></div>
        <div class="f-line"><span class="f-lhs">D1</span><span class="f-rhs">= bit más significativo (vale 8)</span></div>
        <div class="f-line"><span class="f-lhs">D4</span><span class="f-rhs">= bit menos significativo (vale 1)</span></div>
      </div>
      <div class="ch-example">
        <div class="ch-ex-title">Ejemplo: Sol (G4) = índice 4</div>
        <div class="ch-ex-row">
          4 <span class="ch-eq">=</span>
          <span class="mini-bit d">0</span><span class="mini-bit d">1</span><span class="mini-bit d">0</span><span class="mini-bit d">0</span>
          <span class="ch-eq">→</span> 0·8 + 1·4 + 0·2 + 0·1 = <strong>4</strong> ✓
        </div>
        <div class="ch-ex-row" style="margin-top:.3rem;font-size:.75rem;color:#6b7280;font-family:var(--font)">
          Estos 4 bits son los datos reales; los 3 bits de paridad se añaden en el siguiente paso.
        </div>
      </div>`
  },

  encoded: {
    title: '¿Cómo se codifica en 7 bits?',
    html: `
      <p class="ch-intro">
        Hamming(7,4) añade <strong>3 bits de paridad</strong> (P1, P2, P4) a los 4 datos
        para formar un codeword de <strong>7 bits</strong>.
        Los bits de paridad se colocan en las posiciones que son potencias de 2.
      </p>
      <div class="ch-formula">
        <div class="f-line">
          <span class="f-lhs">Layout</span>
          <span class="f-rhs">
            <span class="mini-bit p">P1</span>&thinsp;<span class="mini-bit p">P2</span>&thinsp;<span class="mini-bit d">D1</span>&thinsp;<span class="mini-bit p">P4</span>&thinsp;<span class="mini-bit d">D2</span>&thinsp;<span class="mini-bit d">D3</span>&thinsp;<span class="mini-bit d">D4</span>
            &ensp;<span class="f-note">pos: 1 · 2 · 3 · 4 · 5 · 6 · 7</span>
          </span>
        </div>
        <div class="f-line"><span class="f-lhs">P1</span><span class="f-rhs">= D1 <span class="f-xor">⊕</span> D2 <span class="f-xor">⊕</span> D4 <span class="f-note">(cubre pos. 1,3,5,7)</span></span></div>
        <div class="f-line"><span class="f-lhs">P2</span><span class="f-rhs">= D1 <span class="f-xor">⊕</span> D3 <span class="f-xor">⊕</span> D4 <span class="f-note">(cubre pos. 2,3,6,7)</span></span></div>
        <div class="f-line"><span class="f-lhs">P4</span><span class="f-rhs">= D2 <span class="f-xor">⊕</span> D3 <span class="f-xor">⊕</span> D4 <span class="f-note">(cubre pos. 4,5,6,7)</span></span></div>
      </div>
      <div class="ch-example">
        <div class="ch-ex-title">Ejemplo: Sol = 0100 → D1=0, D2=1, D3=0, D4=0</div>
        <div class="ch-ex-row">P1 = 0⊕1⊕0 = <strong>1</strong> &ensp; P2 = 0⊕0⊕0 = <strong>0</strong> &ensp; P4 = 1⊕0⊕0 = <strong>1</strong></div>
        <div class="ch-ex-row" style="margin-top:.3rem">
          Codeword:&nbsp;
          <span class="mini-bit p">1</span><span class="mini-bit p">0</span><span class="mini-bit d">0</span><span class="mini-bit p">1</span><span class="mini-bit d">1</span><span class="mini-bit d">0</span><span class="mini-bit d">0</span>
        </div>
      </div>`
  },

  received: {
    title: '¿Qué es la palabra recibida?',
    html: `
      <p class="ch-intro">
        El codeword viaja por el canal y puede llegar con <strong>bits invertidos</strong>
        (0→1 ó 1→0) por interferencias. El receptor ve estos bits
        pero <strong>no sabe cuáles son los correctos</strong> — solo puede usar el síndrome para detectarlos.
      </p>
      <div class="ch-steps">
        <div class="ch-step">
          <span class="ch-step-num">1</span>
          <span>El emisor envía el codeword de 7 bits por el canal.</span>
        </div>
        <div class="ch-step">
          <span class="ch-step-num">2</span>
          <span>Cada bit tiene una <strong>probabilidad de error</strong> igual a la tasa configurada (ej. 15%).</span>
        </div>
        <div class="ch-step">
          <span class="ch-step-num">3</span>
          <span>Los bits que llegaron distintos al original se marcan en <strong style="color:var(--red)">rojo</strong>.</span>
        </div>
      </div>
      <div class="ch-example warn">
        <div class="ch-ex-title">Ejemplo: error en posición 5</div>
        <div class="ch-ex-row">Enviado:&nbsp;&nbsp;
          <span class="mini-bit p">1</span><span class="mini-bit p">0</span><span class="mini-bit d">0</span><span class="mini-bit p">1</span><span class="mini-bit d">1</span><span class="mini-bit d">0</span><span class="mini-bit d">0</span>
        </div>
        <div class="ch-ex-row">Recibido:&nbsp;
          <span class="mini-bit p">1</span><span class="mini-bit p">0</span><span class="mini-bit d">0</span><span class="mini-bit p">1</span><span class="mini-bit e">0</span><span class="mini-bit d">0</span><span class="mini-bit d">0</span>
          &ensp;← bit 5 invertido
        </div>
      </div>`
  },

  syndrome: {
    title: '¿Cómo funciona el Síndrome?',
    html: `
      <p class="ch-intro">
        El síndrome son <strong>3 bits</strong> que el receptor calcula para localizar el error.
        Cada bit de síndrome verifica si una <strong>ecuación de paridad</strong> sigue siendo válida.
      </p>
      <div class="ch-formula">
        <div class="f-line"><span class="f-lhs">s₁</span><span class="f-rhs">= r1 <span class="f-xor">⊕</span> r3 <span class="f-xor">⊕</span> r5 <span class="f-xor">⊕</span> r7</span></div>
        <div class="f-line"><span class="f-lhs">s₂</span><span class="f-rhs">= r2 <span class="f-xor">⊕</span> r3 <span class="f-xor">⊕</span> r6 <span class="f-xor">⊕</span> r7</span></div>
        <div class="f-line"><span class="f-lhs">s₄</span><span class="f-rhs">= r4 <span class="f-xor">⊕</span> r5 <span class="f-xor">⊕</span> r6 <span class="f-xor">⊕</span> r7</span></div>
        <div class="f-line"><span class="f-lhs">pos</span><span class="f-rhs">= 4·s₄ + 2·s₂ + s₁ &ensp;<span class="f-note">(0 = sin error)</span></span></div>
      </div>
      <div class="ch-example">
        <div class="ch-ex-title">Ejemplo: error en posición 5 → síndrome 101</div>
        <div class="ch-ex-row">s₁=1, s₂=0, s₄=1 →&nbsp;<span class="mini-bit s">1</span><span class="mini-bit s">0</span><span class="mini-bit s">1</span></div>
        <div class="ch-ex-row" style="margin-top:.2rem">pos = 4·1+2·0+1 = <strong>5</strong> → error en bit 5 ✓</div>
      </div>
      <div class="ch-warn">
        ⚠️ Si el síndrome es <code style="font-family:var(--mono)">000</code> → no hay error detectado.
        Si hay <strong>2 o más errores</strong> en el mismo grupo, el síndrome apuntará a la posición equivocada.
        Pulsa <strong>?</strong> en cada fila para ver el cálculo con los valores reales.
      </div>`
  },

  corrected: {
    title: '¿Cómo se corrige el codeword?',
    html: `
      <p class="ch-intro">
        Con la <strong>posición del error</strong> obtenida del síndrome, basta con
        <strong>invertir ese bit</strong> (0→1 ó 1→0) en el codeword recibido para recuperar el original.
      </p>
      <div class="ch-steps">
        <div class="ch-step">
          <span class="ch-step-num">1</span>
          <span>Si síndrome = <code>000</code> → el codeword recibido ya es correcto, no se hace nada.</span>
        </div>
        <div class="ch-step">
          <span class="ch-step-num">2</span>
          <span>Si síndrome ≠ <code>000</code> → se calcula la posición <code>pos = 4·s₄ + 2·s₂ + s₁</code>.</span>
        </div>
        <div class="ch-step">
          <span class="ch-step-num">3</span>
          <span>Se <strong>invierte el bit en esa posición</strong> del codeword recibido. El bit corregido se marca en <strong style="color:var(--green)">verde</strong>.</span>
        </div>
      </div>
      <div class="ch-example">
        <div class="ch-ex-title">Ejemplo: síndrome = 101 → corregir posición 5</div>
        <div class="ch-ex-row">Recibido:&nbsp;&nbsp;
          <span class="mini-bit p">1</span><span class="mini-bit p">0</span><span class="mini-bit d">0</span><span class="mini-bit p">1</span><span class="mini-bit e">0</span><span class="mini-bit d">0</span><span class="mini-bit d">0</span>
        </div>
        <div class="ch-ex-row">Corregido:
          <span class="mini-bit p">1</span><span class="mini-bit p">0</span><span class="mini-bit d">0</span><span class="mini-bit p">1</span><span class="mini-bit c">1</span><span class="mini-bit d">0</span><span class="mini-bit d">0</span>
          &ensp;← bit 5 restaurado ✓
        </div>
      </div>
      <div class="ch-warn">
        ⚠️ Si había <strong>2 errores</strong> en el mismo grupo, el síndrome señalará la posición
        incorrecta y la corrección creará un <em>tercer</em> error. Hamming(7,4) solo garantiza
        corrección de <strong>1 error</strong> por cada 7 bits.
      </div>`
  },

  decoded: {
    title: '¿Cómo se decodifica la nota?',
    html: `
      <p class="ch-intro">
        Del codeword corregido se <strong>extraen los 4 bits de datos</strong> (posiciones 3, 5, 6, 7)
        ignorando los bits de paridad, y se convierten de vuelta al índice numérico de la nota.
      </p>
      <div class="ch-formula">
        <div class="f-line">
          <span class="f-lhs">Extrae</span>
          <span class="f-rhs">
            <span class="mini-bit p" style="opacity:.35">P1</span>&thinsp;<span class="mini-bit p" style="opacity:.35">P2</span>&thinsp;<span class="mini-bit d">D1</span>&thinsp;<span class="mini-bit p" style="opacity:.35">P4</span>&thinsp;<span class="mini-bit d">D2</span>&thinsp;<span class="mini-bit d">D3</span>&thinsp;<span class="mini-bit d">D4</span>
            &ensp;<span class="f-note">↑ se ignoran P1, P2, P4</span>
          </span>
        </div>
        <div class="f-line"><span class="f-lhs">índice</span><span class="f-rhs">= D1·8 + D2·4 + D3·2 + D4</span></div>
        <div class="f-line"><span class="f-lhs">nota</span><span class="f-rhs">= NOTE_NAMES[índice]</span></div>
      </div>
      <div class="ch-example">
        <div class="ch-ex-title">Ejemplo: codeword corregido 1 0 0 1 1 0 0</div>
        <div class="ch-ex-row">
          Datos:&nbsp;
          <span class="mini-bit p" style="opacity:.35">1</span><span class="mini-bit p" style="opacity:.35">0</span><span class="mini-bit d">0</span><span class="mini-bit p" style="opacity:.35">1</span><span class="mini-bit d">1</span><span class="mini-bit d">0</span><span class="mini-bit d">0</span>
          &ensp;→ D1D2D3D4 = <strong>0100</strong>
        </div>
        <div class="ch-ex-row" style="margin-top:.2rem">
          índice = 0·8+1·4+0·2+0·1 = <strong>4</strong> = <strong>Sol (G4)</strong> ✓
        </div>
      </div>
      <div class="ch-warn">
        ⚠️ Si la corrección falló (2+ errores), los bits de datos estarán equivocados
        y la nota decodificada no coincidirá con la original — aparece
        <strong style="color:var(--red)">tachada</strong> en la tabla.
      </div>`
  }
};

// Delegated click handler for column help buttons
document.addEventListener('click', e => {
  const btn = e.target.closest('.th-help');
  if (!btn) return;
  const info = COL_HELP[btn.dataset.col];
  if (!info) return;
  document.getElementById('modal-title').textContent = info.title;
  document.getElementById('modal-body').innerHTML = info.html;
  document.getElementById('modal-bg').classList.remove('hidden');
});

// ── Syndrome modal ────────────────────────────────────────────────
function showSyndrome(i){
  const n=state.result.notes[i], r=n.received;
  const fb=v=>`<span class="${v?'syn-bit1':'syn-bit0'}">${v}</span>`;
  const X=`<span class="syn-xor"> ⊕ </span>`;
  document.getElementById('modal-title').textContent=`Síndrome — Nota ${i+1} (${NOTE_NAMES[n.noteIdx]})`;
  document.getElementById('modal-body').innerHTML=`
    <div style="font-size:.73rem;color:var(--muted);margin-bottom:.5rem;font-family:var(--mono)">r = [${r.join(' ')}]</div>
    <div class="syn-calc">
      <div class="syn-eq"><span class="syn-lhs">s₁</span>
        <span>= r1${X}r3${X}r5${X}r7 = ${fb(r[0])}${X}${fb(r[2])}${X}${fb(r[4])}${X}${fb(r[6])}<span class="syn-val"> = ${n.syn[0]}</span></span></div>
      <div class="syn-eq"><span class="syn-lhs">s₂</span>
        <span>= r2${X}r3${X}r6${X}r7 = ${fb(r[1])}${X}${fb(r[2])}${X}${fb(r[5])}${X}${fb(r[6])}<span class="syn-val"> = ${n.syn[1]}</span></span></div>
      <div class="syn-eq"><span class="syn-lhs">s₄</span>
        <span>= r4${X}r5${X}r6${X}r7 = ${fb(r[3])}${X}${fb(r[4])}${X}${fb(r[5])}${X}${fb(r[6])}<span class="syn-val"> = ${n.syn[2]}</span></span></div>
      <div class="syn-pos">pos = 4·s₄+2·s₂+s₁ = 4·${n.syn[2]}+2·${n.syn[1]}+${n.syn[0]} = <span style="color:var(--amber);font-weight:800">${n.pos}</span></div>
    </div>
    <div class="syn-note ${n.pos===0?'ok':'err'}">
      ${n.pos===0?'✓ Síndrome = 000 — no se detectaron errores en este codeword.':`⚡ Error en posición ${n.pos} — bit invertido para corregir.`}
    </div>`;
  document.getElementById('modal-bg').classList.remove('hidden');
}
document.getElementById('btn-modal-close').addEventListener('click',()=>document.getElementById('modal-bg').classList.add('hidden'));
document.getElementById('modal-bg').addEventListener('click',e=>{ if(e.target===document.getElementById('modal-bg')) document.getElementById('modal-bg').classList.add('hidden'); });

// ── Main playback buttons ─────────────────────────────────────────
document.getElementById('btn-orig').addEventListener('click',()=>playMelody(state.melody,'triangle',420,'Original'));
document.getElementById('btn-crpt').addEventListener('click',()=>{
  if(!state.result) return;
  playMelody(state.result.notes.map(n=>bitsToInt([n.received[2],n.received[4],n.received[5],n.received[6]])),'sawtooth',420,'Corrompida');
});
document.getElementById('btn-crtd').addEventListener('click',()=>{
  if(!state.result) return;
  playMelody(state.result.notes.map(n=>n.decodedIdx),'triangle',420,'Corregida');
});

// ── Error rate slider ─────────────────────────────────────────────
document.getElementById('error-rate').addEventListener('input',function(){
  state.errorRate=this.value/100; const pct=+this.value;
  const el=document.getElementById('error-val');
  el.textContent=pct+'%';
  el.style.color=pct===0?'var(--green)':pct<=10?'var(--teal)':pct<=20?'var(--amber)':pct<=35?'#b45309':'var(--red)';
  document.getElementById('error-desc').textContent=
    pct===0?'sin ruido':pct<=10?'muy bajo':pct<=20?'bajo':pct<=30?'medio':pct<=40?'alto':'muy alto';
});

// ── Drawer ────────────────────────────────────────────────────────
const openDrawer =()=>{ document.getElementById('drawer').classList.remove('hidden'); document.getElementById('overlay').classList.remove('hidden'); };
const closeDrawer=()=>{ document.getElementById('drawer').classList.add('hidden');    document.getElementById('overlay').classList.add('hidden'); };
document.getElementById('btn-open-drawer').addEventListener('click',openDrawer);
document.getElementById('btn-close-drawer').addEventListener('click',closeDrawer);
document.getElementById('overlay').addEventListener('click',closeDrawer);

// ── Saved melodies ────────────────────────────────────────────────
async function loadSaved(){
  try{ const {melodies}=await api('GET','/api/melodies'); renderSaved(melodies); }
  catch(e){ console.error(e); }
}
function renderSaved(melodies){
  const list=document.getElementById('saved-list');
  if(!melodies.length){ list.innerHTML='<p class="empty-msg">No hay melodías guardadas aún.</p>'; return; }
  list.innerHTML=melodies.map(m=>`
    <div class="saved-item">
      <div style="flex:1;min-width:0">
        <div class="saved-name">${esc(m.name)}</div>
        <div class="saved-date">${new Date(m.createdAt).toLocaleDateString('es-ES')}</div>
      </div>
      <button class="btn-load" data-melody='${JSON.stringify(m.melody)}'>Cargar</button>
      <button class="btn-del" data-id="${m.id}">✕</button>
    </div>`).join('');
  list.querySelectorAll('.btn-load').forEach(btn=>btn.addEventListener('click',e=>{
    e.stopPropagation(); state.melody=JSON.parse(btn.dataset.melody); clearPresets(); renderGrid(); closeDrawer();
  }));
  list.querySelectorAll('.btn-del').forEach(btn=>btn.addEventListener('click',async e=>{
    e.stopPropagation();
    try{ await api('DELETE',`/api/melodies/${btn.dataset.id}`); await loadSaved(); }
    catch(err){ alert(err.message); }
  }));
}
document.getElementById('btn-save').addEventListener('click',async()=>{
  const name=document.getElementById('save-name').value.trim(); if(!name){ document.getElementById('save-name').focus(); return; }
  try{ await api('POST','/api/melodies',{name,melody:state.melody}); document.getElementById('save-name').value=''; await loadSaved(); }
  catch(err){ alert(err.message); }
});
function esc(s){ return s.replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;'); }

// ── Init ──────────────────────────────────────────────────────────
loadPresets();
loadSaved();
renderGrid();
