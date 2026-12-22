// audio.js — fully procedural WebAudio: engine hum, item jingles, countdown
// beeps and a gentle festival music loop. No audio files, no network.
// Everything is created lazily on the first user gesture (browser policy)
// and a single mute switch silences the master gain.

export function makeAudio() {
  let ctx = null;
  let master = null;
  let engineOsc = null;
  let engineGain = null;
  let engineFilter = null;
  let musicTimer = null;
  let muted = false;
  let step = 0;

  function ensure() {
    if (ctx) {
      if (ctx.state === 'suspended') ctx.resume();
      return true;
    }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return false;
    ctx = new AC();
    master = ctx.createGain();
    master.gain.value = muted ? 0 : 0.9;
    master.connect(ctx.destination);
    startEngine();
    startMusic();
    return true;
  }

  function startEngine() {
    engineOsc = ctx.createOscillator();
    engineOsc.type = 'sawtooth';
    engineOsc.frequency.value = 55;
    const sub = ctx.createOscillator();
    sub.type = 'square';
    sub.frequency.value = 28;
    engineFilter = ctx.createBiquadFilter();
    engineFilter.type = 'lowpass';
    engineFilter.frequency.value = 420;
    engineGain = ctx.createGain();
    engineGain.gain.value = 0;
    engineOsc.connect(engineFilter);
    sub.connect(engineFilter);
    engineFilter.connect(engineGain);
    engineGain.connect(master);
    engineOsc.start();
    sub.start();
    engineOsc._sub = sub;
  }

  // Engine pitch and loudness follow the player kart every frame.
  function updateEngine(speed, boosting, racing) {
    if (!ctx || !engineOsc) return;
    const t = ctx.currentTime;
    const rev = 52 + Math.abs(speed) * 4.6 + (boosting ? 34 : 0);
    engineOsc.frequency.setTargetAtTime(rev, t, 0.06);
    engineOsc._sub.frequency.setTargetAtTime(rev / 2, t, 0.06);
    engineFilter.frequency.setTargetAtTime(360 + Math.abs(speed) * 26, t, 0.08);
    engineGain.gain.setTargetAtTime(racing ? 0.04 : 0.01, t, 0.12);
  }

  function tone(freq, dur, { type = 'sine', gain = 0.16, at = 0, slide = 0 } = {}) {
    if (!ctx) return;
    const t0 = ctx.currentTime + at;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t0);
    if (slide) osc.frequency.exponentialRampToValueAtTime(Math.max(30, freq + slide), t0 + dur);
    g.gain.setValueAtTime(0, t0);
    g.gain.linearRampToValueAtTime(gain, t0 + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0008, t0 + dur);
    osc.connect(g);
    g.connect(master);
    osc.start(t0);
    osc.stop(t0 + dur + 0.05);
  }

  function noise(dur, { gain = 0.14, at = 0, freq = 900, slideTo = 2400 } = {}) {
    if (!ctx) return;
    const t0 = ctx.currentTime + at;
    const len = Math.max(1, Math.floor(ctx.sampleRate * dur));
    const buffer = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
    const src = ctx.createBufferSource();
    src.buffer = buffer;
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(freq, t0);
    filter.frequency.exponentialRampToValueAtTime(slideTo, t0 + dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(gain, t0);
    g.gain.exponentialRampToValueAtTime(0.0008, t0 + dur);
    src.connect(filter);
    filter.connect(g);
    g.connect(master);
    src.start(t0);
  }

  // A lazy pentatonic festival loop: plucked melody over a soft bass pulse.
  const MELODY = [523.25, 587.33, 659.25, 783.99, 659.25, 587.33,
    523.25, 440, 523.25, 659.25, 783.99, 880, 783.99, 659.25, 587.33, 523.25];
  const BASS = [130.81, 196, 164.81, 196];
  function startMusic() {
    const tick = () => {
      if (!ctx) return;
      const note = MELODY[step % MELODY.length];
      tone(note, 0.34, { type: 'triangle', gain: 0.055 });
      tone(note * 2, 0.16, { type: 'sine', gain: 0.018 });
      if (step % 4 === 0) {
        tone(BASS[(step / 4) % BASS.length], 0.9, { type: 'sine', gain: 0.075 });
      }
      if (step % 2 === 1) noise(0.05, { gain: 0.012, freq: 6000, slideTo: 8000 });
      step++;
      musicTimer = setTimeout(tick, 252);
    };
    tick();
  }

  // Sound effects, one per sim event type.
  const sfx = {
    countBeep(n) { tone(n === 0 ? 880 : 440, n === 0 ? 0.5 : 0.22,
      { type: 'square', gain: 0.11 }); },
    go() { tone(880, 0.55, { type: 'square', gain: 0.12 });
      tone(1318.5, 0.55, { type: 'triangle', gain: 0.1, at: 0.02 }); },
    pickup() { [659.25, 783.99, 1046.5].forEach((f, i) =>
      tone(f, 0.16, { type: 'triangle', gain: 0.13, at: i * 0.06 })); },
    boost() { noise(0.7, { gain: 0.16, freq: 500, slideTo: 3200 });
      tone(392, 0.5, { type: 'sawtooth', gain: 0.05, slide: 520 }); },
    pad() { noise(0.45, { gain: 0.12, freq: 800, slideTo: 3600 }); },
    shield() { tone(523.25, 0.4, { type: 'sine', gain: 0.12 });
      tone(784, 0.4, { type: 'sine', gain: 0.09, at: 0.07 }); },
    shieldBlock() { tone(1174.7, 0.3, { type: 'triangle', gain: 0.14, slide: -500 }); },
    slick() { tone(300, 0.28, { type: 'sine', gain: 0.1, slide: -170 }); },
    seeker() { tone(1568, 0.5, { type: 'sine', gain: 0.08, slide: 700 });
      tone(2093, 0.4, { type: 'sine', gain: 0.05, at: 0.1, slide: 500 }); },
    glow() { [523.25, 659.25, 783.99, 1046.5].forEach((f, i) =>
      tone(f, 0.5, { type: 'triangle', gain: 0.11, at: i * 0.09 })); },
    spin() { tone(660, 0.65, { type: 'square', gain: 0.08, slide: -460 });
      noise(0.4, { gain: 0.08, freq: 1400, slideTo: 300 }); },
    bump() { tone(110, 0.16, { type: 'sine', gain: 0.18, slide: -45 });
      noise(0.1, { gain: 0.07, freq: 320, slideTo: 160 }); },
    miniTurbo(tier) { noise(0.5, { gain: 0.13, freq: 700, slideTo: tier === 2 ? 4200 : 3000 });
      tone(tier === 2 ? 880 : 659.25, 0.34, { type: 'triangle', gain: 0.1, slide: 330 }); },
    lap(final) {
      const notes = final ? [783.99, 1046.5, 1318.5] : [659.25, 987.77];
      notes.forEach((f, i) => tone(f, 0.3, { type: 'triangle', gain: 0.12, at: i * 0.11 }));
    },
    finish() {
      [523.25, 659.25, 783.99, 1046.5, 783.99, 1046.5].forEach((f, i) =>
        tone(f, 0.46, { type: 'triangle', gain: 0.14, at: i * 0.15 }));
      noise(1.1, { gain: 0.05, freq: 5000, slideTo: 9000, at: 0.2 });
    },
    click() { tone(740, 0.09, { type: 'triangle', gain: 0.09 }); },
  };

  return {
    ensure,
    updateEngine,
    sfx,
    toggleMute() {
      muted = !muted;
      if (master) master.gain.value = muted ? 0 : 0.9;
      return muted;
    },
    get muted() { return muted; },
    get started() { return !!ctx; },
  };
}
