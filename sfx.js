// Sound effects synthesized with the Web Audio API (no audio files). Every effect is
// triggered by a tap or follows one, which is what lets browsers play sound.
// Phones in silent mode stay silent (iOS mutes Web Audio with the switch).

let ctx = null;
let out = null;
let noiseBuf = null;

function audio() {
  if (!ctx) {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    ctx = new AC();
    out = ctx.createGain();
    out.gain.value = 0.35;
    out.connect(ctx.destination);
  }
  if (ctx.state === 'suspended') ctx.resume();
  return ctx;
}

function noise() {
  if (!noiseBuf) {
    noiseBuf = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
    const d = noiseBuf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  }
  const s = ctx.createBufferSource();
  s.buffer = noiseBuf;
  return s;
}

// A pitched note with a quick attack and exponential decay; `to` glides the pitch.
function tone(freq, t, dur, { type = 'sine', gain = 0.2, to = null } = {}) {
  const o = ctx.createOscillator();
  const g = ctx.createGain();
  o.type = type;
  o.frequency.setValueAtTime(freq, t);
  if (to) o.frequency.exponentialRampToValueAtTime(to, t + dur);
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(gain, t + 0.008);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g).connect(out);
  o.start(t);
  o.stop(t + dur + 0.02);
}

// A filtered noise burst: snare, cymbal, card click.
function hit(t, dur, { freq = 3000, type = 'highpass', gain = 0.3, q = 0.7 } = {}) {
  const s = noise();
  const f = ctx.createBiquadFilter();
  const g = ctx.createGain();
  f.type = type;
  f.frequency.value = freq;
  f.Q.value = q;
  g.gain.setValueAtTime(gain, t);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  s.connect(f).connect(g).connect(out);
  s.start(t, Math.random() * 0.5);
  s.stop(t + dur + 0.02);
}

const CHIMES = [1046.5, 1174.7, 1318.5, 1568, 1760, 2093, 2349.3, 2637];  // C major pentatonic, high

// Wand act 1: random soft chimes for `seconds`.
export function twinkle(seconds) {
  if (!audio()) return;
  const t0 = ctx.currentTime;
  for (let t = 0; t < seconds; t += 0.14 + Math.random() * 0.14) {
    tone(CHIMES[Math.floor(Math.random() * CHIMES.length)], t0 + t, 0.6, { gain: 0.13 });
  }
}

// Wand act 2: one rising "zip" per name flying into the wand.
export function zips(count, step) {
  if (!audio()) return;
  const t0 = ctx.currentTime;
  for (let i = 0; i < count; i++) {
    tone(500 + i * 25, t0 + i * step + 0.5, 0.16, { type: 'triangle', to: 1600 + i * 40, gain: 0.13 });
  }
}

// Wand act 3: a bell chord, a sparkle of noise and a soft boom.
export function abracadabra() {
  if (!audio()) return;
  const t = ctx.currentTime;
  [1046.5, 1318.5, 1568, 2093, 2637].forEach((f, i) => tone(f, t + i * 0.05, 1.6, { gain: 0.08 }));
  hit(t, 0.9, { freq: 6000, gain: 0.12 });
  tone(90, t, 0.6, { to: 40, gain: 0.3 });
}

// Gifts: a "plink" + soft thud as each one lands (first after `first` s, then every `step` s).
export function drops(count, first, step) {
  if (!audio()) return;
  const t0 = ctx.currentTime + first;
  const notes = [784, 880, 988, 1175, 1319];
  for (let i = 0; i < count; i++) {
    tone(notes[i % notes.length], t0 + i * step, 0.4, { type: 'triangle', gain: 0.14 });
    tone(140, t0 + i * step, 0.18, { to: 60, gain: 0.15 });
  }
}

// Gifts shuffle: a deck riffle, many tiny clicks that speed up then slow down.
export function riffle(seconds = 0.6) {
  if (!audio()) return;
  const t0 = ctx.currentTime;
  for (let t = 0; t < seconds;) {
    const mid = 1 - Math.abs(t / seconds - 0.5) * 2;  // 0 at the edges, 1 in the middle
    hit(t0 + t, 0.02, { freq: 2500 + Math.random() * 3000, type: 'bandpass', q: 1.4, gain: 0.2 + 0.3 * mid });
    t += 0.045 - 0.025 * mid + Math.random() * 0.01;
  }
}

// Reveal: a snare drumroll that grows until stop() is called.
export function drumroll() {
  if (!audio()) return { stop() {} };
  let level = 0.05;
  let next = ctx.currentTime + 0.05;
  let n = 0;
  const schedule = () => {
    while (next < ctx.currentTime + 0.2) {
      const accent = n++ % 2 ? 0.75 : 1;  // left/right sticks
      hit(next, 0.07, { freq: 1800, gain: level * accent });
      tone(190, next, 0.05, { to: 130, gain: level * 0.4 * accent });
      level = Math.min(0.32, level * 1.025);
      next += 0.05;
    }
  };
  schedule();
  const timer = setInterval(schedule, 50);
  return { stop() { clearInterval(timer); } };
}

// Reveal: "ta-da!" with a bass drum and a cymbal crash.
export function tada() {
  if (!audio()) return;
  const t = ctx.currentTime;
  tone(110, t, 0.5, { to: 45, gain: 0.45 });
  hit(t, 1.8, { freq: 4500, gain: 0.25 });
  [523.25, 659.25, 783.99].forEach((f) => {
    tone(f, t, 0.12, { type: 'sawtooth', gain: 0.04 });
    tone(f * 2, t + 0.16, 1.1, { type: 'triangle', gain: 0.07 });
  });
}
