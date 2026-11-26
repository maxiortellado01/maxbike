export type MusicPresetId = 'ruta-libre' | 'cumbre' | 'sprint' | 'custom' | 'none';

export interface MusicPresetMeta {
  id: Exclude<MusicPresetId, 'custom'>;
  name: string;
  subtitle: string;
  bpm: number;
}

export const MUSIC_PRESETS: MusicPresetMeta[] = [
  {
    id: 'ruta-libre',
    name: 'Ruta Libre',
    subtitle: 'Ritmo rutero melódico',
    bpm: 116,
  },
  {
    id: 'cumbre',
    name: 'Cumbre Andina',
    subtitle: 'Ambiente épico de montaña',
    bpm: 94,
  },
  {
    id: 'sprint',
    name: 'Sprint Pelotón',
    subtitle: 'Energía rápida electrónica',
    bpm: 126,
  },
  {
    id: 'none',
    name: 'Sin música',
    subtitle: 'Solo video silencioso',
    bpm: 0,
  },
];

function midiToHz(midi: number): number {
  return 440 * Math.pow(2, (midi - 69) / 12);
}

interface PresetPattern {
  bpm: number;
  chords: number[][];
  bass: number[];
  arp: number[];
  kickSteps: number[];
  snareSteps: number[];
  hatSteps: number[];
  padWave: OscillatorType;
  arpWave: OscillatorType;
  padFilterHz: number;
}

const PATTERNS: Record<'ruta-libre' | 'cumbre' | 'sprint', PresetPattern> = {
  'ruta-libre': {
    bpm: 116,
    // Cmaj7 - Am7 - Fmaj7 - G6 uplifting road progression
    chords: [
      [60, 64, 67, 71],
      [57, 60, 64, 67],
      [53, 57, 60, 64],
      [55, 59, 62, 67],
    ],
    bass: [36, 33, 29, 31],
    arp: [0, 1, 2, 3, 2, 1, 3, 2],
    kickSteps: [0, 4, 8, 10, 12],
    snareSteps: [4, 12],
    hatSteps: [2, 6, 10, 14],
    padWave: 'triangle',
    arpWave: 'sine',
    padFilterHz: 1100,
  },
  cumbre: {
    bpm: 94,
    // Dmaj9 - Bm7 - Gmaj7 - Aadd9 cinematic mountain feel
    chords: [
      [62, 66, 69, 73],
      [59, 62, 66, 69],
      [55, 59, 62, 66],
      [57, 61, 64, 69],
    ],
    bass: [38, 35, 31, 33],
    arp: [0, 2, 3, 1, 2, 3, 2, 0],
    kickSteps: [0, 6, 8],
    snareSteps: [12],
    hatSteps: [4, 12],
    padWave: 'sine',
    arpWave: 'triangle',
    padFilterHz: 900,
  },
  sprint: {
    bpm: 126,
    // Em7 - Cmaj7 - G - D energetic synthwave peloton drive
    chords: [
      [64, 67, 71, 74],
      [60, 64, 67, 71],
      [55, 59, 62, 67],
      [57, 62, 66, 69],
    ],
    bass: [40, 36, 31, 38],
    arp: [0, 2, 1, 3, 2, 3, 1, 2],
    kickSteps: [0, 4, 8, 12],
    snareSteps: [4, 12],
    hatSteps: [0, 2, 4, 6, 8, 10, 12, 14],
    padWave: 'sawtooth',
    arpWave: 'triangle',
    padFilterHz: 1350,
  },
};

export async function decodeCustomAudioFile(file: File): Promise<AudioBuffer> {
  const Ctx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
  const ctx = new Ctx();
  try {
    const arrayBuffer = await file.arrayBuffer();
    const decoded = await ctx.decodeAudioData(arrayBuffer.slice(0));
    return decoded;
  } finally {
    await ctx.close().catch(() => undefined);
  }
}

export class RecapAudioSession {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private speakerGain: GainNode | null = null;
  private streamDest: MediaStreamAudioDestinationNode | null = null;
  private schedulerTimer: number | null = null;
  private customSource: AudioBufferSourceNode | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  private nextStepTime = 0;
  private currentStep = 0;
  private running = false;
  private muted = false;

