// Sound, built entirely with the Web Audio API: a filtered-noise crowd that murmurs and swells, a
// thump when the ball is struck, a referee's whistle and the roar that greets a goal. The audio
// context is created on the first key press or click, as browsers require, and nothing is loaded.

import { mulberry32 } from './math.js';

export function createAudio() {
  let context = null;
  let master = null;
  let crowdGain = null;
  let crowdFilter = null;
  let noiseBuffer = null;
  let started = false;

  function makeNoise() {
    const rate = context.sampleRate;
    const buffer = context.createBuffer(1, rate * 2, rate);
    const data = buffer.getChannelData(0);
    const random = mulberry32(0x5eed1234);
    for (let i = 0; i < data.length; i += 1) data[i] = random() * 2 - 1;
    return buffer;
  }

  /** Called from a real user gesture: builds the graph and starts the ambience. */
  function unlock() {
    if (started) {
      if (context && context.state === 'suspended') context.resume().catch(() => {});
      return;
    }
    const Ctor = window.AudioContext || window.webkitAudioContext;
    if (!Ctor) return;
    try {
      context = new Ctor();
    } catch {
      return;
    }
    started = true;
    master = context.createGain();
    master.gain.value = 0.75;
    master.connect(context.destination);

    noiseBuffer = makeNoise();

    // crowd: looping noise, band-limited, with a very slow swell
    const crowd = context.createBufferSource();
    crowd.buffer = noiseBuffer;
    crowd.loop = true;
    crowdFilter = context.createBiquadFilter();
    crowdFilter.type = 'bandpass';
    crowdFilter.frequency.value = 620;
    crowdFilter.Q.value = 0.65;
    crowdGain = context.createGain();
    crowdGain.gain.value = 0.035;
    crowd.connect(crowdFilter);
    crowdFilter.connect(crowdGain);
    crowdGain.connect(master);
    crowd.start();

    const lfo = context.createOscillator();
    lfo.frequency.value = 0.09;
    const lfoGain = context.createGain();
    lfoGain.gain.value = 0.01;
    lfo.connect(lfoGain);
    lfoGain.connect(crowdGain.gain);
    lfo.start();

    if (context.state === 'suspended') context.resume().catch(() => {});
  }

  function now() {
    return context ? context.currentTime : 0;
  }

  function noiseBurst(length, gain, frequency, type = 'bandpass') {
    if (!context || !noiseBuffer) return;
    const source = context.createBufferSource();
    source.buffer = noiseBuffer;
    source.loop = true;
    const filter = context.createBiquadFilter();
    filter.type = type;
    filter.frequency.value = frequency;
    filter.Q.value = 0.9;
    const envelope = context.createGain();
    const t = now();
    envelope.gain.setValueAtTime(0.0001, t);
    envelope.gain.exponentialRampToValueAtTime(Math.max(0.0002, gain), t + 0.012);
    envelope.gain.exponentialRampToValueAtTime(0.0001, t + length);
    source.connect(filter);
    filter.connect(envelope);
    envelope.connect(master);
    source.start(t, Math.random() * 0.5);
    source.stop(t + length + 0.05);
  }

  /** The thump of a boot on the ball: a fast falling sine plus a tick of noise. */
  function kick(strength = 0.7) {
    if (!context) return;
    const level = Math.max(0.05, Math.min(1, strength));
    const t = now();
    const osc = context.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(165, t);
    osc.frequency.exponentialRampToValueAtTime(54, t + 0.11);
    const envelope = context.createGain();
    envelope.gain.setValueAtTime(0.0001, t);
    envelope.gain.exponentialRampToValueAtTime(0.22 * level, t + 0.006);
    envelope.gain.exponentialRampToValueAtTime(0.0001, t + 0.13);
    osc.connect(envelope);
    envelope.connect(master);
    osc.start(t);
    osc.stop(t + 0.16);
    noiseBurst(0.06, 0.05 * level, 1800);
  }

  /** The referee: one short peep, or two for the end of a half. */
  function whistle(peeps = 1) {
    if (!context) return;
    const t = now();
    for (let i = 0; i < peeps; i += 1) {
      const start = t + i * 0.18;
      const osc = context.createOscillator();
      osc.type = 'square';
      osc.frequency.setValueAtTime(2050, start);
      const vibrato = context.createOscillator();
      vibrato.frequency.value = 32;
      const vibratoGain = context.createGain();
      vibratoGain.gain.value = 45;
      vibrato.connect(vibratoGain);
      vibratoGain.connect(osc.frequency);
      const envelope = context.createGain();
      envelope.gain.setValueAtTime(0.0001, start);
      envelope.gain.exponentialRampToValueAtTime(0.075, start + 0.015);
      envelope.gain.exponentialRampToValueAtTime(0.0001, start + 0.14);
      osc.connect(envelope);
      envelope.connect(master);
      osc.start(start);
      osc.stop(start + 0.16);
      vibrato.start(start);
      vibrato.stop(start + 0.16);
    }
  }

  /** A goal: the crowd jumps, then settles back into its murmur. */
  function goalRoar() {
    if (!context) return;
    const t = now();
    crowdGain.gain.cancelScheduledValues(t);
    crowdGain.gain.setValueAtTime(crowdGain.gain.value, t);
    crowdGain.gain.linearRampToValueAtTime(0.19, t + 0.35);
    crowdGain.gain.linearRampToValueAtTime(0.055, t + 4.2);
    crowdFilter.frequency.cancelScheduledValues(t);
    crowdFilter.frequency.setValueAtTime(620, t);
    crowdFilter.frequency.linearRampToValueAtTime(1100, t + 0.4);
    crowdFilter.frequency.linearRampToValueAtTime(640, t + 4.4);
    noiseBurst(2.6, 0.09, 900, 'highpass');
    noiseBurst(1.8, 0.06, 1600);
    whistle(1);
  }

  /** The ambience follows the stands: quiet during play, loud in a celebration. */
  function setCrowd(level) {
    if (!context) return;
    const target = 0.03 + Math.max(0, Math.min(1, level)) * 0.075;
    crowdGain.gain.setTargetAtTime(target, now(), 0.35);
  }

  function isRunning() {
    return Boolean(context);
  }

  return { unlock, kick, whistle, goalRoar, setCrowd, isRunning };
}
