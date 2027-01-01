// Sound effects and music, synthesised live (no audio files). The tunes and effects are the 1.x originals.
export const SFX=(()=>{
  let ac=null;
  // Channel nodes — each is a GainNode that connects to the master bus
  let channels={};
  // Master bus gain (controls overall SFX volume) + stored volume 0..1
  let master=null, sfxVol=1;
  // Heartbeat state
  let heartbeatInterval=null;

  function getAC(){
    if(!ac){
      ac=new(window.AudioContext||window.webkitAudioContext)();
      // Master bus — all channels route through this so volume is adjustable
      master=ac.createGain();
      master.gain.value=sfxVol;
      master.connect(ac.destination);
      // Create channels
      ['ui','combat','ambient','cinematic'].forEach(ch=>{
        const g=ac.createGain();
        g.gain.value=0.5;
        g.connect(master);
        channels[ch]=g;
      });
      channels.cinematic.gain.value=0.7;
      channels.ambient.gain.value=0.3;
    }
    if(ac.state==='suspended')ac.resume();
    return ac;
  }

  // Active source tracker per channel (for interruption)
  const active={ui:null,cinematic:null};

  function stopChannel(ch){
    try{if(active[ch]){active[ch].stop();active[ch]=null;}}catch(e){}
  }

  function osc(ctx,type,freq,start,dur,amp,dest,detune=0){
    const o=ctx.createOscillator();
    const g=ctx.createGain();
    o.type=type; o.frequency.value=freq; o.detune.value=detune;
    const atk=Math.min(0.06,dur*0.15),rel=Math.min(0.25,dur*0.35);
    g.gain.setValueAtTime(0,ctx.currentTime+start);
    g.gain.linearRampToValueAtTime(amp,ctx.currentTime+start+atk);
    g.gain.setValueAtTime(amp,ctx.currentTime+start+dur-rel);
    g.gain.linearRampToValueAtTime(0,ctx.currentTime+start+dur);
    o.connect(g);g.connect(dest);
    o.start(ctx.currentTime+start);
    o.stop(ctx.currentTime+start+dur+0.05);
    return o;
  }

  function nz(ctx,start,dur,amp,cutoff,dest){
    const buf=ctx.createBuffer(1,Math.ceil(dur*ctx.sampleRate),ctx.sampleRate);
    const d=buf.getChannelData(0);
    for(let i=0;i<d.length;i++)d[i]=Math.random()*2-1;
    const src=ctx.createBufferSource(); src.buffer=buf;
    const f=ctx.createBiquadFilter(); f.type='lowpass'; f.frequency.value=cutoff;
    const g=ctx.createGain();
    const atk=0.005,rel=Math.min(0.15,dur*0.3);
    g.gain.setValueAtTime(0,ctx.currentTime+start);
    g.gain.linearRampToValueAtTime(amp,ctx.currentTime+start+atk);
    g.gain.setValueAtTime(amp,ctx.currentTime+start+dur-rel);
    g.gain.linearRampToValueAtTime(0,ctx.currentTime+start+dur);
    src.connect(f);f.connect(g);g.connect(dest);
    src.start(ctx.currentTime+start);
    src.stop(ctx.currentTime+start+dur+0.05);
  }

  const sfx={

    // ── ELEMENTAL sounds ──────────────────────────────
    hellfire(){
      const ctx=getAC(),ch=channels.combat;
      // Crackling fire burst
      nz(ctx,0,0.15,0.35,800,ch);
      nz(ctx,0.05,0.2,0.25,400,ch);
      osc(ctx,'sawtooth',180,0,0.25,0.12,ch);
      osc(ctx,'sine',90,0,0.3,0.18,ch);
    },
    hellfireIgnite(){
      const ctx=getAC(),ch=channels.combat;
      // Big ignition boom
      osc(ctx,'sine',60,0,0.5,0.3,ch);
      osc(ctx,'sine',90,0,0.35,0.2,ch);
      nz(ctx,0,0.08,0.45,1200,ch);
      nz(ctx,0.05,0.3,0.22,300,ch);
      osc(ctx,'sawtooth',200,0.1,0.3,0.15,ch);
    },
    lightning(){
      const ctx=getAC(),ch=channels.combat;
      // Sharp electrical crack
      nz(ctx,0,0.04,0.55,4000,ch);
      osc(ctx,'square',800,0,0.06,0.18,ch);
      osc(ctx,'square',400,0.02,0.08,0.14,ch);
      osc(ctx,'sine',200,0.03,0.12,0.1,ch);
    },
    poison(){
      const ctx=getAC(),ch=channels.combat;
      // Wet bubbling drip
      [0,0.08,0.16].forEach(t=>{
        osc(ctx,'sine',400-t*60,t,0.06,0.1,ch);
        nz(ctx,t,0.05,0.12,600,ch);
      });
      osc(ctx,'sine',180,0,0.25,0.08,ch);
    },
    shadow(){
      const ctx=getAC(),ch=channels.combat;
      // Low dark whoosh
      osc(ctx,'sine',80,0,0.5,0.18,ch);
      osc(ctx,'triangle',60,0,0.6,0.15,ch,-8);
      nz(ctx,0,0.4,0.1,200,ch);
      // Resonant hum
      osc(ctx,'sine',120,0.2,0.4,0.1,ch);
    },

    // ── FOOTSTEP ──────────────────────────────────────
    footstep(){
      const ctx=getAC(),ch=channels.ui;
      nz(ctx,0,0.06,0.28,300,ch);
      osc(ctx,'sine',80,0,0.07,0.15,ch);
    },

    // ── GOLD ──────────────────────────────────────────
    gold(){
      const ctx=getAC(),ch=channels.ui;
      stopChannel('ui');
      const freqs=[1200,1500,1800];
      freqs.forEach((f,i)=>{
        const src=osc(ctx,'sine',f,i*0.06,0.18,0.12,ch);
        if(i===freqs.length-1)active.ui=src;
      });
    },

    // ── LEVEL UP ──────────────────────────────────────
    levelUp(){
      const ctx=getAC(),ch=channels.cinematic;
      stopChannel('cinematic');
      // Rising arpeggio + sustained chord
      [[523.25,0],[659.25,0.1],[783.99,0.2],[1046.5,0.3]].forEach(([f,t])=>{
        osc(ctx,'sine',f,t,0.6,0.15,ch);
        osc(ctx,'triangle',f,t,0.5,0.08,ch,5);
      });
      // Sustained root chord
      [523.25,659.25,783.99].forEach(f=>{
        osc(ctx,'sine',f,0.5,1.2,0.1,ch);
      });
      active.cinematic=null;
    },

    // ── FORGE ──────────────────────────────────────────
    forge(){
      const ctx=getAC(),ch=channels.ui;
      stopChannel('ui');
      // Metal hammer strike
      nz(ctx,0,0.04,0.4,2000,ch);
      osc(ctx,'square',300,0,0.05,0.2,ch);
      osc(ctx,'sine',150,0,0.35,0.22,ch);
      // Ring out
      osc(ctx,'sine',600,0.03,0.5,0.12,ch);
      osc(ctx,'sine',900,0.03,0.3,0.08,ch);
    },

    // ── DOOR CREAK ─────────────────────────────────────
    door(){
      const ctx=getAC(),ch=channels.ui,t=ctx.currentTime;
      stopChannel('ui');
      // Low sine boom
      const o=ctx.createOscillator(),g=ctx.createGain();
      o.type='sine';o.frequency.setValueAtTime(120,t);o.frequency.exponentialRampToValueAtTime(35,t+0.35);
      g.gain.setValueAtTime(0.7,t);g.gain.exponentialRampToValueAtTime(0.001,t+0.4);
      o.connect(g);g.connect(ch);o.start(t);o.stop(t+0.4);
      active.ui=o;
      // Impact noise burst
      nz(ctx,0,0.08,0.5,180,ch);
      // Sub click
      const o2=ctx.createOscillator(),g2=ctx.createGain();
      o2.type='sine';o2.frequency.value=55;
      g2.gain.setValueAtTime(0.4,t);g2.gain.exponentialRampToValueAtTime(0.001,t+0.25);
      o2.connect(g2);g2.connect(ch);o2.start(t);o2.stop(t+0.3);
    },

    // ── ENEMY DEATH ────────────────────────────────────
    enemyDeath(){
      const ctx=getAC(),ch=channels.combat;
      // Descending pitch + thud
      const o=ctx.createOscillator();
      const g=ctx.createGain();
      o.type='sawtooth';
      o.frequency.setValueAtTime(220,ctx.currentTime);
      o.frequency.exponentialRampToValueAtTime(55,ctx.currentTime+0.4);
      g.gain.setValueAtTime(0.2,ctx.currentTime);
      g.gain.linearRampToValueAtTime(0,ctx.currentTime+0.45);
      o.connect(g);g.connect(ch);
      o.start(ctx.currentTime);o.stop(ctx.currentTime+0.5);
      nz(ctx,0,0.15,0.3,500,ch);
      osc(ctx,'sine',60,0,0.3,0.2,ch);
    },

    // ── BOSS STING (Option B) ──────────────────────────
    bossStarts(){
      const ctx=getAC(),ch=channels.cinematic;
      stopChannel('cinematic');
      // Choir voices with tritone clash
      [[146.83,0,4,0.12],[185,0,4,0.10],[220,0.3,3.5,0.09],
       [261.63*1.06,0.6,3,0.07],[110,0,4.5,0.15],[73.42,1.5,3,0.18]]
        .forEach(([f,s,d,a])=>{
          osc(ctx,'sine',f,s,d,a,ch,0);
          osc(ctx,'triangle',f,s,d,a*0.5,ch,8);
          osc(ctx,'sine',f,s,d,a*0.3,ch,-8);
        });
      // Descending ominous melody
      [[392,0,0.5,0.06],[349.23,0.5,0.5,0.06],
       [311.13,1.0,0.5,0.06],[293.66,1.5,2.5,0.08]]
        .forEach(([f,s,d,a])=>osc(ctx,'triangle',f,s,d,a,ch));
      nz(ctx,0,0.2,0.08,300,ch);
    },

    // ── POTION GULP ────────────────────────────────────
    potion(){
      const ctx=getAC(),ch=channels.ui;
      stopChannel('ui');
      // Liquid gulp
      [0,0.12,0.22].forEach((t,i)=>{
        const f=500-i*80;
        osc(ctx,'sine',f,t,0.08,0.14,ch);
        nz(ctx,t,0.06,0.1,800,ch);
      });
      osc(ctx,'sine',300,0.28,0.15,0.1,ch);
    },

    // ── LOW HEARTBEAT ─────────────────────────────────
    heartbeat(){
      const ctx=getAC(),ch=channels.ambient;
      // Two-beat thump (lub-dub)
      osc(ctx,'sine',60,0,0.12,0.22,ch);
      nz(ctx,0,0.1,0.18,200,ch);
      osc(ctx,'sine',55,0.14,0.1,0.18,ch);
      nz(ctx,0.14,0.08,0.14,200,ch);
    },
    startHeartbeat(){
      // Don't restart if already running
      if(heartbeatInterval)return;
      let beats=0;
      const maxBeats=Math.ceil(7000/900); // ~7 seconds worth
      heartbeatInterval=setInterval(()=>{
        sfx.heartbeat();
        beats++;
        if(beats>=maxBeats){
          clearInterval(heartbeatInterval);
          heartbeatInterval=null;
        }
      },900);
    },
    stopHeartbeat(){
      clearInterval(heartbeatInterval);
      heartbeatInterval=null;
    },

    // ── HEAL ───────────────────────────────────────────
    heal(){
      const ctx=getAC(),ch=channels.combat;
      // Warm shimmer rising
      [[523.25,0],[659.25,0.08],[783.99,0.16]].forEach(([f,t])=>{
        osc(ctx,'sine',f,t,0.25,0.1,ch);
        osc(ctx,'triangle',f*1.5,t,0.2,0.05,ch);
      });
    },

    // ── PLAYER DEATH ──────────────────────────────────
    playerDeath(){
      const ctx=getAC(),ch=channels.cinematic;
      stopChannel('cinematic');
      // Slow descending minor chord, then silence
      [[220,0,2.5,0.18],[184.997,0.3,2.2,0.15],[146.83,0.6,2.0,0.14],[110,1.0,1.8,0.16]]
        .forEach(([f,s,d,a])=>{
          osc(ctx,'sine',f,s,d,a,ch);
          osc(ctx,'triangle',f,s,d,a*0.4,ch,6);
        });
      // Final low toll
      osc(ctx,'sine',55,1.8,2.5,0.2,ch);
      nz(ctx,0,0.15,0.2,400,ch);
    },
    // ── 2.0 additions: hits, block and cards ──
    hit(){const ctx=getAC(),ch=channels.combat;nz(ctx,0,0.09,0.5,1400,ch);osc(ctx,'sine',110,0,0.16,0.3,ch);},
    crit(){const ctx=getAC(),ch=channels.combat;nz(ctx,0,0.12,0.6,2600,ch);osc(ctx,'sine',90,0,0.25,0.35,ch);osc(ctx,'square',620,0,0.07,0.1,ch);},
    hurt(){const ctx=getAC(),ch=channels.combat;nz(ctx,0,0.14,0.5,600,ch);osc(ctx,'sine',70,0,0.25,0.34,ch);},
    block(){const ctx=getAC(),ch=channels.combat;nz(ctx,0,0.04,0.3,3000,ch);osc(ctx,'triangle',520,0,0.18,0.14,ch);osc(ctx,'sine',780,0.01,0.22,0.07,ch);},
    card(){const ctx=getAC(),ch=channels.ui;nz(ctx,0,0.07,0.22,2400,ch);},
    deny(){const ctx=getAC(),ch=channels.ui;osc(ctx,'triangle',170,0,0.09,0.2,ch);osc(ctx,'triangle',130,0.09,0.12,0.2,ch);},
    setVolume(v){ sfxVol=Math.max(0,Math.min(1,v)); if(master)master.gain.value=sfxVol; },
  };
  return sfx;
})();

