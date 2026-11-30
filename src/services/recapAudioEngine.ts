export type MusicPresetId =
  | 'lofi-sunset'
  | 'summer-house'
  | 'indie-folk'
  | 'afro-groove'
  | 'epic-cinema'
  | 'synthwave'
  | 'urban-beat'
  | 'sprint'
  | 'custom'
  | 'none';

export type BuiltinMusicPresetId = Exclude<MusicPresetId, 'custom' | 'none'>;

export interface MusicPresetMeta {
  id: Exclude<MusicPresetId, 'custom'>;
  name: string;
  subtitle: string;
  mood: string;
  bpm: number;
}

export const MUSIC_PRESETS: MusicPresetMeta[] = [
  {
    id: 'summer-house',
    name: 'House Verano',
    subtitle: 'Piano tropical y ritmo alegre',
    mood: 'Relive',
    bpm: 122,
  },
  {
    id: 'lofi-sunset',
    name: 'Atardecer Lo-Fi',
    subtitle: 'Piano eléctrico cálido y chill',
    mood: 'Relax',
    bpm: 84,
  },
  {
    id: 'indie-folk',
    name: 'Guitarra Rutera',
    subtitle: 'Acústica viajera y melodía orgánica',
    mood: 'Aventura',
    bpm: 108,
  },
  {
    id: 'afro-groove',
    name: 'Groove Solar',
    subtitle: 'Marimba, percusión y buena vibra',
    mood: 'Gravel',
    bpm: 112,
  },
  {
    id: 'epic-cinema',
    name: 'Cumbre Épica',
    subtitle: 'Cuerdas amplias y piano de montaña',
    mood: 'Épico',
    bpm: 96,
  },
  {
    id: 'synthwave',
    name: 'Synthwave Nocturno',
    subtitle: 'Retro ochentoso y bajo pulsante',
    mood: 'Nocturno',
    bpm: 114,
  },
  {
    id: 'urban-beat',
    name: 'Urbano / Trap',
    subtitle: '808 profundo y hi-hats modernos',
    mood: 'Reels',
    bpm: 130,
  },
  {
    id: 'sprint',
    name: 'Sprint Electrónico',
    subtitle: 'Energía rápida para pelotón',
    mood: 'Intenso',
    bpm: 128,
  },
  {
    id: 'none',
    name: 'Sin música',
    subtitle: 'Solo video silencioso',
    mood: 'Mute',
    bpm: 0,
  },
];

function midiToHz(midi: number): number {
  return 440 * Math.pow(2, (midi - 69) / 12);
}

type ChordStyle = 'rhodes' | 'house-piano' | 'acoustic-strum' | 'cinema-strings' | 'analog-pad' | 'kalimba';
type LeadStyle = 'warm-bell' | 'marimba' | 'acoustic-pluck' | 'soft-lead' | 'glass-bell' | 'synth-pluck';
type BassStyle = 'sub-warm' | 'house-bounce' | 'upright' | '808-glide' | 'retro-octave';
type DrumStyle = 'lofi' | 'house' | 'organic' | 'afro' | 'cinema' | 'synthwave' | 'trap' | 'electro';

interface MusicalTrackPattern {
  bpm: number;
  swing: number; // 0..0.18 sixteenth swing amount
  chords: number[][]; // 4 bars of MIDI notes
  chordTriggerSteps: number[]; // which 16th steps in a bar trigger chords
  chordStyle: ChordStyle;
  bass: number[]; // 4 bars root bass MIDI
  bassPattern: Array<{ step: number; offset: number; durSteps: number }>;
  bassStyle: BassStyle;
  // 4 bars x 16 steps melody: null = rest, number = MIDI note
  melody: Array<Array<number | null>>;
  leadStyle: LeadStyle;
  kickSteps: number[];
  snareSteps: number[];
  hatSteps: number[];
  openHatSteps: number[];
  percSteps: number[];
  drumStyle: DrumStyle;
  reverbMix: number;
  vinylCrackle?: boolean;
}

