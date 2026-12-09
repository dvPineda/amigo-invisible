// Soft music-box carols made with the Web Audio API: no audio files, no licences.
// All three melodies are traditional and in the public domain.
// Browsers only allow sound after a tap, so start() must run from a user gesture.

const STEPS = { C: -9, D: -7, E: -5, F: -4, G: -2, A: 0, B: 2 };

// "Note:beats" (default 1 beat). Octave 4 is middle C.
export const SONGS = [
  { name: 'Noche de paz', bpm: 84, notes:
    'G4:1.5 A4:.5 G4 E4:3 G4:1.5 A4:.5 G4 E4:3 D5:2 D5 B4:3 C5:2 C5 G4:3 ' +
    'A4:2 A4 C5:1.5 B4:.5 A4 G4:1.5 A4:.5 G4 E4:3 A4:2 A4 C5:1.5 B4:.5 A4 G4:1.5 A4:.5 G4 E4:3 ' +
    'D5:2 D5 F5:1.5 D5:.5 B4 C5:3 E5:3 C5 G4 E4 G4:1.5 F4:.5 D4 C4:6' },
  { name: 'Navidad, Navidad', bpm: 168, notes:
    'E5 E5 E5:2 E5 E5 E5:2 E5 G5 C5:1.5 D5:.5 E5:4 F5 F5 F5:1.5 F5:.5 F5 E5 E5 E5:.5 E5:.5 E5 D5 D5 E5 D5:2 G5:2 ' +
    'E5 E5 E5:2 E5 E5 E5:2 E5 G5 C5:1.5 D5:.5 E5:4 F5 F5 F5:1.5 F5:.5 F5 E5 E5 E5:.5 E5:.5 G5 G5 F5 D5 C5:4' },
  { name: 'Deck the Halls', bpm: 132, notes:
    'G5:1.5 F5:.5 E5 D5 C5 D5 E5 C5 D5:.5 E5:.5 F5:.5 D5:.5 E5:1.5 D5:.5 C5 B4 C5:2 ' +
    'G5:1.5 F5:.5 E5 D5 C5 D5 E5 C5 D5:.5 E5:.5 F5:.5 D5:.5 E5:1.5 D5:.5 C5 B4 C5:2 ' +
    'D5:1.5 E5:.5 F5 D5 E5:1.5 F5:.5 G5 D5 E5:.5 F#5:.5 G5 A5:.5 B5:.5 C6 B5 A5 G5:2 ' +
    'G5:1.5 F5:.5 E5 D5 C5 D5 E5 C5 A5:.5 A5:.5 A5:.5 A5:.5 G5:1.5 F5:.5 E5 D5 C5:2' },
].map((s) => ({ ...s, notes: s.notes.trim().split(/\s+/).map(parseNote) }));

export function parseNote(token) {
  const [name, beats = '1'] = token.split(':');
  const m = name.match(/^([A-G])([#b]?)(\d)$/);
  if (!m) throw new Error(`bad note ${token}`);
  const semis = STEPS[m[1]] + (m[2] === '#' ? 1 : m[2] === 'b' ? -1 : 0) + (m[3] - 4) * 12;
  return [440 * 2 ** (semis / 12), Number(beats)];
}

const VOLUME = 0.16;
let ctx, master, timer;
let on = false, gen = 0, song = 0, idx = 0, next = 0;

function setup() {
  ctx = new AudioContext();
  master = ctx.createGain();
  master.gain.value = 0;
  // A little echo makes it sound like a room, not a phone beep.
  const delay = ctx.createDelay();
  delay.delayTime.value = 0.28;
  const feedback = ctx.createGain();
  feedback.gain.value = 0.25;
  const wet = ctx.createGain();
  wet.gain.value = 0.3;
  master.connect(ctx.destination);
  master.connect(delay).connect(feedback).connect(delay);
  delay.connect(wet).connect(ctx.destination);
  // Pause with the tab so notes don't bunch up when it comes back.
  document.addEventListener('visibilitychange', () => {
    if (on) document.hidden ? ctx.suspend() : ctx.resume();
  });
}

function pluck(freq, t, dur) {
  const env = ctx.createGain();
  const end = t + Math.max(0.7, dur * 1.4);
  env.gain.setValueAtTime(0, t);
  env.gain.linearRampToValueAtTime(0.5, t + 0.008);
  env.gain.exponentialRampToValueAtTime(0.001, end);
  env.connect(master);
  for (const [mult, level] of [[1, 1], [2, 0.25], [4, 0.08]]) {  // bell-ish partials
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.frequency.value = freq * mult;
    g.gain.value = level;
    osc.connect(g).connect(env);
    osc.start(t);
    osc.stop(end + 0.05);
  }
}

function tick() {
  if (next < ctx.currentTime) next = ctx.currentTime + 0.05;
  while (next < ctx.currentTime + 0.4) {
    const s = SONGS[song];
    const [freq, beats] = s.notes[idx];
    const dur = (beats * 60) / s.bpm;
    pluck(freq, next, dur);
    next += dur;
    if (++idx >= s.notes.length) {
      idx = 0;
      song = (song + 1) % SONGS.length;
      next += 1.8;  // breath between carols
    }
  }
}

export function start() {
  if (on) return;
  on = true;
  gen++;
  if (!ctx) setup();
  ctx.resume();
  master.gain.cancelScheduledValues(ctx.currentTime);
  master.gain.setTargetAtTime(VOLUME, ctx.currentTime, 0.15);
  tick();
  timer = setInterval(tick, 100);
}

export function stop() {
  if (!on) return;
  on = false;
  clearInterval(timer);
  master.gain.cancelScheduledValues(ctx.currentTime);
  master.gain.setTargetAtTime(0, ctx.currentTime, 0.08);
  const g = ++gen;
  setTimeout(() => { if (g === gen) ctx.suspend(); }, 500);
}
