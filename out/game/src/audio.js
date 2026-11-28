// audio.js - every sound in Upfall Isles is synthesised here with WebAudio: no files, no
// network. A mine thocks, a place clicks, a crystal chimes a chord, a flip whooshes, a jump
// chirps. Nothing plays until the player's first click wakes the context.

export function createAudio() {
  let context = null;
  let master = null;

  function ready() {
    if (context) return context;
    const AudioContextClass = window.AudioContext || window.webkitAudioContext;
    if (!AudioContextClass) return null;
    try {
      context = new AudioContextClass();
      master = context.createGain();
      master.gain.value = 0.55;
      master.connect(context.destination);
    } catch {
      context = null;
    }
    return context;
  }

  function resume() {
    const ctx = ready();
    if (ctx && ctx.state === 'suspended') {
      const resumed = ctx.resume();
      if (resumed && typeof resumed.catch === 'function') resumed.catch(() => {});
    }
  }

  function tone({ freq, to, type = 'sine', duration = 0.2, gain = 0.3, delay = 0 }) {
    const ctx = ready();
    if (!ctx) return;
    try {
      const start = ctx.currentTime + delay;
      const oscillator = ctx.createOscillator();
      const envelope = ctx.createGain();
      oscillator.type = type;
      oscillator.frequency.setValueAtTime(freq, start);
      if (to && to !== freq) {
        oscillator.frequency.exponentialRampToValueAtTime(Math.max(20, to), start + duration);
      }
      envelope.gain.setValueAtTime(0.0001, start);
      envelope.gain.exponentialRampToValueAtTime(Math.max(0.001, gain), start + 0.012);
      envelope.gain.exponentialRampToValueAtTime(0.0001, start + duration);
      oscillator.connect(envelope).connect(master);
      oscillator.start(start);
      oscillator.stop(start + duration + 0.03);
    } catch {
      /* a silent sound is never worth stopping the game for */
    }
  }

  function noise({ duration = 0.24, gain = 0.22, from = 900, to = 300, delay = 0 }) {
    const ctx = ready();
    if (!ctx) return;
    try {
      const frames = Math.max(1, Math.floor(ctx.sampleRate * duration));
      const buffer = ctx.createBuffer(1, frames, ctx.sampleRate);
      const data = buffer.getChannelData(0);
      for (let i = 0; i < frames; i += 1) data[i] = (Math.random() * 2 - 1) * (1 - i / frames);
      const source = ctx.createBufferSource();
      source.buffer = buffer;
      const filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(from, ctx.currentTime + delay);
      filter.frequency.exponentialRampToValueAtTime(Math.max(60, to), ctx.currentTime + delay + duration);
      const envelope = ctx.createGain();
      envelope.gain.value = gain;
      source.connect(filter).connect(envelope).connect(master);
      source.start(ctx.currentTime + delay);
    } catch {
      /* ignore */
    }
  }

  return {
    resume,
    mine() {
      tone({ freq: 168, to: 74, type: 'triangle', duration: 0.14, gain: 0.34 });
      noise({ duration: 0.1, gain: 0.16, from: 1100, to: 420 });
    },
    place() {
      tone({ freq: 232, to: 178, type: 'square', duration: 0.08, gain: 0.16 });
      noise({ duration: 0.06, gain: 0.1, from: 2200, to: 1200 });
    },
    deny() {
      tone({ freq: 132, to: 104, type: 'square', duration: 0.07, gain: 0.12 });
    },
    jump() {
      tone({ freq: 330, to: 540, type: 'sine', duration: 0.12, gain: 0.14 });
    },
    crystal() {
      [784, 1046, 1318].forEach((freq, index) => {
        tone({ freq, type: 'sine', duration: 0.5, gain: 0.17, delay: index * 0.07 });
      });
      noise({ duration: 0.3, gain: 0.08, from: 5200, to: 2400 });
    },
    flip() {
      noise({ duration: 0.85, gain: 0.3, from: 260, to: 180 });
      tone({ freq: 78, to: 420, type: 'sawtooth', duration: 0.62, gain: 0.13 });
      tone({ freq: 420, to: 96, type: 'sine', duration: 0.5, gain: 0.1, delay: 0.24 });
    },
    win() {
      [523, 659, 784, 1046, 1318].forEach((freq, index) => {
        tone({ freq, type: 'triangle', duration: 0.55, gain: 0.18, delay: index * 0.12 });
      });
    },
    fall() {
      tone({ freq: 260, to: 52, type: 'sawtooth', duration: 1.1, gain: 0.2 });
    },
  };
}
