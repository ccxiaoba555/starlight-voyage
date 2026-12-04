// Tiny WebAudio blips: no audio files, no network. The context is created
// lazily on the first user gesture (browsers forbid it before one) and every
// sound is a short oscillator envelope. Muted by default until the player
// presses N or the game unmutes on first input; the mute state is kept here.
export function createAudio() {
  let context = null;
  let muted = true;

  function ensure() {
    if (context) {
      if (context.state === 'suspended') context.resume().catch(() => {});
      return context;
    }
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return null;
      context = new AC();
      return context;
    } catch {
      return null;
    }
  }

  function tone(freq, dur, type, gain, slideTo) {
    if (muted) return;
    const ctx = ensure();
    if (!ctx) return;
    try {
      const osc = ctx.createOscillator();
      const amp = ctx.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(freq, ctx.currentTime);
      if (slideTo) osc.frequency.exponentialRampToValueAtTime(Math.max(20, slideTo), ctx.currentTime + dur);
      amp.gain.setValueAtTime(gain, ctx.currentTime);
      amp.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + dur);
      osc.connect(amp);
      amp.connect(ctx.destination);
      osc.start();
      osc.stop(ctx.currentTime + dur);
    } catch {
      // Audio is decoration: never let it break the game.
    }
  }

  return {
    get muted() {
      return muted;
    },
    /** First gesture: allow sound from now on. */
    unlock() {
      muted = false;
      ensure();
    },
    toggleMute() {
      muted = !muted;
      return muted;
    },
    shoot() { tone(720, 0.09, 'square', 0.05, 320); },
    hit() { tone(140, 0.18, 'sawtooth', 0.08, 60); },
    mine() { tone(980, 0.05, 'sine', 0.04, 1200); },
    dock() { tone(440, 0.16, 'sine', 0.07, 660); },
    jump() { tone(220, 0.5, 'sine', 0.08, 880); },
    discovery() { tone(520, 0.12, 'sine', 0.07, 780); tone(780, 0.18, 'sine', 0.06, 1040); },
    buy() { tone(660, 0.1, 'triangle', 0.07, 880); },
    pirateDown() { tone(180, 0.35, 'sawtooth', 0.09, 40); },
    win() {
      tone(523, 0.2, 'sine', 0.07);
      setTimeout(() => tone(659, 0.2, 'sine', 0.07), 160);
      setTimeout(() => tone(784, 0.4, 'sine', 0.08), 320);
    },
  };
}
