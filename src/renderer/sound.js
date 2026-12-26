// Sintetizador 8-bit chiptune ligero usando Web Audio API (sin archivos de audio externos)

(function attachSound(global) {
  let audioCtx = null;

  function getContext() {
    if (!audioCtx) {
      const Ctx = global.AudioContext || global.webkitAudioContext;
      if (Ctx) audioCtx = new Ctx();
    }
    if (audioCtx && audioCtx.state === 'suspended') {
      audioCtx.resume().catch(() => {});
    }
    return audioCtx;
  }

  function playTone(freq, duration, startOffset = 0, type = 'square', volume = 0.06) {
    const ctx = getContext();
    if (!ctx) return;

    const now = ctx.currentTime + startOffset;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();

    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);

    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(volume, now + 0.01);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);

    osc.connect(gain);
    gain.connect(ctx.destination);

    osc.start(now);
    osc.stop(now + duration + 0.02);
  }

  const PokoSound = {
    click(enabled) {
      if (!enabled) return;
      playTone(620, 0.05, 0, 'square', 0.04);
    },
    startFocus(enabled) {
      if (!enabled) return;
      playTone(523.25, 0.09, 0, 'square', 0.055);
      playTone(659.25, 0.09, 0.09, 'square', 0.055);
      playTone(783.99, 0.14, 0.18, 'square', 0.06);
    },
    completeGoal(enabled) {
      if (!enabled) return;
      playTone(587.33, 0.08, 0, 'square', 0.055);
      playTone(783.99, 0.08, 0.08, 'square', 0.055);
      playTone(987.77, 0.09, 0.16, 'square', 0.055);
      playTone(1174.66, 0.22, 0.25, 'square', 0.065);
    },
    pomodoroDone(enabled) {
      if (!enabled) return;
      playTone(523.25, 0.1, 0, 'triangle', 0.09);
      playTone(659.25, 0.1, 0.11, 'triangle', 0.09);
      playTone(783.99, 0.1, 0.22, 'triangle', 0.09);
      playTone(1046.5, 0.28, 0.33, 'triangle', 0.1);
    },
    nudge(enabled) {
      if (!enabled) return;
      playTone(440, 0.08, 0, 'square', 0.055);
      playTone(349.23, 0.11, 0.1, 'square', 0.055);
    },
    countdownTick(enabled) {
      if (!enabled) return;
      playTone(784, 0.06, 0, 'square', 0.05);
    },
    strictBlock(enabled) {
      if (!enabled) return;
      playTone(523.25, 0.09, 0, 'sawtooth', 0.07);
      playTone(392.0, 0.09, 0.1, 'sawtooth', 0.07);
      playTone(261.63, 0.2, 0.2, 'sawtooth', 0.08);
    }
  };

  global.PokoSound = PokoSound;
})(window);