// ══════════════════════════════════════════════════
//  BACKGROUND MUSIC ENGINE
// ══════════════════════════════════════════════════
export const Music=(()=>{
  let ctx=null,masterGain=null,source=null,songBuf=null,playing=false;

  function buildSong(ctx){
    const sr=ctx.sampleRate;
    const dur=69.12;
    const buf=ctx.createBuffer(2,Math.ceil(dur*sr),sr);
    const L=buf.getChannelData(0);
    const R=buf.getChannelData(1);
    const bpm=72,beat=60/bpm,bar=beat*4;

    function addTone(ch,freq,startS,durS,amp,detune=0,shape='sin'){
      const s0=Math.floor(startS*sr),s1=Math.floor((startS+durS)*sr);
      const atk=Math.min(0.08*sr,(s1-s0)*0.15);
      const rel=Math.min(0.18*sr,(s1-s0)*0.3);
      for(let i=s0;i<Math.min(s1,ch.length);i++){
        const t=(i-s0)/sr;
        const f=freq*Math.pow(2,detune/1200);
        let env=1;
        if(i-s0<atk)env=(i-s0)/atk;
        else if(s1-i<rel)env=(s1-i)/rel;
        let v;
        if(shape==='sin')v=Math.sin(2*Math.PI*f*t);
        else if(shape==='tri'){const p=(f*t)%1;v=p<0.5?4*p-1:3-4*p;}
        else if(shape==='saw')v=2*((f*t)%1)-1;
        ch[i]=(ch[i]||0)+v*amp*env;
      }
    }

    function softClip(x){return Math.tanh(x*0.7)*1.1;}

    const n={D3:146.83,E3:164.81,F3:174.61,G3:196,A3:220,Bb3:233.08,B3:246.94,C4:261.63,
      D4:293.66,E4:329.63,F4:349.23,G4:392,A4:440,Bb4:466.16,B4:493.88,C5:523.25,D5:587.33};

    // Strings
    [[n.D3,0,16,0.06],[n.A3,0,16,0.05],[n.G3,16,16,0.06],[n.D4,16,16,0.05],
     [n.F3,32,16,0.06],[n.C4,32,16,0.05],[n.D3,48,dur-48,0.08],[n.A3,48,dur-48,0.07]]
    .forEach(([f,s,d,a])=>{
      addTone(L,f,s,d,a,-4,'tri');addTone(R,f,s,d,a,4,'tri');
      addTone(L,f*2,s,d,a*0.4,-3,'sin');addTone(R,f*2,s,d,a*0.4,3,'sin');
    });

    // Melody
    [[n.D4,0,beat*1.5,0.045],[n.E4,beat*1.5,beat,0.04],[n.F4,beat*2.5,beat*2,0.05],
     [n.E4,beat*4.5,beat,0.04],[n.D4,beat*5.5,beat*2,0.05],
     [n.G4,bar*4,beat*1.5,0.05],[n.A4,bar*4+beat*1.5,beat,0.045],
     [n.Bb4,bar*4+beat*2.5,beat*2,0.055],[n.A4,bar*4+beat*4.5,beat,0.04],
     [n.G4,bar*4+beat*5.5,beat*2,0.05],
     [n.F4,bar*8,beat*2,0.05],[n.E4,bar*8+beat*2,beat,0.04],
     [n.D4,bar*8+beat*3,beat,0.04],[n.C4,bar*8+beat*4,beat*1.5,0.04],
     [n.D4,bar*8+beat*5.5,beat*2,0.05],
     [n.A4,bar*12,beat,0.06],[n.B4,bar*12+beat,beat,0.06],
     [n.C5,bar*12+beat*2,beat*2,0.07],[n.B4,bar*12+beat*4,beat,0.055],
     [n.A4,bar*12+beat*5,beat*1.5,0.06],[n.G4,bar*12+beat*6.5,beat*1.5,0.055],
     [n.F4,bar*16,beat*2,0.05],[n.E4,bar*16+beat*2,beat,0.04],
     [n.D4,bar*16+beat*3,dur-(bar*16+beat*3),0.055]]
    .forEach(([f,s,d,a])=>{
      addTone(L,f,s,d,a,-6,'sin');addTone(R,f,s,d,a,6,'sin');
      addTone(L,f*1.5,s,d,a*0.15,-8,'sin');addTone(R,f*1.5,s,d,a*0.15,8,'sin');
    });

    // Bass
    [[n.D3,0,bar*4,0.07],[n.G3,bar*4,bar*4,0.07],
     [n.F3,bar*8,bar*4,0.07],[n.D3,bar*12,dur-bar*12,0.08]]
    .forEach(([f,s,d,a])=>{
      addTone(L,f,s,d,a,-5,'saw');addTone(R,f,s,d,a,5,'saw');
      addTone(L,f,s,d,a*0.5,0,'sin');addTone(R,f,s,d,a*0.5,0,'sin');
    });

    // Plucked strings
    const pf=[n.D4,n.A3,n.F3,n.C4,n.G3,n.D4,n.F3,n.A3,
              n.F3,n.C4,164.81,n.A3,n.D4,n.A4,n.G4,n.E4,
              n.D4,n.A3,n.F3,n.D3];
    for(let i=0;i<Math.floor(dur/beat);i++){
      const t=i*beat,f=pf[i%pf.length];
      const ps=Math.floor(t*sr),pd=Math.floor(0.35*sr);
      for(let j=0;j<pd&&ps+j<L.length;j++){
        const env=Math.exp(-j/(0.06*sr));
        const v=Math.sin(2*Math.PI*f*j/sr)*0.028*env;
        L[ps+j]+=v*(i%2===0?1.0:0.85);R[ps+j]+=v*(i%2===0?0.85:1.0);
      }
    }

    // Drums
    for(let i=0;i<Math.floor(dur/(beat*2));i++){
      [i*beat*2,...(i%2===1?[i*beat*2+beat]:[])].forEach(t=>{
        const ps=Math.floor(t*sr),pd=Math.floor(0.5*sr);
        for(let j=0;j<pd&&ps+j<L.length;j++){
          const env=Math.exp(-j/(0.07*sr));
          const tone=Math.sin(2*Math.PI*55*j/sr)*0.05*env;
          const noise=(Math.random()*2-1)*0.015*Math.exp(-j/(0.03*sr));
          L[ps+j]+=tone+noise;R[ps+j]+=tone+noise;
        }
      });
    }

    for(let i=0;i<L.length;i++){L[i]=softClip(L[i]);R[i]=softClip(R[i]);}
    return{buf,dur};
  }

  // The 69-second loop takes a moment to compute, so a worker does it and the game never freezes.
  let vol=0.28,wanted=false,building=false;
  function play(){
    if(!wanted||playing||!songBuf)return;
    source=ctx.createBufferSource();source.buffer=songBuf;source.loop=true;source.connect(masterGain);source.start(0);playing=true;
  }
  return{
    start(){
      wanted=true;
      if(!ctx){ctx=new(window.AudioContext||window.webkitAudioContext)();masterGain=ctx.createGain();masterGain.gain.value=vol;masterGain.connect(ctx.destination);}
      if(ctx.state==='suspended')ctx.resume();
      if(songBuf||building)return play();
      building=true;
      const code=`const buildSong=${buildSong.toString()};onmessage=e=>{const ch=[],{dur}=buildSong({sampleRate:e.data,createBuffer:(n,len)=>{for(let i=0;i<n;i++)ch.push(new Float32Array(len));return{getChannelData:i=>ch[i]};}});postMessage({ch,dur},ch.map(c=>c.buffer));}`;
      const url=URL.createObjectURL(new Blob([code],{type:'text/javascript'})),w=new Worker(url);
      w.onmessage=e=>{const{ch}=e.data;songBuf=ctx.createBuffer(2,ch[0].length,ctx.sampleRate);songBuf.copyToChannel(ch[0],0);songBuf.copyToChannel(ch[1],1);w.terminate();URL.revokeObjectURL(url);play();};
      w.postMessage(ctx.sampleRate);
    },
    pause(on){if(ctx)on?ctx.suspend():ctx.resume();},
    setVolume(v){vol=v*0.56;if(masterGain)masterGain.gain.value=vol;}
  };
})();
