const DEFAULTS = {
  background: "#050507",
  colors: ["#7c3aed", "#0057ff", "#c026d3"],
  speed: 1.2,
  spin: 12,
  layers: 10,
};

const clamp = (value, min, max) => Math.max(min, Math.min(max, value));

function colorWithAlpha(hex, alpha) {
  const value = hex.replace("#", "");
  const full = value.length === 3 ? value.split("").map((part) => part + part).join("") : value;
  const number = parseInt(full, 16);
  return `rgba(${(number >> 16) & 255}, ${(number >> 8) & 255}, ${number & 255}, ${alpha})`;
}

export function createInfiniteHole(canvas, options = {}) {
  const config = { ...DEFAULTS, ...options };
  const ctx = canvas.getContext("2d", { alpha: false });
  if (!ctx) return { destroy() {} };

  let width = 0;
  let height = 0;
  let dpr = 1;
  let frame = 0;
  let elapsed = 0;
  let previousTime = 0;
  let pointer = { x: 0.5, y: 0.48, targetX: 0.5, targetY: 0.48 };
  let pulse = 0;
  let active = true;

  const resize = () => {
    const rect = canvas.getBoundingClientRect();
    width = Math.max(1, rect.width || window.innerWidth);
    height = Math.max(1, rect.height || window.innerHeight);
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.round(width * dpr);
    canvas.height = Math.round(height * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  };

  const onPointerMove = (event) => {
    pointer.targetX = event.clientX / Math.max(window.innerWidth, 1);
    pointer.targetY = event.clientY / Math.max(window.innerHeight, 1);
  };
  const onPointerDown = () => { pulse = 1; };
  const resizeObserver = new ResizeObserver(resize);
  resizeObserver.observe(canvas);
  window.addEventListener("resize", resize);
  window.addEventListener("pointermove", onPointerMove, { passive: true });
  window.addEventListener("pointerdown", onPointerDown, { passive: true });
  resize();

  function draw(now) {
    if (!active) return;
    const dt = previousTime ? Math.min((now - previousTime) / 1000, 0.05) : 0;
    previousTime = now;
    elapsed += dt * config.speed;
    pointer.x += (pointer.targetX - pointer.x) * Math.min(dt * 2, 1);
    pointer.y += (pointer.targetY - pointer.y) * Math.min(dt * 2, 1);
    pulse *= Math.max(0, 1 - dt * 1.8);

    const cx = width * (0.5 + (pointer.x - 0.5) * 0.07);
    const cy = height * (0.46 + (pointer.y - 0.5) * 0.045);
    const radius = Math.hypot(width, height) * 0.72;
    const palette = (config.colors && config.colors.length ? config.colors : DEFAULTS.colors);
    const phase = (elapsed * 0.12) % 1;

    ctx.fillStyle = config.background;
    ctx.fillRect(0, 0, width, height);

    const haze = ctx.createRadialGradient(cx, cy, 0, cx, cy, radius);
    haze.addColorStop(0, colorWithAlpha(palette[0], 0.16 + pulse * 0.12));
    haze.addColorStop(0.24, colorWithAlpha(palette[1 % palette.length], 0.08));
    haze.addColorStop(1, colorWithAlpha(config.background, 0));
    ctx.fillStyle = haze;
    ctx.fillRect(0, 0, width, height);

    const ringCount = Math.max(6, config.layers || DEFAULTS.layers);
    for (let i = 0; i < ringCount; i++) {
      const progress = (i / ringCount + phase) % 1;
      const r = 18 + progress * progress * radius;
      const flatten = 0.34 + progress * 0.18;
      const color = palette[i % palette.length];
      const alpha = (1 - progress) * 0.35 + 0.035;
      ctx.beginPath();
      ctx.ellipse(cx, cy, r, r * flatten, 0, 0, Math.PI * 2);
      ctx.strokeStyle = colorWithAlpha(color, alpha);
      ctx.lineWidth = 1 + (1 - progress) * 2.2;
      ctx.shadowColor = color;
      ctx.shadowBlur = 4 + (1 - progress) * 18;
      ctx.stroke();
      ctx.shadowBlur = 0;

      const spin = elapsed * 0.35 * (config.spin / 12 || 1) + i * 1.7;
      ctx.beginPath();
      ctx.ellipse(cx, cy, r, r * flatten, 0, spin, spin + Math.PI * (0.22 + (1 - progress) * 0.16));
      ctx.strokeStyle = colorWithAlpha(color, alpha * 1.8);
      ctx.lineWidth = 2 + (1 - progress) * 2;
      ctx.shadowColor = color;
      ctx.shadowBlur = 14;
      ctx.stroke();
      ctx.shadowBlur = 0;
    }

    const arms = 18;
    for (let i = 0; i < arms; i++) {
      const angle = (i / arms) * Math.PI * 2 + elapsed * 0.12 * (config.spin / 12 || 1);
      const endX = cx + Math.cos(angle) * radius;
      const endY = cy + Math.sin(angle) * radius * 0.55;
      const controlX = cx + Math.cos(angle + 0.35) * radius * 0.46;
      const controlY = cy + Math.sin(angle + 0.35) * radius * 0.22;
      const color = palette[i % palette.length];
      ctx.beginPath();
      ctx.moveTo(cx, cy);
      ctx.quadraticCurveTo(controlX, controlY, endX, endY);
      const line = ctx.createLinearGradient(cx, cy, endX, endY);
      line.addColorStop(0, colorWithAlpha(color, 0.02));
      line.addColorStop(0.42, colorWithAlpha(color, 0.055));
      line.addColorStop(1, colorWithAlpha(color, 0));
      ctx.strokeStyle = line;
      ctx.lineWidth = 1;
      ctx.stroke();
    }

    const core = ctx.createRadialGradient(cx, cy, 1, cx, cy, 34 + pulse * 20);
    core.addColorStop(0, "rgba(3, 3, 10, 0.98)");
    core.addColorStop(0.68, "rgba(7, 5, 24, 0.86)");
    core.addColorStop(1, colorWithAlpha(palette[0], 0));
    ctx.fillStyle = core;
    ctx.beginPath();
    ctx.ellipse(cx, cy, 42 + pulse * 12, 17 + pulse * 6, 0, 0, Math.PI * 2);
    ctx.fill();

    frame = requestAnimationFrame(draw);
  }

  frame = requestAnimationFrame(draw);

  return {
    destroy() {
      active = false;
      cancelAnimationFrame(frame);
      resizeObserver.disconnect();
      window.removeEventListener("resize", resize);
      window.removeEventListener("pointermove", onPointerMove);
      window.removeEventListener("pointerdown", onPointerDown);
    },
    setSpeed(value) { config.speed = value; },
    setSpin(value) { config.spin = value; },
  };
}

export default createInfiniteHole;