  public start(options: {
    preset: MusicPresetId;
    customBuffer: AudioBuffer | null;
    totalDurationSec: number;
    muted?: boolean;
    captureStream?: boolean;
  }): MediaStream | null {
    this.stop();
    const { preset, customBuffer, totalDurationSec, muted = false, captureStream = false } = options;
    this.muted = muted;

    if (preset === 'none' || (preset === 'custom' && !customBuffer)) {
      return null;
    }

    const Ctx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    const ctx = new Ctx();
    if (ctx.state === 'suspended') {
      void ctx.resume().catch(() => undefined);
    }

    const masterGain = ctx.createGain();
    const speakerGain = ctx.createGain();

    const now = ctx.currentTime;
    masterGain.gain.setValueAtTime(0.0001, now);
    masterGain.gain.linearRampToValueAtTime(0.75, now + 0.65);

    const fadeOutStart = Math.max(now + 1.0, now + totalDurationSec - 1.8);
    masterGain.gain.setValueAtTime(0.75, fadeOutStart);
    masterGain.gain.linearRampToValueAtTime(0.0001, now + totalDurationSec + 0.1);

    speakerGain.gain.setValueAtTime(muted ? 0 : 1, now);

    masterGain.connect(speakerGain);
    speakerGain.connect(ctx.destination);

    let streamDest: MediaStreamAudioDestinationNode | null = null;
    if (captureStream && typeof ctx.createMediaStreamDestination === 'function') {
      streamDest = ctx.createMediaStreamDestination();
      masterGain.connect(streamDest);
    }

    this.ctx = ctx;
    this.masterGain = masterGain;
    this.speakerGain = speakerGain;
    this.streamDest = streamDest;
    this.running = true;

    if (preset === 'custom' && customBuffer) {
      const source = ctx.createBufferSource();
      source.buffer = customBuffer;
      source.loop = true;
      source.connect(masterGain);
      source.start(now);
      this.customSource = source;
    } else if (preset !== 'custom') {
      this.noiseBuffer = this.createNoiseBuffer(ctx);
      this.currentStep = 0;
      this.nextStepTime = now + 0.06;
      const pattern = PATTERNS[preset];
      this.scheduleAhead(pattern);
      this.schedulerTimer = window.setInterval(() => {
        if (this.running) this.scheduleAhead(pattern);
      }, 60);
    }

    return streamDest ? streamDest.stream : null;
  }

  public setMuted(muted: boolean): void {
    this.muted = muted;
    if (this.ctx && this.speakerGain) {
      this.speakerGain.gain.setTargetAtTime(muted ? 0 : 1, this.ctx.currentTime, 0.04);
    }
  }

  public isMuted(): boolean {
    return this.muted;
  }

  public stop(): void {
    this.running = false;
    if (this.schedulerTimer !== null) {
      window.clearInterval(this.schedulerTimer);
      this.schedulerTimer = null;
    }
    if (this.customSource) {
      try {
        this.customSource.stop();
        this.customSource.disconnect();
      } catch {
        // Already stopped
      }
      this.customSource = null;
    }
    if (this.ctx) {
      const ctxToClose = this.ctx;
      this.ctx = null;
      this.masterGain = null;
      this.speakerGain = null;
      this.streamDest = null;
      this.noiseBuffer = null;
      void ctxToClose.close().catch(() => undefined);
    }
  }

