// Gentle snowfall in the background. Turned off when the system asks for reduced motion.
const canvas = document.getElementById('snow');
const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

if (canvas && !reduceMotion) {
  const ctx = canvas.getContext('2d');
  let flakes = [];
  let width = 0;
  let height = 0;
  let running = true;

  function resize() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    width = window.innerWidth;
    height = window.innerHeight;
    canvas.width = width * dpr;
    canvas.height = height * dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    // On phones, resize fires while scrolling (the address bar hides),
    // so flakes are not recreated, only added or trimmed.
    const count = Math.round(Math.min(120, (width * height) / 11000));
    while (flakes.length < count) flakes.push(makeFlake(true));
    flakes.length = count;
  }

  function makeFlake(anywhere) {
    const r = Math.random() * 1.6 + 0.4;
    return {
      x: Math.random() * width,
      y: anywhere ? Math.random() * height : -10,
      r,
      speed: r * 0.3 + Math.random() * 0.25,
      drift: Math.random() * Math.PI * 2,
      twinkle: Math.random() * Math.PI * 2,
      alpha: Math.random() * 0.45 + 0.3,
    };
  }

  function tick() {
    if (!running) return;
    ctx.clearRect(0, 0, width, height);
    for (const f of flakes) {
      f.drift += 0.008;
      f.twinkle += 0.03;
      f.y += f.speed;
      f.x += Math.sin(f.drift) * 0.3;
      if (f.y > height + 5) Object.assign(f, makeFlake(false));
      const a = f.alpha * (0.75 + 0.25 * Math.sin(f.twinkle));
      ctx.beginPath();
      ctx.arc(f.x, f.y, f.r, 0, Math.PI * 2);
      ctx.fillStyle = `rgba(255, 250, 240, ${a})`;
      ctx.fill();
    }
    requestAnimationFrame(tick);
  }

  document.addEventListener('visibilitychange', () => {
    running = !document.hidden;
    if (running) requestAnimationFrame(tick);
  });
  window.addEventListener('resize', resize);
  resize();
  requestAnimationFrame(tick);
}
