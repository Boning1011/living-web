const NUM_SEGMENTS = 10;
const SEGMENT_SPACING = 12;
const FONT_SIZE = 14;
const MAX_SPEED_NORMAL = 2.5;
const MAX_SPEED_PANIC   = 6.0;
const MAX_FORCE_NORMAL  = 0.08;
const MAX_FORCE_PANIC   = 0.28;
const FLEE_DIST         = 110;
const CURIOUS_DIST      = 320;
const PANIC_THRESHOLD   = 5;   // px/frame mouse approach speed to trigger panic
const PANIC_DURATION    = 70;  // frames
const WALL_MARGIN       = 70;

interface Vec2    { x: number; y: number }
interface Segment { pos: Vec2 }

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
function dot(a: Vec2, b: Vec2): number { return a.x * b.x + a.y * b.y; }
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

let mouse: Vec2     = { x: -9999, y: -9999 };
let prevMouse: Vec2 = { x: -9999, y: -9999 };
let mouseDelta: Vec2 = { x: 0, y: 0 };

let panicFrames = 0;   // >0 means currently panicking

function onMouseMove(e: MouseEvent) {
  const rect = canvas!.getBoundingClientRect();
  prevMouse = { ...mouse };
  mouse = { x: e.clientX - rect.left, y: e.clientY - rect.top };
  mouseDelta = sub(mouse, prevMouse);
}

function initSegments() {
  segments = [];
  for (let i = 0; i < NUM_SEGMENTS; i++) {
    segments.push({ pos: { x: pos.x - i * SEGMENT_SPACING, y: pos.y } });
  }
}

function resize() {
  if (!canvas) return;
  canvas.width  = canvas.offsetWidth;
  canvas.height = canvas.offsetHeight;
}

function steer(current: Vec2, desired: Vec2, maxForce: number): Vec2 {
  const target = scale(norm(desired), maxForce * 20);
  const force  = sub(target, current);
  const m      = mag(force);
  if (m > maxForce) return scale(norm(force), maxForce);
  return force;
}

function wallRepulsion(p: Vec2, w: number, h: number, maxForce: number): Vec2 {
  let fx = 0, fy = 0;
  if (p.x < WALL_MARGIN)       fx += Math.pow((WALL_MARGIN - p.x) / WALL_MARGIN, 2);
  if (p.x > w - WALL_MARGIN)   fx -= Math.pow((WALL_MARGIN - (w - p.x)) / WALL_MARGIN, 2);
  if (p.y < WALL_MARGIN)       fy += Math.pow((WALL_MARGIN - p.y) / WALL_MARGIN, 2);
  if (p.y > h - WALL_MARGIN)   fy -= Math.pow((WALL_MARGIN - (h - p.y)) / WALL_MARGIN, 2);
  return { x: fx * maxForce * 4, y: fy * maxForce * 4 };
}

function update() {
  if (!canvas) return;
  const w = canvas.width, h = canvas.height;
  t += 0.016;

  // Detect fast mouse approach → panic
  const toBug = sub(pos, mouse);
  const approachSpeed = dot(norm(toBug), mouseDelta);
  if (approachSpeed > PANIC_THRESHOLD) {
    panicFrames = PANIC_DURATION;
  }
  if (panicFrames > 0) panicFrames--;

  const panic = panicFrames > 0;
  const maxSpeed = panic ? MAX_SPEED_PANIC : MAX_SPEED_NORMAL;
  const maxForce = panic ? MAX_FORCE_PANIC  : MAX_FORCE_NORMAL;

  // Wander
  wanderAngle += (valueNoise(t * 0.8) * 0.04) - 0.02;
  const wanderForce: Vec2 = {
    x: Math.cos(wanderAngle) * maxForce * 0.7,
    y: Math.sin(wanderAngle) * maxForce * 0.7,
  };

  // Mouse zones
  const toMouse = sub(mouse, pos);
  const dist    = mag(toMouse);
  let mouseForce: Vec2 = { x: 0, y: 0 };

  if (dist < CURIOUS_DIST && dist > 1) {
    if (dist > FLEE_DIST) {
      // Curiosity: attracted, but only when calm
      if (!panic) {
        const strength = smoothstep(CURIOUS_DIST, FLEE_DIST, dist);
        mouseForce = scale(steer(vel, toMouse, maxForce), strength * 1.6);
      }
    } else {
      // Flee zone: always active, much stronger when panicking
      const strength     = smoothstep(0, FLEE_DIST, dist);
      const fleeMult     = panic ? 5.0 : 2.8;
      mouseForce = scale(steer(vel, scale(toMouse, -1), maxForce), (1 - strength) * fleeMult + 0.8);
    }
  }

  const wallForce = wallRepulsion(pos, w, h, maxForce);

  let acc = add(wanderForce, mouseForce);
  acc = add(acc, wallForce);

  vel = add(vel, acc);
  const speed = mag(vel);
  if (speed > maxSpeed) vel = scale(norm(vel), maxSpeed);
  if (speed < 0.4)      vel = scale(norm(vel), 0.4);

  pos = add(pos, vel);
  pos.x = Math.max(10, Math.min(w - 10, pos.x));
  pos.y = Math.max(10, Math.min(h - 10, pos.y));

  const targetHeading = Math.atan2(vel.y, vel.x);
  let delta = targetHeading - heading;
  while (delta >  Math.PI) delta -= Math.PI * 2;
  while (delta < -Math.PI) delta += Math.PI * 2;
  // Head turns faster during panic
  heading += delta * (panic ? 0.22 : 0.1);

  segments[0].pos = { ...pos };
  for (let i = 1; i < segments.length; i++) {
    const prev       = segments[i - 1].pos;
    const curr       = segments[i].pos;
    const towardPrev = sub(prev, curr);
    const d          = mag(towardPrev);
    if (d > SEGMENT_SPACING) {
      const target = sub(prev, scale(norm(towardPrev), SEGMENT_SPACING));
      const lerpT  = lerp(0.28, 0.14, i / segments.length);
      segments[i].pos = lerpVec(curr, target, lerpT);
    }
  }
}