  private createNoiseBuffer(ctx: AudioContext): AudioBuffer {
    const length = Math.floor(ctx.sampleRate * 0.25);
    const buf = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < length; i++) {
      data[i] = Math.random() * 2 - 1;
    }
    return buf;
  }

  private scheduleAhead(pattern: PresetPattern): void {
    if (!this.ctx || !this.masterGain) return;
    const stepDur = 60 / pattern.bpm / 4; // 16th-note duration
    const lookahead = 0.22;

    while (this.nextStepTime < this.ctx.currentTime + lookahead) {
      this.playStep(pattern, this.currentStep, this.nextStepTime, stepDur);
      this.nextStepTime += stepDur;
      this.currentStep = (this.currentStep + 1) % 64;
    }
  }

  private playStep(pattern: PresetPattern, step: number, time: number, stepDur: number): void {
    if (!this.ctx || !this.masterGain) return;
    const barIndex = Math.floor(step / 16) % pattern.chords.length;
    const stepInBar = step % 16;
    const chord = pattern.chords[barIndex];
    const bassMidi = pattern.bass[barIndex];

    // Warm chord pad on downbeat of each bar
    if (stepInBar === 0) {
      this.triggerPad(chord, time, stepDur * 15.5, pattern.padWave, pattern.padFilterHz);
    }

    // Pumping bass note on beat 1 and syncopated beat 3
    if (stepInBar === 0 || stepInBar === 8 || (pattern.bpm >= 120 && stepInBar === 14)) {
      const dur = stepInBar === 14 ? stepDur * 1.8 : stepDur * 5.5;
      this.triggerBass(bassMidi + (stepInBar === 14 ? 12 : 0), time, dur);
    }

    // Melodic arpeggio every 8th note
    if (stepInBar % 2 === 0) {
      const arpSlot = pattern.arp[(stepInBar / 2) % pattern.arp.length];
      const noteMidi = chord[arpSlot % chord.length] + (stepInBar >= 8 ? 12 : 0);
      this.triggerArp(noteMidi, time, stepDur * 1.9, pattern.arpWave);
    }

    // Kick drum
    if (pattern.kickSteps.includes(stepInBar)) {
      this.triggerKick(time);
    }

    // Soft snare / clap
    if (pattern.snareSteps.includes(stepInBar)) {
      this.triggerSnare(time);
    }

    // Crisp hi-hat
    if (pattern.hatSteps.includes(stepInBar)) {
      this.triggerHat(time);
    }
  }

  private triggerPad(
    chord: number[],
    time: number,
    duration: number,
    wave: OscillatorType,
    filterHz: number
  ): void {
    if (!this.ctx || !this.masterGain) return;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(filterHz, time);

    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.0001, time);
    gain.gain.linearRampToValueAtTime(0.075, time + 0.18);
    gain.gain.setValueAtTime(0.065, time + duration * 0.72);
    gain.gain.exponentialRampToValueAtTime(0.0001, time + duration);

    filter.connect(gain);
    gain.connect(this.masterGain);

    for (const midi of chord) {
      const osc = this.ctx.createOscillator();
      osc.type = wave;
      osc.frequency.setValueAtTime(midiToHz(midi), time);
      osc.connect(filter);
      osc.start(time);
      osc.stop(time + duration + 0.05);
    }
  }

  private triggerBass(midi: number, time: number, duration: number): void {
    if (!this.ctx || !this.masterGain) return;
    const osc = this.ctx.createOscillator();
    const filter = this.ctx.createBiquadFilter();
    const gain = this.ctx.createGain();

    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(midiToHz(midi), time);

    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(420, time);
    filter.frequency.exponentialRampToValueAtTime(140, time + duration);

    gain.gain.setValueAtTime(0.0001, time);
    gain.gain.linearRampToValueAtTime(0.22, time + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0001, time + duration);

    osc.connect(filter);
    filter.connect(gain);
    gain.connect(this.masterGain);

    osc.start(time);
    osc.stop(time + duration + 0.05);
  }

  private triggerArp(midi: number, time: number, duration: number, wave: OscillatorType): void {
    if (!this.ctx || !this.masterGain) return;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();

    osc.type = wave;
    osc.frequency.setValueAtTime(midiToHz(midi), time);

    gain.gain.setValueAtTime(0.0001, time);
    gain.gain.linearRampToValueAtTime(0.09, time + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.0001, time + duration);

    osc.connect(gain);
    gain.connect(this.masterGain);

    osc.start(time);
    osc.stop(time + duration + 0.03);
  }

  private triggerKick(time: number): void {
    if (!this.ctx || !this.masterGain) return;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();

    osc.type = 'sine';
    osc.frequency.setValueAtTime(135, time);
    osc.frequency.exponentialRampToValueAtTime(42, time + 0.12);

    gain.gain.setValueAtTime(0.32, time);
    gain.gain.exponentialRampToValueAtTime(0.0001, time + 0.22);

    osc.connect(gain);
    gain.connect(this.masterGain);

    osc.start(time);
    osc.stop(time + 0.24);
  }

  private triggerSnare(time: number): void {
    if (!this.ctx || !this.masterGain || !this.noiseBuffer) return;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(1850, time);

    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.12, time);
    gain.gain.exponentialRampToValueAtTime(0.0001, time + 0.14);

    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.masterGain);

    src.start(time);
    src.stop(time + 0.16);
  }

  private triggerHat(time: number): void {
    if (!this.ctx || !this.masterGain || !this.noiseBuffer) return;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'highpass';
    filter.frequency.setValueAtTime(6800, time);

    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.05, time);
    gain.gain.exponentialRampToValueAtTime(0.0001, time + 0.055);

    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.masterGain);

    src.start(time);
    src.stop(time + 0.07);
  }
}
