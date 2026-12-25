// audio.js — everything you hear, synthesized live: the hum of the facility, the
// ventilation, a sad little elevator tune, drips, clanks, and things crying in the dark.
'use strict';

const NOTE = n => 440 * Math.pow(2, (n - 69) / 12);   // midi number -> Hz

// the Company's hold music: a sleepy minor tune, and how many beats each note lasts
const HOLD = [69, 72, 76, 74, 72, 71, 68, 71, 74, 72, 71, 69, 64, 65, 68, 69];
const HOLD_BEATS = [1, 1, 1, 0.5, 0.5, 1, 1, 1, 1, 0.5, 0.5, 1, 1, 1, 1, 2];

const MOODS = {
  // music box notes are midi numbers; detune and wobble are in cents; beat is in seconds.
  // jitter makes the timing stumble, skip makes it jump a note now and then, like a broken toy
  title:    { drone: 0.03, wind: 0.02, box: 0.04, notes: HOLD, beats: HOLD_BEATS, detune: -25, wobble: 20, beat: 0.5, jitter: 0.2, skip: 0.05, droneHz: 51.9 },
  facility: { drone: 0.04, wind: 0.035, box: 0, notes: HOLD, beats: HOLD_BEATS, detune: 0, wobble: 0, beat: 9, jitter: 0, skip: 0, droneHz: 49 },
  deep:     { drone: 0.06, wind: 0.025, box: 0.02, notes: HOLD.map(n => n - 12), beats: HOLD_BEATS, detune: -50, wobble: 50, beat: 0.9, jitter: 0.6, skip: 0.15, droneHz: 46.2 },
  silent:   { drone: 0, wind: 0.012, box: 0, notes: HOLD, beats: HOLD_BEATS, detune: 0, wobble: 0, beat: 9, jitter: 0, skip: 0, droneHz: 55 },
};

