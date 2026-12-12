let ac = null;

export function unlock() {
  try {
    ac ??= new AudioContext();
    if (ac.state === 'suspended') ac.resume();
  } catch {}
}

export function beep(freq = 880, ms = 150, gain = 0.3) {
  try {
    unlock();
    const o = ac.createOscillator();
    const g = ac.createGain();
    o.frequency.value = freq;
    o.connect(g);
    g.connect(ac.destination);
    const t = ac.currentTime;
    g.gain.setValueAtTime(gain, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + ms / 1000);
    o.start(t);
    o.stop(t + ms / 1000);
  } catch {}
}

export function vibrate(pattern) {
  try { navigator.vibrate?.(pattern); } catch {}
}