const TRACK_PATTERNS: Record<BuiltinMusicPresetId, MusicalTrackPattern> = {
  'summer-house': {
    bpm: 122,
    swing: 0.04,
    // Fmaj7 - G6 - Em7 - Am7 uplifting sunlit tropical house
    chords: [
      [53, 57, 60, 64, 67],
      [55, 59, 62, 64, 67],
      [52, 55, 59, 62, 67],
      [57, 60, 64, 67, 72],
    ],
    chordTriggerSteps: [0, 3, 6, 10, 14],
    chordStyle: 'house-piano',
    bass: [41, 43, 40, 45],
    bassPattern: [
      { step: 0, offset: 0, durSteps: 2.5 },
      { step: 6, offset: 0, durSteps: 2 },
      { step: 10, offset: 7, durSteps: 2 },
      { step: 14, offset: 12, durSteps: 1.5 },
    ],
    bassStyle: 'house-bounce',
    melody: [
      [76, null, 72, null, null, 74, 76, null, 79, null, null, 76, 74, null, 72, null],
      [74, null, null, 76, 74, null, 71, null, 74, null, 76, null, 79, null, 76, null],
      [76, null, 79, null, 83, null, 79, null, 76, null, 74, null, 71, null, null, null],
      [72, null, 76, null, 79, null, 76, 74, 72, null, null, 74, 76, null, null, null],
    ],
    leadStyle: 'marimba',
    kickSteps: [0, 4, 8, 12],
    snareSteps: [4, 12],
    hatSteps: [2, 6, 10, 14],
    openHatSteps: [2, 10],
    percSteps: [3, 7, 11, 15],
    drumStyle: 'house',
    reverbMix: 0.32,
  },

  'lofi-sunset': {
    bpm: 84,
    swing: 0.14,
    // Dm9 - G13 - Cmaj9 - A7b9 warm jazz-hop sunset chords
    chords: [
      [50, 53, 57, 60, 64],
      [55, 59, 62, 64, 69],
      [48, 52, 55, 59, 62],
      [45, 52, 55, 57, 61],
    ],
    chordTriggerSteps: [0, 10],
    chordStyle: 'rhodes',
    bass: [38, 43, 36, 33],
    bassPattern: [
      { step: 0, offset: 0, durSteps: 6 },
      { step: 7, offset: 0, durSteps: 2.5 },
      { step: 10, offset: 7, durSteps: 4.5 },
    ],
    bassStyle: 'sub-warm',
    melody: [
      [null, null, 76, null, 74, null, 72, null, 69, null, null, 72, 74, null, null, null],
      [null, null, 74, null, 76, null, 79, null, 76, null, 74, null, 71, null, null, null],
      [72, null, null, 74, 76, null, 79, null, 76, null, 72, null, 67, null, null, null],
      [null, null, 69, null, 72, null, 76, null, 73, null, null, 72, 69, null, null, null],
    ],
    leadStyle: 'warm-bell',
    kickSteps: [0, 7, 10],
    snareSteps: [4, 12],
    hatSteps: [0, 2, 4, 6, 8, 10, 12, 14],
    openHatSteps: [14],
    percSteps: [6, 15],
    drumStyle: 'lofi',
    reverbMix: 0.42,
    vinylCrackle: true,
  },

  'indie-folk': {
    bpm: 108,
    swing: 0.06,
    // G - D/F# - Em7 - Cadd9 sunny acoustic road trip
    chords: [
      [55, 59, 62, 67, 71],
      [54, 57, 62, 66, 69],
      [52, 55, 59, 62, 67],
      [48, 52, 55, 62, 67],
    ],
    chordTriggerSteps: [0, 3, 6, 8, 11, 14],
    chordStyle: 'acoustic-strum',
    bass: [43, 42, 40, 36],
    bassPattern: [
      { step: 0, offset: 0, durSteps: 5.5 },
      { step: 6, offset: 0, durSteps: 2 },
      { step: 8, offset: 7, durSteps: 5.5 },
      { step: 14, offset: 5, durSteps: 2 },
    ],
    bassStyle: 'upright',
    melody: [
      [71, null, 74, null, 76, null, 74, 71, 67, null, null, 71, 74, null, null, null],
      [74, null, 78, null, 76, null, 74, null, 71, null, 69, null, null, null, 71, null],
      [71, null, 74, null, 79, null, 76, null, 74, null, 71, null, 67, null, null, null],
      [72, null, 74, null, 76, null, 74, 72, 71, null, 67, null, null, null, null, null],
    ],
    leadStyle: 'acoustic-pluck',
    kickSteps: [0, 6, 8, 14],
    snareSteps: [4, 12],
    hatSteps: [0, 2, 4, 6, 8, 10, 12, 14],
    openHatSteps: [],
    percSteps: [2, 5, 10, 13],
    drumStyle: 'organic',
    reverbMix: 0.34,
  },

  'afro-groove': {
    bpm: 112,
    swing: 0.08,
    // Am7 - Fmaj7 - Cmaj7 - G6 rhythmic sunlit groove
    chords: [
      [57, 60, 64, 67],
      [53, 57, 60, 64],
      [60, 64, 67, 71],
      [55, 59, 62, 67],
    ],
    chordTriggerSteps: [0, 3, 6, 10, 12],
    chordStyle: 'kalimba',
    bass: [45, 41, 36, 43],
    bassPattern: [
      { step: 0, offset: 0, durSteps: 3 },
      { step: 6, offset: 0, durSteps: 2.5 },
      { step: 10, offset: 7, durSteps: 2 },
      { step: 13, offset: 0, durSteps: 2.5 },
    ],
    bassStyle: 'house-bounce',
    melody: [
      [72, null, 76, 72, null, 79, null, 76, null, 72, 74, null, 76, null, null, null],
      [72, null, 74, 76, null, 72, null, 69, null, 72, null, 74, 76, null, null, null],
      [79, null, 76, 79, null, 81, null, 79, 76, null, 74, null, 72, null, null, null],
      [74, null, 76, 74, null, 71, null, 74, null, 76, 79, null, 76, null, 74, null],
    ],
    leadStyle: 'marimba',
    kickSteps: [0, 6, 10],
    snareSteps: [4, 12],
    hatSteps: [0, 2, 4, 6, 8, 10, 12, 14],
    openHatSteps: [6, 14],
    percSteps: [1, 3, 5, 7, 9, 11, 13, 15],
    drumStyle: 'afro',
    reverbMix: 0.3,
  },

  'epic-cinema': {
    bpm: 96,
    swing: 0,
    // Dmaj9 - A/C# - Bm7 - Gmaj9 soaring mountain adventure
    chords: [
      [50, 57, 62, 66, 69],
      [49, 57, 61, 64, 69],
      [47, 54, 59, 62, 66],
      [43, 50, 55, 59, 66],
    ],
    chordTriggerSteps: [0, 8],
    chordStyle: 'cinema-strings',
    bass: [38, 37, 35, 31],
    bassPattern: [
      { step: 0, offset: 0, durSteps: 7.5 },
      { step: 8, offset: 0, durSteps: 7.5 },
    ],
    bassStyle: 'sub-warm',
    melody: [
      [74, null, null, null, 78, null, 76, null, 74, null, null, null, 69, null, 71, null],
      [73, null, null, null, 76, null, 74, null, 73, null, null, null, 69, null, null, null],
      [71, null, null, null, 74, null, 78, null, 76, null, 74, null, 71, null, null, null],
      [71, null, 74, null, 78, null, 81, null, 78, null, null, null, 76, null, null, null],
    ],
    leadStyle: 'warm-bell',
    kickSteps: [0, 6, 8, 14],
    snareSteps: [4, 12],
    hatSteps: [2, 6, 10, 14],
    openHatSteps: [],
    percSteps: [0, 3, 6, 8, 11, 14],
    drumStyle: 'cinema',
    reverbMix: 0.52,
  },

  synthwave: {
    bpm: 114,
    swing: 0,
    // Am9 - Fmaj7 - Cmaj7 - G6 neon night ride
    chords: [
      [57, 60, 64, 67, 71],
      [53, 57, 60, 64, 67],
      [48, 52, 55, 59, 64],
      [55, 59, 62, 67, 71],
    ],
    chordTriggerSteps: [0, 8],
    chordStyle: 'analog-pad',
    bass: [45, 41, 36, 43],
    bassPattern: [
      { step: 0, offset: 0, durSteps: 1.6 },
      { step: 2, offset: 12, durSteps: 1.6 },
      { step: 4, offset: 0, durSteps: 1.6 },
      { step: 6, offset: 12, durSteps: 1.6 },
      { step: 8, offset: 0, durSteps: 1.6 },
      { step: 10, offset: 12, durSteps: 1.6 },
      { step: 12, offset: 0, durSteps: 1.6 },
      { step: 14, offset: 12, durSteps: 1.6 },
    ],
    bassStyle: 'retro-octave',
    melody: [
      [76, null, 79, null, 81, null, 79, null, 76, null, 72, null, 74, null, null, null],
      [72, null, 76, null, 79, null, 76, null, 72, null, 69, null, null, null, 72, null],
      [76, null, 79, null, 83, null, 79, null, 76, null, 74, null, 72, null, null, null],
      [74, null, 76, null, 79, null, 76, 74, 71, null, null, null, 74, null, null, null],
    ],
    leadStyle: 'soft-lead',
    kickSteps: [0, 4, 8, 12],
    snareSteps: [4, 12],
    hatSteps: [0, 2, 4, 6, 8, 10, 12, 14],
    openHatSteps: [6, 14],
    percSteps: [],
    drumStyle: 'synthwave',
    reverbMix: 0.44,
  },

  'urban-beat': {
    bpm: 130,
    swing: 0.03,
    // Cm9 - Abmaj7 - Fm9 - G7sus4 modern reels beat
    chords: [
      [48, 55, 58, 62, 63],
      [44, 51, 55, 56, 60],
      [41, 48, 51, 55, 56],
      [43, 50, 53, 55, 60],
    ],
    chordTriggerSteps: [0],
    chordStyle: 'rhodes',
    bass: [36, 32, 29, 31],
    bassPattern: [
      { step: 0, offset: 0, durSteps: 5.5 },
      { step: 6, offset: 0, durSteps: 2 },
      { step: 10, offset: 7, durSteps: 4 },
      { step: 14, offset: 12, durSteps: 1.8 },
    ],
    bassStyle: '808-glide',
    melody: [
      [75, null, 79, null, 74, null, null, 72, 75, null, null, 79, 82, null, 79, null],
      [75, null, 72, null, 75, null, 79, null, 75, null, 72, null, 70, null, null, null],
      [72, null, 75, null, 77, null, 75, null, 72, null, 68, null, 70, null, null, null],
      [74, null, 75, null, 79, null, 74, null, 71, null, null, 74, 72, null, null, null],
    ],
    leadStyle: 'glass-bell',
    kickSteps: [0, 6, 10],
    snareSteps: [8],
    hatSteps: [0, 2, 4, 6, 7, 8, 10, 12, 13, 14, 15],
    openHatSteps: [4, 12],
    percSteps: [3, 11],
    drumStyle: 'trap',
    reverbMix: 0.36,
  },

  sprint: {
    bpm: 128,
    swing: 0.02,
    // Em7 - Cmaj7 - Gmaj7 - Dadd9 energetic peloton drive
    chords: [
      [52, 55, 59, 62, 67],
      [48, 52, 55, 59, 64],
      [55, 59, 62, 66, 67],
      [50, 54, 57, 64, 66],
    ],
    chordTriggerSteps: [0, 3, 6, 10, 14],
    chordStyle: 'house-piano',
    bass: [40, 36, 43, 38],
    bassPattern: [
      { step: 0, offset: 0, durSteps: 2 },
      { step: 3, offset: 0, durSteps: 2 },
      { step: 6, offset: 7, durSteps: 2 },
      { step: 8, offset: 0, durSteps: 2 },
      { step: 11, offset: 12, durSteps: 2 },
      { step: 14, offset: 7, durSteps: 1.5 },
    ],
    bassStyle: 'retro-octave',
    melody: [
      [76, null, 79, null, 83, null, 79, 76, 74, null, 76, null, 79, null, null, null],
      [76, null, 79, null, 84, null, 83, null, 79, null, 76, null, 74, null, null, null],
      [79, null, 83, null, 86, null, 83, null, 79, null, 76, null, 74, null, 76, null],
      [78, null, 81, null, 86, null, 81, 78, 76, null, 74, null, null, null, null, null],
    ],
    leadStyle: 'synth-pluck',
    kickSteps: [0, 4, 8, 12],
    snareSteps: [4, 12],
    hatSteps: [0, 2, 4, 6, 8, 10, 12, 14],
    openHatSteps: [2, 6, 10, 14],
    percSteps: [7, 15],
    drumStyle: 'electro',
    reverbMix: 0.28,
  },
};

