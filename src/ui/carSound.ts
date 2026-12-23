/**
 * The red SUV's own sound, synthesised from its live speed: an engine that revs and changes
 * gear, air drawn in under throttle, and tyres on the road.
 *
 * The engine note is built from many harmonics of the firing rate so that small phone and
 * laptop speakers, which cannot play the lowest ones, still carry it.
 */

/** Speed (0–1 of top speed) at which each gear tops out. */
const GEARS = [0.34, 0.68, 1.08];
const IDLE = 950;
const REDLINE = 3300;

/** Engine speed for a road speed: climbs through each gear and drops at the change. */
export function engineRpm(speed: number) {
  const g = Math.max(0, GEARS.findIndex((top) => speed <= top));
  const k = speed / GEARS[g];
  return Math.max(IDLE, REDLINE * (g === 0 ? 0.3 + 0.7 * k : k));
}

function engineWave(ctx: BaseAudioContext) {
  // Harmonics of one engine cycle; a four-cylinder fires four times per cycle.
  const n = 64;
  const real = new Float32Array(n);
  const imag = new Float32Array(n);
  for (let h = 1; h < n; h++) {
    const firing = h % 4 === 0 ? 1 : h % 2 === 0 ? 0.3 : 0.1;
    const amp = firing / Math.pow(Math.max(1, h / 4), 0.75);
    const phase = h * h * 0.7; // spread the phases so it purrs instead of clicking
    real[h] = amp * Math.cos(phase);
    imag[h] = amp * Math.sin(phase);
  }
  return ctx.createPeriodicWave(real, imag);
}

export interface CarSound {
  /** speed 0–1 of top speed; throttle −1 (braking) to 1 (pulling away). */
  update(speed: number, throttle: number, at?: number): void;
  /** Engine off: a short run-down to silence. */
  off(): void;
}

export function createCarSound(ctx: BaseAudioContext, out: AudioNode, pink: AudioBuffer): CarSound {
  const bus = ctx.createGain();
  bus.gain.value = 0;
  bus.connect(out);

  // Engine: two slightly detuned oscillators through an exhaust-like filter pair.
  const tone = ctx.createBiquadFilter();
  tone.type = 'lowpass';
  tone.Q.value = 0.8;
  tone.frequency.value = 600;
  const body = ctx.createBiquadFilter();
  body.type = 'peaking';
  body.frequency.value = 260;
  body.Q.value = 0.9;
  body.gain.value = 5;
  const engine = ctx.createGain();
  engine.gain.value = 0.2;
  tone.connect(body).connect(engine).connect(bus);
  const wave = engineWave(ctx);
  const oscs = [0, 7].map((detune) => {
    const o = ctx.createOscillator();
    o.setPeriodicWave(wave);
    o.frequency.value = IDLE / 120;
    o.detune.value = detune;
    o.connect(tone);
    o.start();
    return o;
  });

  const noise = (offset: number) => {
    const s = ctx.createBufferSource();
    s.buffer = pink;
    s.loop = true;
    s.start(0, offset);
    return s;
  };
  const intakeBp = ctx.createBiquadFilter();
  intakeBp.type = 'bandpass';
  intakeBp.Q.value = 0.9;
  intakeBp.frequency.value = 500;
  const intake = ctx.createGain();
  intake.gain.value = 0;
  noise(0.4).connect(intakeBp).connect(intake).connect(bus);

  const tyreBp = ctx.createBiquadFilter();
  tyreBp.type = 'bandpass';
  tyreBp.Q.value = 0.6;
  tyreBp.frequency.value = 500;
  const tyres = ctx.createGain();
  tyres.gain.value = 0;
  noise(2.1).connect(tyreBp).connect(tyres).connect(bus);

  return {
    update(speed, throttle, at = ctx.currentTime) {
      const rpm = engineRpm(speed);
      const pull = Math.max(0, throttle);
      const set = (p: AudioParam, v: number, tau = 0.07) => p.setTargetAtTime(v, at, tau);
      for (const o of oscs) set(o.frequency, rpm / 120);
      set(tone.frequency, 450 + (rpm / REDLINE) * 700 + pull * 900, 0.1);
      set(engine.gain, 0.16 + pull * 0.12 + (rpm / REDLINE) * 0.05, 0.1);
      set(intakeBp.frequency, 350 + (rpm / REDLINE) * 500);
      set(intake.gain, pull * 0.35, 0.12);
      set(tyreBp.frequency, 350 + speed * 650);
      set(tyres.gain, Math.pow(speed, 1.4) * 0.7, 0.12);
      set(bus.gain, 1, 0.12);
    },
    off() {
      const t = ctx.currentTime;
      for (const o of oscs) o.frequency.setTargetAtTime(IDLE / 240, t + 0.35, 0.2);
      tyres.gain.setTargetAtTime(0, t, 0.1);
      intake.gain.setTargetAtTime(0, t, 0.1);
      bus.gain.setTargetAtTime(0, t + 0.25, 0.22);
    },
  };
}