function drawChar(
  char: string,
  x: number, y: number,
  angle: number,
  alpha: number,
  size = FONT_SIZE
) {
  if (!ctx) return;
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(angle);
  ctx.globalAlpha = alpha;
  ctx.font = `${size}px monospace`;
  ctx.textAlign    = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle    = '#ffffff';
  ctx.fillText(char, 0, 0);
  ctx.restore();
}

function drawAntenna(
  x: number, y: number,
  headingAngle: number,
  side: number,
  time: number,
  panic: boolean
) {
  if (!ctx) return;
  const agitation = panic ? 0.45 : 0.18;
  const wiggle    = Math.sin(time * (panic ? 9 : 3.5) + side) * agitation;
  const baseAngle = headingAngle + side * 0.45 + wiggle;
  const len1 = 14, len2 = 9;
  const joint = {
    x: x + Math.cos(baseAngle) * len1,
    y: y + Math.sin(baseAngle) * len1,
  };
  const tipAngle = baseAngle + side * 0.55 + wiggle * 0.5;
  const tip = {
    x: joint.x + Math.cos(tipAngle) * len2,
    y: joint.y + Math.sin(tipAngle) * len2,
  };

  ctx.save();
  ctx.globalAlpha = panic ? 0.9 : 0.55;
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth   = 0.8;
  ctx.beginPath();
  ctx.moveTo(x, y);
  ctx.quadraticCurveTo(joint.x, joint.y, tip.x, tip.y);
  ctx.stroke();
  // tip dot as a tiny char
  ctx.restore();
  drawChar('·', tip.x, tip.y, 0, panic ? 0.9 : 0.6, 8);
}

function draw() {
  if (!ctx || !canvas) return;
  ctx.clearRect(0, 0, canvas.width, canvas.height);

  const panic = panicFrames > 0;
  const speed = mag(vel);

  // Draw segments tail→head
  for (let i = segments.length - 1; i >= 0; i--) {
    const seg   = segments[i];
    const alpha = lerp(0.85, 0.2, i / (segments.length - 1));

    // Direction this segment faces (toward the segment ahead of it)
    let segAngle: number;
    if (i === 0) {
      segAngle = heading;
    } else {
      const ahead = segments[i - 1].pos;
      segAngle = Math.atan2(ahead.y - seg.pos.y, ahead.x - seg.pos.x);
    }

    let char: string;
    if (i === 0) {
      // Head: switches on panic
      char = panic ? '!' : '@';
    } else if (i === segments.length - 1) {
      // Tail
      char = '.';
    } else {
      // Body: flickers to '*' during panic based on speed
      char = (panic && speed > MAX_SPEED_PANIC * 0.6) ? '*' : 'o';
    }

    const size = lerp(FONT_SIZE, FONT_SIZE * 0.55, i / (segments.length - 1));
    drawChar(char, seg.pos.x, seg.pos.y, segAngle, alpha, size);
  }

  // Antennae
  drawAntenna(pos.x, pos.y, heading, -1, t, panic);
  drawAntenna(pos.x, pos.y, heading,  1, t, panic);
}

function loop() {
  update();
  draw();
  rafId = requestAnimationFrame(loop);
}

export function init(canvasEl: HTMLCanvasElement): void {
  canvas = canvasEl;
  ctx    = canvas.getContext('2d')!;
  noiseSeed = Math.random() * 1000;

  resize();
  pos = {
    x: canvas.width  / 2 + (Math.random() - 0.5) * 200,
    y: canvas.height / 2 + (Math.random() - 0.5) * 200,
  };
  vel = { x: (Math.random() - 0.5) * 2, y: (Math.random() - 0.5) * 2 };
  heading     = Math.atan2(vel.y, vel.x);
  wanderAngle = heading;
  initSegments();

  window.addEventListener('resize',    resize);
  window.addEventListener('mousemove', onMouseMove);
  rafId = requestAnimationFrame(loop);
}

export function destroy(): void {
  cancelAnimationFrame(rafId);
  window.removeEventListener('resize',    resize);
  window.removeEventListener('mousemove', onMouseMove);
  canvas = null;
  ctx    = null;
}