export async function decodeCustomAudioFile(file: File): Promise<AudioBuffer> {
  const Ctx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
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
  private dryBus: GainNode | null = null;
  private wetSend: GainNode | null = null;
  private speakerGain: GainNode | null = null;
  private streamDest: MediaStreamAudioDestinationNode | null = null;
  private schedulerTimer: number | null = null;
  private customSource: AudioBufferSourceNode | null = null;
  private vinylSource: AudioBufferSourceNode | null = null;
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

    const Ctx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    const ctx = new Ctx();
    if (ctx.state === 'suspended') {
      void ctx.resume().catch(() => undefined);
    }

    // Master dynamics compressor so audio is punchy, warm, and never clips
    const compressor = ctx.createDynamicsCompressor();
    compressor.threshold.setValueAtTime(-16, ctx.currentTime);
    compressor.knee.setValueAtTime(18, ctx.currentTime);
    compressor.ratio.setValueAtTime(4, ctx.currentTime);
    compressor.attack.setValueAtTime(0.008, ctx.currentTime);
    compressor.release.setValueAtTime(0.18, ctx.currentTime);

    const masterGain = ctx.createGain();
    const speakerGain = ctx.createGain();
    const dryBus = ctx.createGain();
    dryBus.gain.setValueAtTime(0.95, ctx.currentTime);

    // Stereo warm space / ping-pong delay reverb bus
    const wetSend = ctx.createGain();
    const pattern = preset !== 'custom' ? TRACK_PATTERNS[preset] : null;
    wetSend.gain.setValueAtTime(pattern ? pattern.reverbMix : 0, ctx.currentTime);

    const delayL = ctx.createDelay(1.0);
    const delayR = ctx.createDelay(1.0);
    delayL.delayTime.setValueAtTime(0.185, ctx.currentTime);
    delayR.delayTime.setValueAtTime(0.275, ctx.currentTime);

    const fbL = ctx.createGain();
    const fbR = ctx.createGain();
    fbL.gain.setValueAtTime(0.32, ctx.currentTime);
    fbR.gain.setValueAtTime(0.32, ctx.currentTime);

    const dampL = ctx.createBiquadFilter();
    const dampR = ctx.createBiquadFilter();
    dampL.type = 'lowpass';
    dampR.type = 'lowpass';
    dampL.frequency.setValueAtTime(2400, ctx.currentTime);
    dampR.frequency.setValueAtTime(2100, ctx.currentTime);

    const merger = ctx.createChannelMerger(2);
    wetSend.connect(delayL);
    wetSend.connect(delayR);
    delayL.connect(dampL);
    delayR.connect(dampR);
    dampL.connect(fbL);
    dampR.connect(fbR);
    fbL.connect(delayR);
    fbR.connect(delayL);
    dampL.connect(merger, 0, 0);
    dampR.connect(merger, 0, 1);

    dryBus.connect(compressor);
    merger.connect(compressor);
    compressor.connect(masterGain);

    const now = ctx.currentTime;
    masterGain.gain.setValueAtTime(0.0001, now);
    masterGain.gain.linearRampToValueAtTime(0.84, now + 0.45);

    if (totalDurationSec > 2.2) {
      const fadeOutStart = Math.max(now + 0.8, now + totalDurationSec - 1.5);
      masterGain.gain.setValueAtTime(0.84, fadeOutStart);
      masterGain.gain.linearRampToValueAtTime(0.0001, now + totalDurationSec + 0.08);
    }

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
    this.dryBus = dryBus;
    this.wetSend = wetSend;
    this.speakerGain = speakerGain;
    this.streamDest = streamDest;
    this.running = true;

    if (preset === 'custom' && customBuffer) {
      const source = ctx.createBufferSource();
      source.buffer = customBuffer;
      source.loop = true;
      source.connect(dryBus);
      source.start(now);
      this.customSource = source;
    } else if (pattern) {
      this.noiseBuffer = this.createNoiseBuffer(ctx);
      if (pattern.vinylCrackle) {
        this.startVinylTexture(ctx, dryBus);
      }
      this.currentStep = 0;
      this.nextStepTime = now + 0.05;
      this.scheduleAhead(pattern);
      this.schedulerTimer = window.setInterval(() => {
        if (this.running) this.scheduleAhead(pattern);
      }, 50);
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
    for (const src of [this.customSource, this.vinylSource]) {
      if (src) {
        try {
          src.stop();
          src.disconnect();
        } catch {
          // Already stopped
        }
      }
    }
    this.customSource = null;
    this.vinylSource = null;
    if (this.ctx) {
      const ctxToClose = this.ctx;
      this.ctx = null;
      this.masterGain = null;
      this.dryBus = null;
      this.wetSend = null;
      this.speakerGain = null;
      this.streamDest = null;
      this.noiseBuffer = null;
      void ctxToClose.close().catch(() => undefined);
    }
  }

  private createNoiseBuffer(ctx: AudioContext): AudioBuffer {
    const length = Math.floor(ctx.sampleRate * 0.35);
    const buf = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < length; i++) {
      data[i] = Math.random() * 2 - 1;
    }
    return buf;
  }

  private startVinylTexture(ctx: AudioContext, dest: AudioNode): void {
    const length = Math.floor(ctx.sampleRate * 2.5);
    const buf = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < length; i++) {
      const hiss = (Math.random() * 2 - 1) * 0.015;
      const pop = Math.random() > 0.9994 ? (Math.random() * 2 - 1) * 0.25 : 0;
      data[i] = hiss + pop;
    }
    const src = ctx.createBufferSource();
    src.buffer = buf;
    src.loop = true;

    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(2200, ctx.currentTime);
    bp.Q.setValueAtTime(0.8, ctx.currentTime);

    const g = ctx.createGain();
    g.gain.setValueAtTime(0.14, ctx.currentTime);

    src.connect(bp);
    bp.connect(g);
    g.connect(dest);
    src.start(ctx.currentTime);
    this.vinylSource = src;
  }

  private scheduleAhead(pattern: MusicalTrackPattern): void {
    if (!this.ctx || !this.dryBus) return;
    const stepDur = 60 / pattern.bpm / 4; // 16th note
    const lookahead = 0.22;

    while (this.nextStepTime < this.ctx.currentTime + lookahead) {
      const isOddSixteenth = this.currentStep % 2 === 1;
      const swingOffset = isOddSixteenth ? stepDur * pattern.swing : 0;
      this.playStep(pattern, this.currentStep, this.nextStepTime + swingOffset, stepDur);
      this.nextStepTime += stepDur;
      this.currentStep = (this.currentStep + 1) % 64;
    }
  }

  private playStep(
    pattern: MusicalTrackPattern,
    step: number,
    time: number,
    stepDur: number
  ): void {
    if (!this.ctx || !this.dryBus || !this.wetSend) return;
    const barIndex = Math.floor(step / 16) % pattern.chords.length;
    const stepInBar = step % 16;
    const chord = pattern.chords[barIndex];
    const bassRoot = pattern.bass[barIndex];

    // 1. Chords / Harmony
    if (pattern.chordTriggerSteps.includes(stepInBar)) {
      const isDownbeat = stepInBar === 0;
      const dur =
        pattern.chordStyle === 'cinema-strings' || pattern.chordStyle === 'analog-pad'
          ? stepDur * 8.2
          : pattern.chordStyle === 'rhodes'
            ? stepDur * (isDownbeat ? 9.5 : 5.5)
            : stepDur * 2.4;
      this.triggerChord(chord, time, dur, pattern.chordStyle, isDownbeat ? 1 : 0.78);
    }

    // 2. Bassline
    for (const bp of pattern.bassPattern) {
      if (bp.step === stepInBar) {
        this.triggerBass(bassRoot + bp.offset, time, stepDur * bp.durSteps, pattern.bassStyle);
      }
    }

    // 3. Expressive Melody
    const melBar = pattern.melody[barIndex % pattern.melody.length];
    const melNote = melBar[stepInBar];
    if (melNote !== null && melNote !== undefined) {
      this.triggerLead(melNote, time, stepDur * 2.4, pattern.leadStyle);
    }

    // 4. Percussion / Drums
    if (pattern.kickSteps.includes(stepInBar)) {
      this.triggerKick(time, pattern.drumStyle);
    }
    if (pattern.snareSteps.includes(stepInBar)) {
      this.triggerSnare(time, pattern.drumStyle);
    }
    if (pattern.openHatSteps.includes(stepInBar)) {
      this.triggerHat(time, true, pattern.drumStyle);
    } else if (pattern.hatSteps.includes(stepInBar)) {
      this.triggerHat(time, false, pattern.drumStyle);
    }
    if (pattern.percSteps.includes(stepInBar)) {
      this.triggerPerc(time, stepInBar, pattern.drumStyle);
    }
  }

  private triggerChord(
    chord: number[],
    time: number,
    duration: number,
    style: ChordStyle,
    velocity: number
  ): void {
    if (!this.ctx || !this.dryBus || !this.wetSend) return;
    const ctx = this.ctx;

    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    const gain = ctx.createGain();

    if (style === 'rhodes') {
      filter.frequency.setValueAtTime(1600, time);
      filter.frequency.exponentialRampToValueAtTime(750, time + duration);
      gain.gain.setValueAtTime(0.0001, time);
      gain.gain.linearRampToValueAtTime(0.068 * velocity, time + 0.025);
      gain.gain.exponentialRampToValueAtTime(0.018 * velocity, time + duration * 0.65);
      gain.gain.exponentialRampToValueAtTime(0.0001, time + duration);
    } else if (style === 'house-piano') {
      filter.frequency.setValueAtTime(2900, time);
      filter.frequency.exponentialRampToValueAtTime(950, time + duration);
      gain.gain.setValueAtTime(0.0001, time);
      gain.gain.linearRampToValueAtTime(0.072 * velocity, time + 0.012);
      gain.gain.exponentialRampToValueAtTime(0.0001, time + duration);
    } else if (style === 'acoustic-strum' || style === 'kalimba') {
      filter.frequency.setValueAtTime(style === 'kalimba' ? 2400 : 2100, time);
      filter.frequency.exponentialRampToValueAtTime(680, time + duration);
      gain.gain.setValueAtTime(0.0001, time);
      gain.gain.linearRampToValueAtTime(0.064 * velocity, time + 0.01);
      gain.gain.exponentialRampToValueAtTime(0.0001, time + duration);
    } else if (style === 'cinema-strings') {
      filter.frequency.setValueAtTime(1350, time);
      filter.frequency.linearRampToValueAtTime(1950, time + duration * 0.6);
      filter.frequency.linearRampToValueAtTime(1100, time + duration);
      gain.gain.setValueAtTime(0.0001, time);
      gain.gain.linearRampToValueAtTime(0.056 * velocity, time + 0.42);
      gain.gain.setValueAtTime(0.052 * velocity, time + duration * 0.72);
      gain.gain.exponentialRampToValueAtTime(0.0001, time + duration);
    } else {
      // analog-pad
      filter.frequency.setValueAtTime(1150, time);
      filter.frequency.linearRampToValueAtTime(1650, time + duration * 0.45);
      filter.frequency.exponentialRampToValueAtTime(800, time + duration);
      gain.gain.setValueAtTime(0.0001, time);
      gain.gain.linearRampToValueAtTime(0.05 * velocity, time + 0.22);
      gain.gain.exponentialRampToValueAtTime(0.0001, time + duration);
    }

    filter.connect(gain);
    gain.connect(this.dryBus);
    gain.connect(this.wetSend);

    chord.forEach((midi, idx) => {
      const strumDelay = style === 'acoustic-strum' ? idx * 0.018 : style === 'kalimba' ? idx * 0.012 : 0;
      const startAt = time + strumDelay;
      const freq = midiToHz(midi);

      const osc = ctx.createOscillator();
      osc.type =
        style === 'rhodes'
          ? 'sine'
          : style === 'cinema-strings' || style === 'analog-pad'
            ? 'sawtooth'
            : 'triangle';
      osc.frequency.setValueAtTime(freq, startAt);
      if (style === 'cinema-strings' || style === 'analog-pad') {
        osc.detune.setValueAtTime((idx % 2 === 0 ? -1 : 1) * 7, startAt);
      }
      osc.connect(filter);
      osc.start(startAt);
      osc.stop(startAt + duration + 0.06);

      // Gentle 2nd harmonic warmth for Rhodes & House Piano
      if (style === 'rhodes' || style === 'house-piano') {
        const overtone = ctx.createOscillator();
        const oGain = ctx.createGain();
        overtone.type = 'triangle';
        overtone.frequency.setValueAtTime(freq * 2, startAt);
        oGain.gain.setValueAtTime(style === 'rhodes' ? 0.18 : 0.28, startAt);
        oGain.gain.exponentialRampToValueAtTime(0.001, startAt + Math.min(0.35, duration));
        overtone.connect(oGain);
        oGain.connect(filter);
        overtone.start(startAt);
        overtone.stop(startAt + duration + 0.04);
      }
    });
  }

  private triggerBass(midi: number, time: number, duration: number, style: BassStyle): void {
    if (!this.ctx || !this.dryBus) return;
    const ctx = this.ctx;
    const freq = midiToHz(midi);

    const osc = ctx.createOscillator();
    const sub = ctx.createOscillator();
    const filter = ctx.createBiquadFilter();
    const gain = ctx.createGain();

    sub.type = 'sine';
    sub.frequency.setValueAtTime(freq, time);

    if (style === '808-glide') {
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq * 1.04, time);
      osc.frequency.exponentialRampToValueAtTime(freq, time + 0.06);
      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(280, time);
      gain.gain.setValueAtTime(0.0001, time);
      gain.gain.linearRampToValueAtTime(0.26, time + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.0001, time + duration);
    } else if (style === 'house-bounce' || style === 'retro-octave') {
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(freq, time);
      filter.type = 'lowpass';
      filter.Q.setValueAtTime(2.6, time);
      filter.frequency.setValueAtTime(style === 'house-bounce' ? 680 : 820, time);
      filter.frequency.exponentialRampToValueAtTime(160, time + duration);
      gain.gain.setValueAtTime(0.0001, time);
      gain.gain.linearRampToValueAtTime(0.18, time + 0.012);
      gain.gain.exponentialRampToValueAtTime(0.0001, time + duration);
    } else if (style === 'upright') {
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, time);
      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(420, time);
      filter.frequency.exponentialRampToValueAtTime(150, time + duration);
      gain.gain.setValueAtTime(0.0001, time);
      gain.gain.linearRampToValueAtTime(0.22, time + 0.018);
      gain.gain.exponentialRampToValueAtTime(0.0001, time + duration);
    } else {
      // sub-warm
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, time);
      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(320, time);
      gain.gain.setValueAtTime(0.0001, time);
      gain.gain.linearRampToValueAtTime(0.21, time + 0.025);
      gain.gain.exponentialRampToValueAtTime(0.0001, time + duration);
    }

    osc.connect(filter);
    sub.connect(filter);
    filter.connect(gain);
    gain.connect(this.dryBus);

    osc.start(time);
    sub.start(time);
    osc.stop(time + duration + 0.05);
    sub.stop(time + duration + 0.05);
  }

  private triggerLead(midi: number, time: number, duration: number, style: LeadStyle): void {
    if (!this.ctx || !this.dryBus || !this.wetSend) return;
    const ctx = this.ctx;
    const freq = midiToHz(midi);

    const osc = ctx.createOscillator();
    const filter = ctx.createBiquadFilter();
    const gain = ctx.createGain();
    filter.type = 'lowpass';

    if (style === 'marimba') {
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, time);
      const click = ctx.createOscillator();
      const cGain = ctx.createGain();
      click.type = 'triangle';
      click.frequency.setValueAtTime(freq * 4, time);
      cGain.gain.setValueAtTime(0.07, time);
      cGain.gain.exponentialRampToValueAtTime(0.0001, time + 0.035);
      click.connect(cGain);
      cGain.connect(gain);
      click.start(time);
      click.stop(time + 0.05);

      filter.frequency.setValueAtTime(2800, time);
      gain.gain.setValueAtTime(0.0001, time);
      gain.gain.linearRampToValueAtTime(0.11, time + 0.008);
      gain.gain.exponentialRampToValueAtTime(0.0001, time + Math.min(0.42, duration));
    } else if (style === 'acoustic-pluck') {
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, time);
      filter.frequency.setValueAtTime(2600, time);
      filter.frequency.exponentialRampToValueAtTime(620, time + duration);
      gain.gain.setValueAtTime(0.0001, time);
      gain.gain.linearRampToValueAtTime(0.105, time + 0.008);
      gain.gain.exponentialRampToValueAtTime(0.0001, time + duration);
    } else if (style === 'glass-bell' || style === 'warm-bell') {
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, time);
      const bell = ctx.createOscillator();
      const bGain = ctx.createGain();
      bell.type = 'sine';
      bell.frequency.setValueAtTime(freq * (style === 'glass-bell' ? 3.0 : 2.0), time);
      bGain.gain.setValueAtTime(style === 'glass-bell' ? 0.045 : 0.03, time);
      bGain.gain.exponentialRampToValueAtTime(0.0001, time + 0.25);
      bell.connect(bGain);
      bGain.connect(filter);
      bell.start(time);
      bell.stop(time + 0.28);

      filter.frequency.setValueAtTime(style === 'glass-bell' ? 3200 : 1800, time);
      gain.gain.setValueAtTime(0.0001, time);
      gain.gain.linearRampToValueAtTime(0.095, time + 0.012);
      gain.gain.exponentialRampToValueAtTime(0.0001, time + duration);
    } else if (style === 'synth-pluck') {
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(freq, time);
      filter.frequency.setValueAtTime(3200, time);
      filter.frequency.exponentialRampToValueAtTime(550, time + 0.22);
      gain.gain.setValueAtTime(0.0001, time);
      gain.gain.linearRampToValueAtTime(0.085, time + 0.008);
      gain.gain.exponentialRampToValueAtTime(0.0001, time + duration * 0.8);
    } else {
      // soft-lead (synthwave)
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, time);
      filter.frequency.setValueAtTime(2100, time);
      filter.frequency.exponentialRampToValueAtTime(900, time + duration);
      gain.gain.setValueAtTime(0.0001, time);
      gain.gain.linearRampToValueAtTime(0.095, time + 0.03);
      gain.gain.exponentialRampToValueAtTime(0.0001, time + duration);
    }

    osc.connect(filter);
    filter.connect(gain);
    gain.connect(this.dryBus);
    gain.connect(this.wetSend);

    osc.start(time);
    osc.stop(time + duration + 0.05);
  }

  private triggerKick(time: number, style: DrumStyle): void {
    if (!this.ctx || !this.dryBus) return;
    const ctx = this.ctx;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();

    const startHz = style === 'house' || style === 'electro' ? 155 : style === 'cinema' ? 105 : 130;
    const endHz = style === 'trap' || style === 'cinema' ? 36 : 44;
    const decay = style === 'cinema' ? 0.34 : style === 'lofi' ? 0.19 : 0.23;
    const vol = style === 'organic' ? 0.24 : style === 'lofi' ? 0.26 : 0.34;

    osc.type = 'sine';
    osc.frequency.setValueAtTime(startHz, time);
    osc.frequency.exponentialRampToValueAtTime(endHz, time + 0.11);

    gain.gain.setValueAtTime(vol, time);
    gain.gain.exponentialRampToValueAtTime(0.0001, time + decay);

    osc.connect(gain);
    gain.connect(this.dryBus);

    osc.start(time);
    osc.stop(time + decay + 0.02);
  }

  private triggerSnare(time: number, style: DrumStyle): void {
    if (!this.ctx || !this.dryBus || !this.wetSend || !this.noiseBuffer) return;
    const ctx = this.ctx;

    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer;

    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(
      style === 'lofi' ? 1350 : style === 'organic' ? 1600 : style === 'synthwave' ? 1950 : 2100,
      time
    );
    filter.Q.setValueAtTime(style === 'organic' ? 1.8 : 1.0, time);

    const decay = style === 'synthwave' ? 0.22 : style === 'organic' ? 0.09 : 0.14;
    const vol = style === 'lofi' ? 0.09 : style === 'cinema' ? 0.11 : 0.125;

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(vol, time);
    gain.gain.exponentialRampToValueAtTime(0.0001, time + decay);

    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.dryBus);
    if (style === 'synthwave' || style === 'cinema') {
      gain.connect(this.wetSend);
    }

    src.start(time);
    src.stop(time + decay + 0.02);

    // Subtle tonal body for tight modern snare/rimshot
    const body = ctx.createOscillator();
    const bGain = ctx.createGain();
    body.type = 'triangle';
    body.frequency.setValueAtTime(style === 'organic' ? 320 : 195, time);
    body.frequency.exponentialRampToValueAtTime(110, time + 0.06);
    bGain.gain.setValueAtTime(0.08, time);
    bGain.gain.exponentialRampToValueAtTime(0.0001, time + 0.08);
    body.connect(bGain);
    bGain.connect(this.dryBus);
    body.start(time);
    body.stop(time + 0.09);
  }

  private triggerHat(time: number, open: boolean, style: DrumStyle): void {
    if (!this.ctx || !this.dryBus || !this.noiseBuffer) return;
    const ctx = this.ctx;
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer;

    const filter = ctx.createBiquadFilter();
    filter.type = 'highpass';
    filter.frequency.setValueAtTime(style === 'lofi' ? 5400 : 7200, time);

    const decay = open ? 0.17 : style === 'trap' ? 0.042 : 0.055;
    const vol = open ? 0.05 : style === 'lofi' ? 0.032 : 0.045;

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(vol, time);
    gain.gain.exponentialRampToValueAtTime(0.0001, time + decay);

    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.dryBus);

    src.start(time);
    src.stop(time + decay + 0.02);
  }

  private triggerPerc(time: number, stepInBar: number, style: DrumStyle): void {
    if (!this.ctx || !this.dryBus) return;
    const ctx = this.ctx;
    if (style === 'afro' || style === 'organic') {
      // Soft wooden conga/shaker tap
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      const pitch = stepInBar % 4 === 1 ? 290 : 215;
      osc.type = 'sine';
      osc.frequency.setValueAtTime(pitch, time);
      osc.frequency.exponentialRampToValueAtTime(pitch * 0.72, time + 0.07);
      gain.gain.setValueAtTime(0.065, time);
      gain.gain.exponentialRampToValueAtTime(0.0001, time + 0.085);
      osc.connect(gain);
      gain.connect(this.dryBus);
      osc.start(time);
      osc.stop(time + 0.1);
    } else if (this.noiseBuffer) {
      // Soft rhythmic shaker
      const src = ctx.createBufferSource();
      src.buffer = this.noiseBuffer;
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(5200, time);
      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0.024, time);
      gain.gain.exponentialRampToValueAtTime(0.0001, time + 0.045);
      src.connect(bp);
      bp.connect(gain);
      gain.connect(this.dryBus);
      src.start(time);
      src.stop(time + 0.06);
    }
  }
}
