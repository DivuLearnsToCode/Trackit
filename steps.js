// Pedometer: gravity removal, smoothing, adaptive peak detection, rhythm gate, gyro rejection
function Pedometer(onSteps, sens) {
  let g = 9.81, s = 0, prev = 0, rising = false, valley = 0, amp = 2, last = 0, run = [], spin = 0;
  return e => {
    const a = e.accelerationIncludingGravity; if (!a || a.x == null) return;
    const r = e.rotationRate || {};
    spin = .9 * spin + .1 * Math.hypot(r.alpha || 0, r.beta || 0, r.gamma || 0);
    const m = Math.hypot(a.x, a.y, a.z), t = performance.now();
    g += .02 * (m - g); s += .25 * (m - g - s);
    if (s > prev) rising = true;
    else if (rising) {                         // prev was a peak
      rising = false;
      const swing = prev - valley;
      if (swing > Math.max(sens(), amp * .5) && t - last > 280 && spin < 250) {
        amp = .8 * amp + .2 * Math.min(swing, 8);
        if (t - last > 1500) run = [];         // rhythm broken
        const gap = run.length ? t - last : 0; last = t; run.push(gap);
        if (run.length === 8) onSteps(8, gap); // count only after 8 steady steps
        else if (run.length > 8) onSteps(1, gap);
      }
      valley = prev;
    }
    if (s < valley) valley = s;
    prev = s;
  };
}