const Audio = {
  ac: null, master: null, mood: 'title', moodWanted: 'title', on: true,
  nextNote: 0, melodyI: 0,

  unlock() {
    if (!this.on) return;
    if (this.ac) { if (this.ac.state === 'suspended') this.ac.resume(); return; }
    try { this.ac = new (window.AudioContext || window.webkitAudioContext)(); } catch (e) { this.on = false; return; }
    const ac = this.ac;
    // a compressor at the end, so the jumpscare is loud but never painful
    const comp = ac.createDynamicsCompressor();
    comp.threshold.value = -14; comp.ratio.value = 8; comp.attack.value = 0.003; comp.release.value = 0.2;
    comp.connect(ac.destination);
    this.master = ac.createGain(); this.master.gain.value = 0.9; this.master.connect(comp);

    // noise buffer, shared by the air hum, clanks and footsteps
    const len = ac.sampleRate * 2;
    this.noise = ac.createBuffer(1, len, ac.sampleRate);
    const d = this.noise.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;

    // drone: two detuned saws through a slowly breathing low-pass filter
    this.droneGain = ac.createGain(); this.droneGain.gain.value = 0;
    this.droneFilter = ac.createBiquadFilter(); this.droneFilter.type = 'lowpass'; this.droneFilter.frequency.value = 260; this.droneFilter.Q.value = 6;
    this.droneOsc = [0, 0.6, -7].map(cents => {
      const o = ac.createOscillator(); o.type = 'sawtooth'; o.frequency.value = 55; o.detune.value = cents;
      o.connect(this.droneFilter); o.start(); return o;
    });
    const lfo = ac.createOscillator(); lfo.frequency.value = 0.07;
    const lfoAmt = ac.createGain(); lfoAmt.gain.value = 140;
    lfo.connect(lfoAmt).connect(this.droneFilter.frequency); lfo.start();
    this.droneFilter.connect(this.droneGain).connect(this.master);

    // the air conditioning: filtered noise that swells and fades
    const wind = ac.createBufferSource(); wind.buffer = this.noise; wind.loop = true;
    const wf = ac.createBiquadFilter(); wf.type = 'bandpass'; wf.frequency.value = 500; wf.Q.value = 0.7;
    this.windGain = ac.createGain(); this.windGain.gain.value = 0;
    const wlfo = ac.createOscillator(); wlfo.frequency.value = 0.11;
    const wlfoAmt = ac.createGain(); wlfoAmt.gain.value = 250;
    wlfo.connect(wlfoAmt).connect(wf.frequency); wlfo.start();
    wind.connect(wf).connect(this.windGain).connect(this.master); wind.start();

    // music box bus with a little echo
    this.boxGain = ac.createGain(); this.boxGain.gain.value = 0;
    const delay = ac.createDelay(); delay.delayTime.value = 0.33;
    const fb = ac.createGain(); fb.gain.value = 0.32;
    this.boxGain.connect(this.master);
    this.boxGain.connect(delay); delay.connect(fb).connect(delay); delay.connect(this.master);

    this.setMood(this.moodWanted, 0.1);
    this.nextNote = ac.currentTime + 1;
  },

  // go completely quiet whenever the game isn't on screen (app switched away, tab hidden, tablet locked)
  pause() { if (this.ac && this.ac.state === 'running') this.ac.suspend(); },
  resume() { if (this.ac && this.ac.state === 'suspended') this.ac.resume(); },

  setMood(name, seconds = 3) {
    this.moodWanted = name;
    if (!this.ac) return;
    const m = MOODS[name], t = this.ac.currentTime;
    if (name !== this.mood) { this.melodyI = 0; this.nextNote = Math.max(this.nextNote, t + 0.6); }
    this.mood = name;
    const ramp = (param, v) => { param.cancelScheduledValues(t); param.setValueAtTime(param.value, t); param.linearRampToValueAtTime(v, t + seconds); };
    ramp(this.droneGain.gain, m.drone);
    ramp(this.windGain.gain, m.wind);
    ramp(this.boxGain.gain, m.box);
    this.droneOsc.forEach(o => ramp(o.frequency, m.droneHz));
  },

  // called every frame: plays the next music box note when it's due
  update() {
    if (!this.ac) return;
    const t = this.ac.currentTime, m = MOODS[this.mood];
    if (t >= this.nextNote && m.box > 0) {
      const i = this.melodyI % m.notes.length, n = m.notes[i];
      this.boxNote(NOTE(n + 12), m.detune + (Math.random() - 0.5) * m.wobble, t + 0.02);
      if (Math.random() < 0.2) this.boxNote(NOTE(n), m.detune, t + 0.02, 0.5);
      this.melodyI += Math.random() < m.skip ? 2 : 1;
      let gap = m.beats[i] * m.beat * (1 + (Math.random() - 0.5) * m.jitter);
      if (i === m.notes.length - 1) gap += m.beat * 4;           // a rest before it starts over
      this.nextNote = t + gap;
    }
  },

  boxNote(freq, detune, when, vol = 1) {
    const ac = this.ac;
    const o = ac.createOscillator(), o2 = ac.createOscillator(), g = ac.createGain();
    o.type = 'triangle'; o.frequency.value = freq; o.detune.value = detune;
    o2.type = 'sine'; o2.frequency.value = freq * 4.02; o2.detune.value = detune;
    const g2 = ac.createGain(); g2.gain.value = 0.18;
    o2.connect(g2).connect(g);
    o.connect(g).connect(this.boxGain);
    g.gain.setValueAtTime(0.0001, when);
    g.gain.linearRampToValueAtTime(0.5 * vol, when + 0.005);
    g.gain.exponentialRampToValueAtTime(0.0001, when + 1.8);
    o.start(when); o2.start(when); o.stop(when + 1.9); o2.stop(when + 1.9);
  },

  // where a sound goes: straight out, or panned left/right while `this.pan` is set (-1 to 1)
  pan: 0,
  out() {
    if (!this.pan || !this.ac.createStereoPanner) return this.master;
    const sp = this.ac.createStereoPanner(); sp.pan.value = clamp(this.pan, -1, 1); sp.connect(this.master);
    return sp;
  },
  panned(pan, fn) { this.pan = pan; try { fn(); } finally { this.pan = 0; } },

  tone(freq, dur, type = 'sine', vol = 0.05, slide = 0, delay = 0) {
    if (!this.ac) return;
    const t = this.ac.currentTime + delay;
    const o = this.ac.createOscillator(), g = this.ac.createGain();
    o.type = type; o.frequency.setValueAtTime(freq, t);
    if (slide) o.frequency.linearRampToValueAtTime(Math.max(20, freq + slide), t + dur);
    g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g).connect(this.out());
    o.start(t); o.stop(t + dur + 0.05);
  },

  noiseHit(dur, freq, vol, delay = 0, type = 'lowpass') {
    if (!this.ac) return;
    const t = this.ac.currentTime + delay;
    const s = this.ac.createBufferSource(); s.buffer = this.noise;
    const f = this.ac.createBiquadFilter(); f.type = type; f.frequency.value = freq;
    const g = this.ac.createGain();
    g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    s.connect(f).connect(g).connect(this.out());
    s.start(t, Math.random()); s.stop(t + dur + 0.05);
  },

  step(alt, vol = 0.06) { this.noiseHit(0.05, alt ? 900 : 700, vol); },
  // wading through plastic balls
  rustle() { for (let i = 0; i < 3; i++) this.noiseHit(0.04, 2600 + Math.random() * 1500, 0.05, i * 0.03, 'bandpass'); },
  blip(pitch = 1) { this.tone(180 * pitch + Math.random() * 20, 0.035, 'square', 0.012); },
  select() { this.tone(520, 0.06, 'triangle', 0.05); this.tone(780, 0.08, 'triangle', 0.04, 0, 0.05); },
  creak() { this.tone(140, 0.7, 'sawtooth', 0.025, 90); this.noiseHit(0.5, 1800, 0.02, 0, 'bandpass'); },
  // a slow dissonant swell for "something is wrong" moments
  sting() {
    [0, 1, 6].forEach((semi, i) => this.tone(NOTE(45 + semi), 2.2, 'sawtooth', 0.025, -4, i * 0.05));
    this.tone(NOTE(81), 2.5, 'sine', 0.03, -20);
  },
  thud() { this.tone(60, 0.5, 'sine', 0.5, -30); this.noiseHit(0.3, 150, 0.4); },
  heartbeat(vol) {
    this.tone(58, 0.16, 'sine', vol, -18);
    this.tone(52, 0.18, 'sine', vol * 0.8, -16, 0.22);
  },
  squeak() { this.tone(1300, 0.09, 'square', 0.03, 700); this.tone(1750, 0.13, 'square', 0.025, -600, 0.1); },
  // Chompy's jaw snapping shut, twice
  clack() {
    for (let i = 0; i < 2; i++) {
      this.noiseHit(0.05, 2400, 0.3, i * 0.16, 'bandpass');
      this.tone(230, 0.07, 'square', 0.06, -80, i * 0.16);
    }
  },
  // the whirr of an animatronic head turning
  servo(vol = 0.03) { this.tone(420, 0.28, 'sawtooth', vol, 170); this.tone(650, 0.22, 'square', vol * 0.4, 130, 0.05); },
  bigStep(vol) { this.noiseHit(0.14, 180, vol); this.tone(62, 0.16, 'sine', vol * 0.9, -20); },
  roar() {
    this.tone(90, 1.0, 'sawtooth', 0.12, -30); this.tone(96, 1.0, 'sawtooth', 0.1, -28);
    this.noiseHit(0.9, 600, 0.3, 0, 'bandpass'); this.servo(0.05);
  },
  // the jumpscare
  scream() {
    for (let i = 0; i < 5; i++) this.tone(250 + i * 140 + Math.random() * 60, 1.1, 'sawtooth', 0.11, 300 + Math.random() * 400);
    this.noiseHit(1.2, 2800, 0.7, 0, 'highpass');
    this.noiseHit(0.6, 200, 0.9);
    this.tone(80, 0.8, 'square', 0.16, -40);
  },
  powerUp() {
    this.noiseHit(0.25, 400, 0.6); this.tone(45, 1.6, 'sawtooth', 0.06, 75); this.tone(110, 1.8, 'sine', 0.05, 0, 0.3);
    this.tone(880, 0.12, 'triangle', 0.04, 0, 1.2); this.tone(1320, 0.2, 'triangle', 0.04, 0, 1.32);
  },
  pickup() { [0, 4, 7, 12].forEach((s, i) => this.tone(NOTE(72 + s), 0.13, 'triangle', 0.05, 0, i * 0.07)); },
  buzz() { this.tone(110, 0.35, 'square', 0.05); this.tone(117, 0.35, 'square', 0.04); },
  beep(p = 1) { this.tone(880 * p, 0.06, 'square', 0.025); },
  click() { this.noiseHit(0.03, 3000, 0.25, 0, 'highpass'); this.tone(1200, 0.02, 'square', 0.02); },
  // ---- Night Shift sounds
  drip(vol = 0.04) { this.tone(1400 + Math.random() * 900, 0.08, 'sine', vol, -700); },
  clank(vol = 0.1) { this.noiseHit(0.2, 1800, vol, 0, 'bandpass'); this.tone(320 + Math.random() * 200, 0.4, 'triangle', vol * 0.4, -40); },
  // a muffled sob: a wobbling falling tone, twice
  cry(vol) {
    for (let i = 0; i < 2; i++) {
      const t = this.ac ? i * 0.45 : 0;
      this.tone(520 - i * 40, 0.4, 'sine', vol, -140, t);
      this.tone(780 - i * 60, 0.35, 'triangle', vol * 0.3, -200, t);
    }
  },
  // a sharp wet sniff and a hitched breath: it's seen you, and it's coming
  sniffle(vol = 0.05) {
    this.noiseHit(0.12, 2400, vol * 1.4, 0, 'bandpass'); this.noiseHit(0.1, 2800, vol * 1.2, 0.16, 'bandpass');
    this.tone(640, 0.25, 'sine', vol * 0.8, 160, 0.34); this.tone(420, 0.5, 'triangle', vol * 0.5, -120, 0.6);
  },
  // its scream when the light hits it
  shriek() { this.tone(900, 0.6, 'sawtooth', 0.05, 900); this.tone(1240, 0.5, 'square', 0.025, 700, 0.05); this.noiseHit(0.5, 3200, 0.12, 0, 'highpass'); },
  crash() { this.noiseHit(0.9, 500, 0.8); this.noiseHit(0.5, 2600, 0.3, 0.05, 'bandpass'); this.tone(55, 0.8, 'sine', 0.5, -25); for (let i = 0; i < 5; i++) this.noiseHit(0.08, 1500 + i * 300, 0.12, 0.15 + i * 0.07, 'bandpass'); },
  ding() { this.tone(NOTE(84), 1.2, 'sine', 0.08); this.tone(NOTE(79), 1.4, 'sine', 0.07, 0, 0.35); },
  chime() { [72, 76, 79].forEach((n, i) => this.tone(NOTE(n), 0.5, 'triangle', 0.05, 0, i * 0.18)); },
  creakFloor() { this.tone(110 + Math.random() * 40, 0.5, 'sawtooth', 0.03, 60); this.noiseHit(0.3, 900, 0.05, 0, 'bandpass'); },
  install() { this.click(); this.tone(200, 0.25, 'square', 0.04, 300, 0.05); this.clank(0.08); },
  chain() { for (let i = 0; i < 4; i++) { this.noiseHit(0.08, 3500, 0.12, i * 0.09, 'bandpass'); this.tone(2400 + Math.random() * 800, 0.05, 'triangle', 0.02, 0, i * 0.09); } },
};
