// Лёгкий снегопад на фоне. Выключается, если в системе включено «уменьшить движение».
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
    // На телефонах resize срабатывает при прокрутке (прячется адресная строка),
    // поэтому снежинки не пересоздаём, а только добавляем или убираем лишние.
    const count = Math.round(Math.min(140, (width * height) / 9000));
    while (flakes.length < count) flakes.push(makeFlake(true));
    flakes.length = count;
  }

  function makeFlake(anywhere) {
    const r = Math.random() * 2.2 + 0.6;
    return {
      x: Math.random() * width,
      y: anywhere ? Math.random() * height : -10,
      r,
      speed: r * 0.35 + Math.random() * 0.3,
      drift: Math.random() * Math.PI * 2,
      alpha: Math.random() * 0.5 + 0.35,
    };
  }

  function tick() {
    if (!running) return;
    ctx.clearRect(0, 0, width, height);
    for (const f of flakes) {
      f.drift += 0.01;
      f.y += f.speed;
      f.x += Math.sin(f.drift) * 0.35;
      if (f.y > height + 5) Object.assign(f, makeFlake(false));
      ctx.beginPath();
      ctx.arc(f.x, f.y, f.r, 0, Math.PI * 2);
      ctx.fillStyle = `rgba(255,255,255,${f.alpha})`;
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
