let lock = null;
let wanted = false;

export async function keepAwake(on) {
  wanted = on;
  if (on) {
    if (lock) return;
    try {
      lock = await navigator.wakeLock?.request('screen');
      lock?.addEventListener('release', () => { lock = null; });
    } catch {}
  } else {
    const l = lock;
    lock = null;
    try { await l?.release(); } catch {}
  }
}

document.addEventListener('visibilitychange', () => {
  if (wanted && document.visibilityState === 'visible') keepAwake(true);
});
