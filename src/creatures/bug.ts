const NUM_SEGMENTS = 8;
const SEGMENT_SPACING = 14;
const HEAD_RADIUS = 9;
const MAX_SPEED = 2.2;
const MAX_FORCE = 0.06;
const FLEE_DIST = 90;
const CURIOUS_DIST = 220;
const WALL_MARGIN = 80;

interface Vec2 { x: number; y: number }
interface Segment { pos: Vec2; radius: number }

let noiseSeed = Math.random() * 1000;

function valueNoise(t: number): number {
  return (
    Math.sin(t * 0.37 + noiseSeed) * 0.5 +
    Math.sin(t * 0.17 + noiseSeed * 1.618) * 0.3 +
    Math.sin(t * 0.07) * 0.2
  );
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

function add(a: Vec2, b: Vec2): Vec2 { return { x: a.x + b.x, y: a.y + b.y }; }
function sub(a: Vec2, b: Vec2): Vec2 { return { x: a.x - b.x, y: a.y - b.y }; }
function scale(v: Vec2, s: number): Vec2 { return { x: v.x * s, y: v.y * s }; }
function mag(v: Vec2): number { return Math.sqrt(v.x * v.x + v.y * v.y); }
function norm(v: Vec2): Vec2 {
  const m = mag(v);
  return m === 0 ? { x: 0, y: 0 } : { x: v.x / m, y: v.y / m };
}
function lerp(a: number, b: number, t: number): number { return a + (b - a) * t; }
function lerpVec(a: Vec2, b: Vec2, t: number): Vec2 {
  return { x: lerp(a.x, b.x, t), y: lerp(a.y, b.y, t) };
}

let canvas: HTMLCanvasElement | null = null;
let ctx: CanvasRenderingContext2D | null = null;
let rafId = 0;
let t = 0;

let pos: Vec2 = { x: 0, y: 0 };
let vel: Vec2 = { x: 1, y: 0 };
let heading = 0;
let wanderAngle = 0;
let segments: Segment[] = [];
let mouse: Vec2 = { x: -9999, y: -9999 };

function onMouseMove(e: MouseEvent) {
  const rect = canvas!.getBoundingClientRect();
  mouse = { x: e.clientX - rect.left, y: e.clientY - rect.top };
}

function initSegments() {
  segments = [];
  for (let i = 0; i < NUM_SEGMENTS; i++) {
    const r = HEAD_RADIUS * Math.pow(0.82, i);
    segments.push({ pos: { x: pos.x - i * SEGMENT_SPACING, y: pos.y }, radius: r });
  }
}

function resize() {
  if (!canvas) return;
  canvas.width = canvas.offsetWidth;
  canvas.height = canvas.offsetHeight;
}

function steer(current: Vec2, desired: Vec2): Vec2 {
  const d = norm(desired);
  const target = scale(d, MAX_SPEED);
  const force = sub(target, current);
  const m = mag(force);
  if (m > MAX_FORCE) return scale(norm(force), MAX_FORCE);
  return force;
}

function wallRepulsion(p: Vec2, w: number, h: number): Vec2 {
  let fx = 0, fy = 0;
  if (p.x < WALL_MARGIN)       fx += Math.pow((WALL_MARGIN - p.x) / WALL_MARGIN, 2);
  if (p.x > w - WALL_MARGIN)   fx -= Math.pow((WALL_MARGIN - (w - p.x)) / WALL_MARGIN, 2);
  if (p.y < WALL_MARGIN)       fy += Math.pow((WALL_MARGIN - p.y) / WALL_MARGIN, 2);
  if (p.y > h - WALL_MARGIN)   fy -= Math.pow((WALL_MARGIN - (h - p.y)) / WALL_MARGIN, 2);
  return { x: fx * MAX_FORCE * 3, y: fy * MAX_FORCE * 3 };
}

function update() {
  if (!canvas) return;
  const w = canvas.width, h = canvas.height;
  t += 0.016;

  wanderAngle += (valueNoise(t * 0.8) * 0.04) - 0.02;
  const wanderForce = {
    x: Math.cos(wanderAngle) * MAX_FORCE,
    y: Math.sin(wanderAngle) * MAX_FORCE,
  };

  const toMouse = sub(mouse, pos);
  const dist = mag(toMouse);
  let mouseForce: Vec2 = { x: 0, y: 0 };

  if (dist < CURIOUS_DIST && dist > 1) {
    if (dist > FLEE_DIST) {
      const strength = smoothstep(CURIOUS_DIST, FLEE_DIST, dist);
      mouseForce = scale(steer(vel, toMouse), strength * 1.4);
    } else {
      const strength = smoothstep(0, FLEE_DIST, dist);
      mouseForce = scale(steer(vel, scale(toMouse, -1)), (1 - strength) * 2.5 + 0.5);
    }
  }

  const wallForce = wallRepulsion(pos, w, h);

  let acc = add(wanderForce, mouseForce);
  acc = add(acc, wallForce);

  vel = add(vel, acc);
  const speed = mag(vel);
  if (speed > MAX_SPEED) vel = scale(norm(vel), MAX_SPEED);
  if (speed < 0.5) vel = scale(norm(vel), 0.5);

  pos = add(pos, vel);
  pos.x = Math.max(10, Math.min(w - 10, pos.x));
  pos.y = Math.max(10, Math.min(h - 10, pos.y));

  const targetHeading = Math.atan2(vel.y, vel.x);
  let delta = targetHeading - heading;
  while (delta > Math.PI) delta -= Math.PI * 2;
  while (delta < -Math.PI) delta += Math.PI * 2;
  heading += delta * 0.12;

  segments[0].pos = { ...pos };
  for (let i = 1; i < segments.length; i++) {
    const prev = segments[i - 1].pos;
    const curr = segments[i].pos;
    const towardPrev = sub(prev, curr);
    const d = mag(towardPrev);
    if (d > SEGMENT_SPACING) {
      const target = sub(prev, scale(norm(towardPrev), SEGMENT_SPACING));
      const lerpT = lerp(0.25, 0.15, i / segments.length);
      segments[i].pos = lerpVec(curr, target, lerpT);
    }
  }
}

function drawAntenna(
  cx2d: CanvasRenderingContext2D,
  x: number, y: number,
  headingAngle: number,
  side: number,
  time: number
) {
  const wiggle = Math.sin(time * 3.5 + side) * 0.18;
  const baseAngle = headingAngle + side * 0.45 + wiggle;
  const len1 = 16, len2 = 10;
  const joint = {
    x: x + Math.cos(baseAngle) * len1,
    y: y + Math.sin(baseAngle) * len1,
  };
  const tipAngle = baseAngle + side * 0.6 + wiggle * 0.5;
  const tip = {
    x: joint.x + Math.cos(tipAngle) * len2,
    y: joint.y + Math.sin(tipAngle) * len2,
  };
  cx2d.beginPath();
  cx2d.moveTo(x, y);
  cx2d.quadraticCurveTo(joint.x, joint.y, tip.x, tip.y);
  cx2d.strokeStyle = 'rgba(160,200,120,0.7)';
  cx2d.lineWidth = 1.2;
  cx2d.stroke();
  cx2d.beginPath();
  cx2d.arc(tip.x, tip.y, 2, 0, Math.PI * 2);
  cx2d.fillStyle = 'rgba(180,220,140,0.9)';
  cx2d.fill();
}

function drawLeg(
  cx2d: CanvasRenderingContext2D,
  seg: Segment,
  segIndex: number,
  side: number,
  time: number
) {
  const phaseOffset = segIndex * 1.1 + side * Math.PI;
  const swing = Math.sin(time * 8 + phaseOffset) * 0.35;
  const legAngle = Math.PI * 0.5 * side + swing;
  const kneeLen = 10, footLen = 9;
  const knee = {
    x: seg.pos.x + Math.cos(legAngle) * kneeLen,
    y: seg.pos.y + Math.sin(legAngle) * kneeLen,
  };
  const footAngle = legAngle + side * 0.5;
  const foot = {
    x: knee.x + Math.cos(footAngle) * footLen,
    y: knee.y + Math.sin(footAngle) * footLen,
  };
  cx2d.beginPath();
  cx2d.moveTo(seg.pos.x, seg.pos.y);
  cx2d.lineTo(knee.x, knee.y);
  cx2d.lineTo(foot.x, foot.y);
  cx2d.strokeStyle = 'rgba(120,180,80,0.55)';
  cx2d.lineWidth = 1;
  cx2d.stroke();
}

function draw() {
  if (!ctx || !canvas) return;
  const w = canvas.width, h = canvas.height;
  ctx.clearRect(0, 0, w, h);

  for (let i = segments.length - 1; i >= 0; i--) {
    const seg = segments[i];
    const r = seg.radius;

    if (i > 0) {
      const prev = segments[i - 1];
      ctx.beginPath();
      ctx.moveTo(prev.pos.x, prev.pos.y);
      ctx.lineTo(seg.pos.x, seg.pos.y);
      ctx.strokeStyle = 'rgba(80,140,50,0.35)';
      ctx.lineWidth = r * 0.9;
      ctx.lineCap = 'round';
      ctx.stroke();
    }

    if (i >= 1 && i <= 5) {
      drawLeg(ctx, seg, i, -1, t);
      drawLeg(ctx, seg, i, 1, t);
    }

    const grad = ctx.createRadialGradient(
      seg.pos.x - r * 0.3, seg.pos.y - r * 0.3, r * 0.1,
      seg.pos.x, seg.pos.y, r
    );
    const alpha = lerp(0.95, 0.6, i / segments.length);
    grad.addColorStop(0, `rgba(140,210,90,${alpha})`);
    grad.addColorStop(0.6, `rgba(80,160,40,${alpha})`);
    grad.addColorStop(1, `rgba(40,100,20,${alpha * 0.8})`);

    ctx.beginPath();
    ctx.arc(seg.pos.x, seg.pos.y, r, 0, Math.PI * 2);
    ctx.fillStyle = grad;
    ctx.fill();

    ctx.beginPath();
    ctx.arc(seg.pos.x - r * 0.28, seg.pos.y - r * 0.28, r * 0.28, 0, Math.PI * 2);
    ctx.fillStyle = `rgba(220,255,180,${lerp(0.35, 0.1, i / segments.length)})`;
    ctx.fill();
  }

  const eyeOffset = HEAD_RADIUS * 0.45;
  const eyeAngleL = heading - 0.5;
  const eyeAngleR = heading + 0.5;
  for (const angle of [eyeAngleL, eyeAngleR]) {
    const ex = pos.x + Math.cos(angle) * eyeOffset;
    const ey = pos.y + Math.sin(angle) * eyeOffset;
    ctx.beginPath();
    ctx.arc(ex, ey, 2.5, 0, Math.PI * 2);
    ctx.fillStyle = '#0a1a04';
    ctx.fill();
    ctx.beginPath();
    ctx.arc(ex - 0.7, ey - 0.7, 0.9, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(255,255,255,0.8)';
    ctx.fill();
  }

  drawAntenna(ctx, pos.x, pos.y, heading, -1, t);
  drawAntenna(ctx, pos.x, pos.y, heading, 1, t);
}

function loop() {
  update();
  draw();
  rafId = requestAnimationFrame(loop);
}

export function init(canvasEl: HTMLCanvasElement): void {
  canvas = canvasEl;
  ctx = canvas.getContext('2d')!;
  noiseSeed = Math.random() * 1000;

  resize();
  pos = {
    x: canvas.width / 2 + (Math.random() - 0.5) * 200,
    y: canvas.height / 2 + (Math.random() - 0.5) * 200,
  };
  vel = { x: (Math.random() - 0.5) * 2, y: (Math.random() - 0.5) * 2 };
  heading = Math.atan2(vel.y, vel.x);
  wanderAngle = heading;
  initSegments();

  window.addEventListener('resize', resize);
  window.addEventListener('mousemove', onMouseMove);
  rafId = requestAnimationFrame(loop);
}

export function destroy(): void {
  cancelAnimationFrame(rafId);
  window.removeEventListener('resize', resize);
  window.removeEventListener('mousemove', onMouseMove);
  canvas = null;
  ctx = null;
}
