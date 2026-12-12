export function runSequence(steps, { onStep, onTick, onDone } = {}) {
  let i = -1;
  let endAt = 0;
  let pausedLeft = null;
  let lastSec = null;
  let handle = null;
  let stopped = false;

  const next = () => {
    i++;
    if (i >= steps.length) {
      stopped = true;
      onDone?.();
      return;
    }
    endAt = Date.now() + steps[i].seconds * 1000;
    lastSec = null;
    onStep?.(steps[i], i);
  };

  const loop = () => {
    if (stopped || pausedLeft !== null) return;
    const left = endAt - Date.now();
    if (left <= 0) {
      next();
      if (stopped) return;
    } else {
      const sec = Math.ceil(left / 1000);
      if (sec !== lastSec) {
        lastSec = sec;
        onTick?.(sec, steps[i], i, left);
      }
    }
    handle = setTimeout(loop, 100);
  };

  next();
  loop();

  return {
    get index() { return i; },
    get paused() { return pausedLeft !== null; },
    pause() {
      if (stopped || pausedLeft !== null) return;
      pausedLeft = Math.max(0, endAt - Date.now());
      clearTimeout(handle);
    },
    resume() {
      if (stopped || pausedLeft === null) return;
      endAt = Date.now() + pausedLeft;
      pausedLeft = null;
      loop();
    },
    skip() {
      if (stopped) return;
      clearTimeout(handle);
      pausedLeft = null;
      next();
      if (!stopped) loop();
    },
    stop() {
      stopped = true;
      clearTimeout(handle);
    },
  };
}
