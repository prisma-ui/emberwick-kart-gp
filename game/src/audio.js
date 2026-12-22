// Procedural WebAudio for Emberwick Kart GP: engine hum, item jingles and a
// little festival melody. No audio files, everything is synthesised.

let ctx = null, master = null, engineOsc = null, engineGain = null, muted = false;
let melodyTimer = 0, melodyStep = 0;

export function initAudio() {
  if (ctx) { if (ctx.state === 'suspended') ctx.resume(); return; }
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) return;
  ctx = new AC();
  master = ctx.createGain();
  master.gain.value = 0.5;
  master.connect(ctx.destination);
  engineOsc = ctx.createOscillator();
  engineOsc.type = 'sawtooth';
  engineGain = ctx.createGain();
  engineGain.gain.value = 0;
  const filter = ctx.createBiquadFilter();
  filter.type = 'lowpass'; filter.frequency.value = 620;
  engineOsc.connect(filter); filter.connect(engineGain); engineGain.connect(master);
  engineOsc.start();
}

export function setMuted(value) {
  muted = value;
  if (master) master.gain.value = muted ? 0 : 0.5;
  return muted;
}
export function isMuted() { return muted; }

function tone(freq, dur, type = 'sine', vol = 0.22, slideTo = null, delay = 0) {
  if (!ctx || muted) return;
  const t0 = ctx.currentTime + delay;
  const osc = ctx.createOscillator(), gain = ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, t0);
  if (slideTo) osc.frequency.exponentialRampToValueAtTime(Math.max(30, slideTo), t0 + dur);
  gain.gain.setValueAtTime(vol, t0);
  gain.gain.exponentialRampToValueAtTime(0.001, t0 + dur);
  osc.connect(gain); gain.connect(master);
  osc.start(t0); osc.stop(t0 + dur + 0.02);
}

export function sfx(name) {
  if (!ctx) return;
  if (name === 'count') tone(440, 0.16, 'square', 0.16);
  if (name === 'go') { tone(880, 0.42, 'square', 0.2); tone(1320, 0.42, 'sine', 0.14, null, 0.02); }
  if (name === 'pickup') { tone(880, 0.1, 'sine', 0.2); tone(1174, 0.12, 'sine', 0.2, null, 0.08); tone(1568, 0.18, 'sine', 0.2, null, 0.16); }
  if (name === 'boost' || name === 'pad') tone(320, 0.5, 'sawtooth', 0.13, 980);
  if (name === 'miniTurbo') tone(520, 0.34, 'sawtooth', 0.12, 1240);
  if (name === 'spin') tone(720, 0.65, 'triangle', 0.22, 140);
  if (name === 'bump') tone(120, 0.14, 'square', 0.18, 70);
  if (name === 'shield') tone(660, 0.3, 'sine', 0.18, 990);
  if (name === 'shieldPop') tone(990, 0.22, 'triangle', 0.2, 330);
  if (name === 'seeker') tone(1046, 0.4, 'sine', 0.16, 1568);
  if (name === 'glow') [523, 659, 784, 1046].forEach((f, i) => tone(f, 0.34, 'triangle', 0.18, null, i * 0.09));
  if (name === 'lap') { tone(784, 0.14, 'square', 0.14); tone(1046, 0.22, 'square', 0.14, null, 0.13); }
  if (name === 'finish') [523, 659, 784, 1046, 784, 1046, 1318].forEach((f, i) => tone(f, 0.4, 'triangle', 0.2, null, i * 0.16));
  if (name === 'wall') tone(90, 0.1, 'square', 0.1, 60);
}

// Engine pitch follows speed; a pentatonic festival loop plays under races.
export function updateAudio(dt, speedRatio, racing) {
  if (!ctx) return;
  const target = racing && !muted ? 0.028 + speedRatio * 0.05 : 0;
  engineGain.gain.setTargetAtTime(target, ctx.currentTime, 0.08);
  engineOsc.frequency.setTargetAtTime(62 + speedRatio * 168, ctx.currentTime, 0.06);
  if (racing && !muted) {
    melodyTimer -= dt;
    if (melodyTimer <= 0) {
      melodyTimer = 0.34;
      const scale = [523, 587, 659, 784, 880, 784, 659, 587, 523, 587, 659, 880, 784, 659, 587, 523];
      tone(scale[melodyStep % scale.length], 0.3, 'triangle', 0.045);
      if (melodyStep % 4 === 0) tone(262, 0.5, 'sine', 0.05);
      melodyStep++;
    }
  }
}
