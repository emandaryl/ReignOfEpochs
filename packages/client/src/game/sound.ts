/**
 * 100% original procedural medieval-ambient music & UI/combat SFX via Web Audio API.
 * Zero external audio files, zero licensing/copyright risk.
 */

class SoundEngine {
  private ctx: AudioContext | null = null;
  private musicTimer: number | null = null;
  private chordIndex = 0;
  public musicEnabled = false;
  public sfxEnabled = true;

  private ensureContext(): AudioContext | null {
    if (typeof window === "undefined") return null;
    if (!this.ctx) {
      const AC = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AC) return null;
      this.ctx = new AC();
    }
    if (this.ctx.state === "suspended") {
      void this.ctx.resume();
    }
    return this.ctx;
  }

  private playTone(
    freq: number,
    duration: number,
    volume: number,
    type: OscillatorType = "triangle",
    delay = 0
  ): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(volume, now + 0.03);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + duration + 0.05);
  }

  // Gentle medieval Dorian harp/lute arpeggio loop
  private readonly chords: number[][] = [
    [146.83, 220.0, 261.63, 329.63], // Dm7
    [130.81, 196.0, 246.94, 293.66], // Cmaj7
    [116.54, 174.61, 220.0, 261.63], // Bbmaj7
    [110.0, 164.81, 196.0, 246.94],  // Am7
  ];

  setMusicEnabled(enabled: boolean): void {
    this.musicEnabled = enabled;
    if (this.musicTimer !== null) {
      window.clearInterval(this.musicTimer);
      this.musicTimer = null;
    }
    if (enabled) {
      const playChord = () => {
        if (!this.musicEnabled) return;
        const notes = this.chords[this.chordIndex % this.chords.length];
        this.chordIndex++;
        notes.forEach((n, idx) => {
          this.playTone(n, 2.8, 0.025, "triangle", idx * 0.42);
        });
      };
      playChord();
      this.musicTimer = window.setInterval(playChord, 3800);
    }
  }

  setSfxEnabled(enabled: boolean): void {
    this.sfxEnabled = enabled;
  }

  playClick(): void {
    if (!this.sfxEnabled) return;
    this.playTone(420, 0.06, 0.04, "sine");
  }

  playBuild(): void {
    if (!this.sfxEnabled) return;
    this.playTone(196, 0.14, 0.07, "triangle", 0);
    this.playTone(293.66, 0.18, 0.06, "triangle", 0.08);
  }

  playUpgrade(): void {
    if (!this.sfxEnabled) return;
    this.playTone(261.63, 0.15, 0.06, "triangle", 0);
    this.playTone(329.63, 0.16, 0.06, "triangle", 0.08);
    this.playTone(392.0, 0.25, 0.07, "triangle", 0.16);
  }

  playRecruit(): void {
    if (!this.sfxEnabled) return;
    this.playTone(220, 0.18, 0.07, "sawtooth", 0);
    this.playTone(329.63, 0.22, 0.05, "triangle", 0.1);
  }

  playResearch(): void {
    if (!this.sfxEnabled) return;
    this.playTone(523.25, 0.22, 0.05, "sine", 0);
    this.playTone(659.25, 0.3, 0.05, "sine", 0.1);
  }

  playVictory(): void {
    if (!this.sfxEnabled) return;
    this.playTone(293.66, 0.18, 0.07, "triangle", 0);
    this.playTone(369.99, 0.18, 0.07, "triangle", 0.12);
    this.playTone(440.0, 0.22, 0.07, "triangle", 0.24);
    this.playTone(587.33, 0.45, 0.08, "triangle", 0.36);
  }

  playDefeat(): void {
    if (!this.sfxEnabled) return;
    this.playTone(220, 0.28, 0.06, "sawtooth", 0);
    this.playTone(174.61, 0.42, 0.06, "sawtooth", 0.18);
  }
}

export const soundEngine = new SoundEngine();
