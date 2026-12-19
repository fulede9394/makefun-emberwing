// Emberwing Dawn Patrol — thread twelve dawn gates around the Ember Coast
// and bring the little red-and-cream monoplane home to the strip.
// Canvas 2D with a hand-rolled 3D projection: no engine, no network.

import { RUNWAY, RINGS, HOUSES, groundHeight, hash2, compassName, WATER_LEVEL } from './world.js';
import { SoundDeck } from './audio.js';

const canvas = document.getElementById('sky');
const ctx = canvas.getContext('2d');
const statusEl = document.getElementById('status');
const sound = new SoundDeck();

let W = 0, H = 0, DPR = 1;
function resize() {
  DPR = Math.min(window.devicePixelRatio || 1, 2);
  W = window.innerWidth; H = window.innerHeight;
  canvas.width = Math.round(W * DPR);
  canvas.height = Math.round(H * DPR);
  ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
}
window.addEventListener('resize', resize);
resize();

const DEG = Math.PI / 180;
const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
const lerp = (a, b, t) => a + (b - a) * t;
function angDiff(a, b) { let d = (a - b) % 360; if (d > 180) d -= 360; if (d < -180) d += 360; return d; }

// ---------------------------------------------------------------- state
const plane = {};
const game = {
  mode: 'title',           // title | flying | paused | crashed | finished
  view: 'chase',           // chase | cockpit
  ring: 0, score: 0, combo: 0, lastGateAt: -99,
  clock: 0, started: false, message: '', messageUntil: 0,
  crashReason: '', grade: '', landingBonus: 0, timeBonus: 0,
  best: 0, showHelp: false, airborneStart: false, stallWarnAt: 0,
};
try { game.best = Number(localStorage.getItem('emberwing-best') || 0) || 0; } catch { /* private mode */ }

function reset(airborne) {
  game.ring = 0; game.score = 0; game.combo = 0; game.clock = 0;
  game.started = false; game.message = ''; game.crashReason = '';
  game.landingBonus = 0; game.timeBonus = 0; game.airborneStart = !!airborne;
  Object.assign(plane, airborne
    ? { x: 0, y: 190, z: 500, heading: 0, pitch: 0, roll: 0, speed: 58, throttle: 0.72, vspeed: 0, onGround: false, prop: 0 }
    : { x: RUNWAY.x, y: RUNWAY.elevation + 1.6, z: 250, heading: 0, pitch: 0, roll: 0, speed: 0, throttle: 0, vspeed: 0, onGround: true, prop: 0 });
  particles.length = 0;
}
const particles = [];
reset(false);

function say(text, secs = 2.4) {
  game.message = text;
  game.messageUntil = performance.now() / 1000 + secs;
  statusEl.textContent = text;
}

// ---------------------------------------------------------------- input
const keys = new Set();
const mouse = { x: 0.5, y: 0.5, seen: false, down: false };
let buttons = [];

window.addEventListener('keydown', (e) => {
  const k = e.key.toLowerCase();
  if (['arrowup', 'arrowdown', 'arrowleft', 'arrowright', ' '].includes(k)) e.preventDefault();
  if (e.repeat) return;
  keys.add(k);
  sound.wake();
  if (game.mode === 'title') {
    if (k === 'enter' || k === ' ') startFlight(false);
    else if (k === 'f') startFlight(true);
    else if (k === 'h') game.showHelp = !game.showHelp;
  } else if (game.mode === 'flying') {
    if (k === 'p' || k === 'escape') { game.mode = 'paused'; sound.setFlight(0, 0, false); }
    else if (k === 'c') game.view = game.view === 'chase' ? 'cockpit' : 'chase';
    else if (k === 'm') { sound.muted = !sound.muted; say(sound.muted ? 'Sound off' : 'Sound on', 1.2); }
    else if (k === 'r') startFlight(game.airborneStart);
  } else if (game.mode === 'paused') {
    if (k === 'p' || k === 'escape' || k === 'enter') game.mode = 'flying';
    else if (k === 'r') startFlight(game.airborneStart);
  } else if (game.mode === 'crashed' || game.mode === 'finished') {
    if (k === 'r' || k === 'enter' || k === ' ') startFlight(game.airborneStart);
    else if (k === 't') { game.mode = 'title'; reset(false); }
  }
});
window.addEventListener('keyup', (e) => keys.delete(e.key.toLowerCase()));
canvas.addEventListener('pointermove', (e) => {
  mouse.x = e.clientX / W; mouse.y = e.clientY / H; mouse.seen = true;
});
canvas.addEventListener('pointerdown', (e) => {
  sound.wake();
  mouse.down = true;
  const hit = buttons.find((b) => e.clientX >= b.x && e.clientX <= b.x + b.w && e.clientY >= b.y && e.clientY <= b.y + b.h);
  if (hit) hit.act();
});
window.addEventListener('pointerup', () => { mouse.down = false; });
canvas.addEventListener('wheel', (e) => {
  if (game.mode !== 'flying') return;
  e.preventDefault();
  plane.throttle = clamp(plane.throttle - Math.sign(e.deltaY) * 0.06, 0, 1);
}, { passive: false });

function startFlight(airborne) {
  reset(airborne);
  game.mode = 'flying';
  sound.wake();
  say(airborne ? 'Airborne! Thread the gold gates, then land on the strip.' : 'Throttle up with Shift — rotate at 65 knots.', 3.2);
}

// ---------------------------------------------------------------- physics
function step(dt) {
  const p = plane;
  const keyPitch = (keys.has('arrowup') || keys.has('w') ? 1 : 0) - (keys.has('arrowdown') || keys.has('s') ? 1 : 0);
  const keyRoll = (keys.has('arrowright') || keys.has('d') ? 1 : 0) - (keys.has('arrowleft') || keys.has('a') ? 1 : 0);
  const keyYaw = (keys.has('e') ? 1 : 0) - (keys.has('q') ? 1 : 0);
  if (keys.has('shift')) p.throttle = clamp(p.throttle + dt * 0.55, 0, 1);
  if (keys.has('control')) p.throttle = clamp(p.throttle - dt * 0.55, 0, 1);

  // Mouse is a gentle virtual stick; keys take over while held.
  let wantPitch = keyPitch, wantRoll = keyRoll;
  if (!keyPitch && !keyRoll && mouse.seen && !p.onGround) {
    wantRoll = clamp((mouse.x - 0.5) * 2.6, -1, 1);
    wantPitch = clamp((0.5 - mouse.y) * 2.2, -1, 1);
    if (Math.abs(wantRoll) < 0.07) wantRoll = 0;
    if (Math.abs(wantPitch) < 0.07) wantPitch = 0;
  }

  const authority = clamp(p.speed / 42, 0.25, 1.15);
  if (p.onGround) {
    p.roll = lerp(p.roll, 0, dt * 6);
    p.heading += keyYaw * dt * clamp(p.speed / 14, 0, 1) * 26;
    if (wantPitch > 0 && p.speed > 31) p.pitch = clamp(p.pitch + dt * 0.5, 0, 0.24);
    else p.pitch = lerp(p.pitch, 0, dt * 4);
  } else {
    p.roll = clamp(p.roll + wantRoll * dt * 2.5 * authority, -1.25, 1.25);
    if (!wantRoll) p.roll = lerp(p.roll, 0, dt * 0.9);
    p.pitch = clamp(p.pitch + wantPitch * dt * 0.85 * authority, -0.62, 0.58);
    if (!wantPitch) p.pitch = lerp(p.pitch, clamp(p.pitch, -0.06, 0.1), dt * 0.35);
    const turn = Math.tan(p.roll) * 9.81 / Math.max(p.speed, 18) / DEG;
    p.heading += (turn + keyYaw * 9) * dt;
  }
  p.heading = ((p.heading % 360) + 360) % 360;

  // Energy: thrust, drag, and gravity trading speed for height.
  const thrust = p.throttle * 15.5;
  const drag = 0.0019 * p.speed * p.speed + (p.onGround ? 2.6 + p.speed * 0.07 : 0);
  const brake = keys.has(' ') ? 7 : 0;
  p.speed = clamp(p.speed + (thrust - drag - brake - 9.81 * Math.sin(p.pitch)) * dt, 0, 118);

  const stallSpeed = 27;
  const stalled = !p.onGround && p.speed < stallSpeed;
  if (stalled) {
    p.pitch = lerp(p.pitch, -0.34, dt * 1.6);
    if (performance.now() / 1000 - game.stallWarnAt > 0.55) { game.stallWarnAt = performance.now() / 1000; sound.stallWarn(); }
  }

  const h = p.heading * DEG;
  const vx = Math.sin(h) * Math.cos(p.pitch) * p.speed;
  const vz = -Math.cos(h) * Math.cos(p.pitch) * p.speed;
  let vy = Math.sin(p.pitch) * p.speed;
  if (stalled) vy -= (stallSpeed - p.speed) * 0.55;
  if (!p.onGround && p.speed < 40) vy -= (40 - p.speed) * 0.09;   // mushy at low speed
  const prev = { x: p.x, y: p.y, z: p.z };
  p.x += vx * dt; p.z += vz * dt; p.y += vy * dt;
  p.vspeed = vy;
  p.prop += dt * (4 + p.throttle * 46);
  if (p.throttle > 0.08 || p.speed > 4) game.started = true;
  if (game.started) game.clock += dt;

  // Exhaust puffs and wingtip ribbons.
  if (Math.random() < dt * (6 + p.throttle * 22)) {
    particles.push({ x: p.x, y: p.y - 0.4, z: p.z, vx: -vx * 0.25, vy: 1.2, vz: -vz * 0.25, life: 0, ttl: 1.1, size: 1.4, kind: 'puff' });
  }
  if (!p.onGround && (Math.abs(p.roll) > 0.62 || p.pitch > 0.34) && Math.random() < dt * 40) {
    const side = Math.random() < 0.5 ? -1 : 1;
    particles.push({ x: p.x + Math.cos(h) * side * 7.4, y: p.y, z: p.z + Math.sin(h) * side * 7.4, vx: 0, vy: -0.4, vz: 0, life: 0, ttl: 1.6, size: 1, kind: 'ribbon' });
  }
  for (const pt of particles) { pt.life += dt; pt.x += pt.vx * dt; pt.y += pt.vy * dt; pt.z += pt.vz * dt; }
  for (let i = particles.length - 1; i >= 0; i--) if (particles[i].life > particles[i].ttl) particles.splice(i, 1);

  checkRing(prev);
  checkGround();
  sound.setFlight(p.throttle, p.speed, game.mode === 'flying');
}

function checkRing(prev) {
  if (game.ring >= RINGS.length || plane.onGround) return;
  const r = RINGS[game.ring];
  const n = { x: Math.sin(r.heading * DEG), z: -Math.cos(r.heading * DEG) };
  const d0 = (prev.x - r.x) * n.x + (prev.z - r.z) * n.z;
  const d1 = (plane.x - r.x) * n.x + (plane.z - r.z) * n.z;
  if (d0 === d1 || (d0 < 0) === (d1 < 0)) return;
  const t = d0 / (d0 - d1);
  const cx = lerp(prev.x, plane.x, t), cy = lerp(prev.y, plane.y, t), cz = lerp(prev.z, plane.z, t);
  const off = Math.hypot(cx - r.x, cy - r.y, cz - r.z);
  if (off > r.radius) return;
  const quick = game.clock - game.lastGateAt < 26;
  game.combo = quick ? game.combo + 1 : 0;
  game.lastGateAt = game.clock;
  const gained = 1000 + game.combo * 150 + Math.round((1 - off / r.radius) * 250);
  game.score += gained;
  game.ring++;
  sound.gate(game.combo);
  say(game.ring >= RINGS.length
    ? `All gates threaded! +${gained} — now bring her home to the strip.`
    : `Gate ${game.ring} of ${RINGS.length}  +${gained}${game.combo ? `  combo x${game.combo + 1}` : ''}`, 2.2);
}

function onRunway(x, z) {
  return Math.abs(x - RUNWAY.x) < RUNWAY.width / 2 + 4 && Math.abs(z - RUNWAY.z) < RUNWAY.length / 2 + 10;
}

function checkGround() {
  const p = plane;
  const ground = groundHeight(p.x, p.z);
  const floor = Math.max(ground, WATER_LEVEL) + 1.6;
  if (p.onGround) {
    p.y = floor;
    if (p.pitch > 0.1 && p.speed > 33) { p.onGround = false; say('Airborne — climb out and chase the gold gate.', 2); }
    else if (game.started && p.speed < 2.5 && p.throttle < 0.25 && game.ring >= RINGS.length) finishFlight();
    else if (game.started && p.speed < 2.5 && p.throttle < 0.25 && game.clock > 20 && !onRunway(p.x, p.z)) finishFlight();
    return;
  }
  if (p.y > floor) return;
  const aligned = Math.abs(angDiff(p.heading, 0)) < 28 || Math.abs(angDiff(p.heading, 180)) < 28;
  const gentle = p.vspeed > -7.5 && Math.abs(p.roll) < 0.38 && p.pitch > -0.22;
  if (ground < WATER_LEVEL + 0.5) return crash('You ditched in the lake. The Emberwing makes a poor boat.');
  if (onRunway(p.x, p.z) && gentle && aligned && p.speed < 82) {
    p.onGround = true; p.y = floor; p.pitch = 0; p.roll = 0;
    sound.touchdown();
    if (game.ring >= RINGS.length) {
      game.landingBonus = Math.round(1200 + Math.max(0, 500 - Math.abs(p.vspeed) * 70));
      say('Touchdown! Roll out and stop on the strip.', 2.6);
    } else say('Touchdown. Take off again — gates remain.', 2.4);
    return;
  }
  if (!onRunway(p.x, p.z) && gentle && p.speed < 42) {
    p.onGround = true; p.y = floor; p.pitch = 0; p.roll = 0;
    sound.touchdown();
    say('Rough-field landing. Throttle up to fly again, or stop to end the patrol.', 3);
    return;
  }
  crash(onRunway(p.x, p.z)
    ? 'You arrived too fast and too steep — the strip is unforgiving.'
    : 'You flew into the Ember Coast. The hills were there first.');
}

function crash(reason) {
  game.mode = 'crashed';
  game.crashReason = reason;
  sound.crash();
  sound.setFlight(0, 0, false);
  statusEl.textContent = reason;
}

function finishFlight() {
  game.mode = 'finished';
  const allGates = game.ring >= RINGS.length;
  game.timeBonus = allGates ? Math.max(0, Math.round((420 - game.clock) * 6)) : 0;
  game.score += game.landingBonus + game.timeBonus;
  game.grade = !allGates ? '—' : game.score >= 17500 ? 'S' : game.score >= 15000 ? 'A' : game.score >= 12500 ? 'B' : 'C';
  if (game.score > game.best) {
    game.best = game.score;
    try { localStorage.setItem('emberwing-best', String(game.best)); } catch { /* ignore */ }
  }
  sound.fanfare();
  sound.setFlight(0, 0, false);
  statusEl.textContent = `Patrol complete. Score ${game.score}.`;
}

// ---------------------------------------------------------------- camera
function camera() {
  const p = plane;
  const h = p.heading * DEG;
  const camPitch = game.view === 'cockpit' ? p.pitch : p.pitch * 0.55 - 0.045;
  const fwd = { x: Math.sin(h) * Math.cos(camPitch), y: Math.sin(camPitch), z: -Math.cos(h) * Math.cos(camPitch) };
  const back = game.view === 'cockpit' ? -1.5 : 27;
  const lift = game.view === 'cockpit' ? 1.1 : 7.5;
  const pos = { x: p.x - fwd.x * back, y: p.y - fwd.y * back + lift, z: p.z - fwd.z * back };
  const rollTilt = game.view === 'cockpit' ? p.roll : p.roll * 0.42;
  let right = { x: Math.cos(h), y: 0, z: Math.sin(h) };
  let up = {
    x: right.y * fwd.z - right.z * fwd.y,
    y: right.z * fwd.x - right.x * fwd.z,
    z: right.x * fwd.y - right.y * fwd.x,
  };
  const cr = Math.cos(rollTilt), sr = Math.sin(rollTilt);
  const r2 = { x: right.x * cr + up.x * sr, y: right.y * cr + up.y * sr, z: right.z * cr + up.z * sr };
  const u2 = { x: up.x * cr - right.x * sr, y: up.y * cr - right.y * sr, z: up.z * cr - right.z * sr };
  right = r2; up = u2;
  const f = Math.min(W, H) * 1.02;
  return {
    pos, fwd, right, up, f,
    project(x, y, z) {
      const dx = x - pos.x, dy = y - pos.y, dz = z - pos.z;
      const cz = dx * fwd.x + dy * fwd.y + dz * fwd.z;
      if (cz < 2.5) return null;
      const cx = dx * right.x + dy * right.y + dz * right.z;
      const cy = dx * up.x + dy * up.y + dz * up.z;
      return { x: W / 2 + cx * f / cz, y: H / 2 - cy * f / cz, z: cz, s: f / cz };
    },
  };
}

// ---------------------------------------------------------------- drawing
const HORIZON = [255, 178, 107];
function fogged(rgb, dist) {
  const t = clamp(1 - Math.exp(-dist / 2150), 0, 0.92);
  return `rgb(${rgb.map((c, i) => Math.round(lerp(c, HORIZON[i], t))).join(',')})`;
}

function drawSky(cam) {
  const g = ctx.createLinearGradient(0, 0, 0, H);
  g.addColorStop(0, '#26335e');
  g.addColorStop(0.38, '#5d6aa8');
  g.addColorStop(0.62, '#c97e7d');
  g.addColorStop(0.78, '#ffb26b');
  g.addColorStop(1, '#ffd9a0');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, W, H);
  // Fading stars up top.
  ctx.fillStyle = 'rgba(255,255,255,0.55)';
  for (let i = 0; i < 70; i++) {
    const sx = hash2(i, 5) * W, sy = hash2(i, 9) * H * 0.3;
    ctx.globalAlpha = 0.16 + hash2(i, 3) * 0.4;
    ctx.fillRect(sx, sy, 1.6, 1.6);
  }
  ctx.globalAlpha = 1;
  // The rising sun, east-north-east and low.
  const sunDir = { x: Math.sin(72 * DEG), y: 0.1, z: -Math.cos(72 * DEG) };
  const sp = cam.project(cam.pos.x + sunDir.x * 9000, cam.pos.y + sunDir.y * 9000, cam.pos.z + sunDir.z * 9000);
  if (sp) {
    const glow = ctx.createRadialGradient(sp.x, sp.y, 4, sp.x, sp.y, H * 0.55);
    glow.addColorStop(0, 'rgba(255,236,190,0.95)');
    glow.addColorStop(0.12, 'rgba(255,190,110,0.55)');
    glow.addColorStop(1, 'rgba(255,160,90,0)');
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, W, H);
    ctx.fillStyle = '#fff3d0';
    ctx.beginPath(); ctx.arc(sp.x, sp.y, H * 0.038, 0, Math.PI * 2); ctx.fill();
  }
}

function cellColour(cx, cz, h, slope) {
  if (h < WATER_LEVEL + 0.6) return [64, 116, 158];                    // lake
  if (h < WATER_LEVEL + 3.2) return [214, 190, 140];                   // shore sand
  if (h > 400) return [238, 240, 246];                                 // snow
  if (h > 300 || slope > 0.85) return [128, 116, 112];                 // rock
  if (h > 190) return [92, 110, 78];                                   // high pasture
  if (h > 95) return [66, 104, 62];                                    // forest belt
  const field = hash2(Math.floor(cx / 300), Math.floor(cz / 300));
  if (field < 0.34) return [116, 158, 74];                             // meadow
  if (field < 0.58) return [196, 170, 92];                             // wheat
  if (field < 0.8) return [88, 138, 70];                               // crop green
  return [150, 132, 84];                                               // fallow
}

function drawTerrain(cam) {
  const step = 110, extent = 2500;
  const gx = Math.round(plane.x / step) * step, gz = Math.round(plane.z / step) * step;
  const cells = [];
  for (let iz = -extent; iz < extent; iz += step) {
    for (let ix = -extent; ix < extent; ix += step) {
      const x0 = gx + ix, z0 = gz + iz;
      const cx = x0 + step / 2, cz = z0 + step / 2;
      const dist = Math.hypot(cx - cam.pos.x, cz - cam.pos.z);
      if (dist > extent + step) continue;
      cells.push({ x0, z0, cx, cz, dist });
    }
  }
  cells.sort((a, b) => b.dist - a.dist);
  for (const c of cells) {
    const corners = [
      [c.x0, c.z0], [c.x0 + step, c.z0], [c.x0 + step, c.z0 + step], [c.x0, c.z0 + step],
    ].map(([x, z]) => {
      const h = groundHeight(x, z);
      return { p: cam.project(x, Math.max(h, WATER_LEVEL - 0.4), z), h };
    });
    if (corners.some((k) => !k.p)) continue;
    const hs = corners.map((k) => k.h);
    const hAvg = hs.reduce((a, b) => a + b, 0) / 4;
    const slope = (Math.max(...hs) - Math.min(...hs)) / step;
    let rgb = cellColour(c.cx, c.cz, hAvg, slope);
    // Dawn shading: east-facing slopes catch the light.
    const shade = clamp(1 + (hs[0] + hs[3] - hs[1] - hs[2]) / step * 0.55, 0.72, 1.22);
    rgb = rgb.map((v) => clamp(v * shade, 0, 255));
    ctx.fillStyle = fogged(rgb, c.dist);
    ctx.strokeStyle = ctx.fillStyle;
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    corners.forEach((k, i) => i ? ctx.lineTo(k.p.x, k.p.y) : ctx.moveTo(k.p.x, k.p.y));
    ctx.closePath();
    ctx.fill();
    ctx.stroke();   // stitch the seams so the patchwork has no hairlines
  }
}

function quad(cam, pts, fill) {
  const ps = pts.map(([x, y, z]) => cam.project(x, y, z));
  if (ps.some((p) => !p)) return null;
  ctx.fillStyle = fill;
  ctx.beginPath();
  ps.forEach((p, i) => i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y));
  ctx.closePath(); ctx.fill();
  return ps;
}

function drawRunway(cam) {
  const { x, z, length, width, elevation } = RUNWAY;
  const y = elevation + 0.25, hw = width / 2, hl = length / 2;
  quad(cam, [[x - hw - 9, y - 0.1, z - hl - 14], [x + hw + 9, y - 0.1, z - hl - 14], [x + hw + 9, y - 0.1, z + hl + 14], [x - hw - 9, y - 0.1, z + hl + 14]], '#8a7f63');
  quad(cam, [[x - hw, y, z - hl], [x + hw, y, z - hl], [x + hw, y, z + hl], [x - hw, y, z + hl]], '#3c4149');
  // Threshold piano keys and centreline dashes.
  ctx.fillStyle = '#e8e6da';
  for (const end of [-1, 1]) {
    for (let i = -2; i <= 2; i++) {
      quad(cam, [
        [x + i * 8 - 2.2, y + 0.06, z + end * (hl - 26)], [x + i * 8 + 2.2, y + 0.06, z + end * (hl - 26)],
        [x + i * 8 + 2.2, y + 0.06, z + end * (hl - 6)], [x + i * 8 - 2.2, y + 0.06, z + end * (hl - 6)],
      ], '#e8e6da');
    }
  }
  for (let d = -hl + 60; d < hl - 50; d += 56) {
    quad(cam, [[x - 1.1, y + 0.06, z + d], [x + 1.1, y + 0.06, z + d], [x + 1.1, y + 0.06, z + d + 30], [x - 1.1, y + 0.06, z + d + 30]], '#f2eeda');
  }
  // Edge lights, still burning at dawn.
  for (let d = -hl; d <= hl; d += 52) {
    for (const side of [-1, 1]) {
      const p = cam.project(x + side * (hw + 3), y + 0.8, z + d);
      if (!p) continue;
      ctx.fillStyle = '#ffd98a';
      ctx.beginPath(); ctx.arc(p.x, p.y, clamp(p.s * 0.55, 1, 4.5), 0, Math.PI * 2); ctx.fill();
    }
  }
  // Hangar and tower.
  drawBox(cam, x + 105, elevation, z + 150, 54, 17, 40, '#9a5a44', '#6e3f30');
  drawBox(cam, x + 150, elevation, z - 60, 16, 34, 16, '#cfd4d8', '#5d7d8c');
  drawBox(cam, x - 120, elevation, z - 180, 40, 13, 30, '#7d8a99', '#4c5a68');
}

function drawBox(cam, x, baseY, z, w, h, d, wall, roof) {
  const hw = w / 2, hd = d / 2, top = baseY + h;
  quad(cam, [[x - hw, baseY, z + hd], [x + hw, baseY, z + hd], [x + hw, top, z + hd], [x - hw, top, z + hd]], wall);
  quad(cam, [[x + hw, baseY, z + hd], [x + hw, baseY, z - hd], [x + hw, top, z - hd], [x + hw, top, z + hd]], shadeHex(wall, 0.78));
  quad(cam, [[x - hw - 2, top, z - hd - 2], [x + hw + 2, top, z - hd - 2], [x + hw + 2, top, z + hd + 2], [x - hw - 2, top, z + hd + 2]], roof);
}

function shadeHex(hex, k) {
  const n = parseInt(hex.slice(1), 16);
  const r = clamp(((n >> 16) & 255) * k, 0, 255), g = clamp(((n >> 8) & 255) * k, 0, 255), b = clamp((n & 255) * k, 0, 255);
  return `rgb(${r | 0},${g | 0},${b | 0})`;
}

function drawScenery(cam, now) {
  // Pine trees on a hashed lattice.
  const step = 95, range = 1500;
  const gx = Math.round(plane.x / step), gz = Math.round(plane.z / step);
  const trees = [];
  for (let iz = -range / step; iz <= range / step; iz++) {
    for (let ix = -range / step; ix <= range / step; ix++) {
      const cellX = gx + ix, cellZ = gz + iz;
      const r = hash2(cellX, cellZ);
      if (r > 0.42) continue;
      const x = cellX * step + (hash2(cellX, cellZ + 500) - 0.5) * 70;
      const z = cellZ * step + (hash2(cellX + 500, cellZ) - 0.5) * 70;
      if (Math.abs(x) < 190 && Math.abs(z) < 480) continue;      // keep the strip clear
      const h = groundHeight(x, z);
      if (h < WATER_LEVEL + 6 || h > 250) continue;
      const dist = Math.hypot(x - cam.pos.x, z - cam.pos.z);
      trees.push({ x, z, h, dist, size: 11 + r * 16 });
    }
  }
  trees.sort((a, b) => b.dist - a.dist);
  for (const t of trees.slice(0, 340)) {
    const base = cam.project(t.x, t.h, t.z);
    const top = cam.project(t.x, t.h + t.size, t.z);
    if (!base || !top) continue;
    const wdt = Math.max(1.2, t.size * 0.34 * base.s);
    ctx.fillStyle = fogged([38, 74, 44], t.dist);
    ctx.beginPath();
    ctx.moveTo(top.x, top.y);
    ctx.lineTo(base.x - wdt, base.y);
    ctx.lineTo(base.x + wdt, base.y);
    ctx.closePath(); ctx.fill();
  }
  // Farmhouses near the strip.
  for (const house of HOUSES) {
    const base = groundHeight(house.x, house.z);
    drawBox(cam, house.x, base, house.z, 17, 9, 13, house.hue > 0.5 ? '#e3d5bd' : '#c9b8a6', house.hue > 0.5 ? '#a34a38' : '#6b4a3a');
  }
  // Dawn clouds: soft billboards drifting slowly east.
  for (let i = 0; i < 26; i++) {
    const cx = ((hash2(i, 41) * 9000 - 4500 + now * 3 + 4500) % 9000) - 4500 + Math.round(plane.x / 9000) * 9000;
    const cz = hash2(i, 43) * 9000 - 4500 + Math.round(plane.z / 9000) * 9000;
    const cy = 520 + hash2(i, 47) * 260;
    const p = cam.project(cx, cy, cz);
    if (!p || p.z > 7000) continue;
    const wdt = clamp(380 * p.s, 20, 460), hgt = wdt * 0.13;
    // Three overlapping puffs, lit pink from underneath by the sunrise.
    for (const [ox, oy, k] of [[-0.24, 0.1, 0.62], [0.05, -0.12, 1], [0.3, 0.14, 0.55]]) {
      const grad = ctx.createRadialGradient(p.x + ox * wdt, p.y + oy * hgt, 2, p.x + ox * wdt, p.y + oy * hgt, wdt * k / 2);
      grad.addColorStop(0, 'rgba(255,214,196,0.34)');
      grad.addColorStop(0.65, 'rgba(255,190,175,0.16)');
      grad.addColorStop(1, 'rgba(255,180,170,0)');
      ctx.fillStyle = grad;
      ctx.beginPath(); ctx.ellipse(p.x + ox * wdt, p.y + oy * hgt, wdt * k / 2, hgt * k, 0, 0, Math.PI * 2); ctx.fill();
    }
  }
}

function drawRings(cam, now) {
  RINGS.forEach((r, i) => {
    const done = i < game.ring, next = i === game.ring;
    if (done && game.ring - i > 1) return;
    const n = { x: Math.sin(r.heading * DEG), z: -Math.cos(r.heading * DEG) };
    const side = { x: Math.cos(r.heading * DEG), z: Math.sin(r.heading * DEG) };
    if (next) {
      // A pillar of light so the next gate reads from across the coast.
      const pulse = 0.16 + 0.07 * Math.sin(now * 3.2);
      quad(cam, [
        [r.x - side.x * 3, r.y - r.radius, r.z - side.z * 3], [r.x + side.x * 3, r.y - r.radius, r.z + side.z * 3],
        [r.x + side.x * 3, r.y + 260, r.z + side.z * 3], [r.x - side.x * 3, r.y + 260, r.z - side.z * 3],
      ], `rgba(255,205,92,${pulse})`);
    }
    ctx.beginPath();
    let pen = false, scale = 0;
    for (let s = 0; s <= 44; s++) {
      const a = s / 44 * Math.PI * 2;
      const px = r.x + side.x * Math.cos(a) * r.radius;
      const py = r.y + Math.sin(a) * r.radius;
      const pz = r.z + side.z * Math.cos(a) * r.radius;
      const p = cam.project(px, py, pz);
      if (!p) { pen = false; continue; }
      scale = p.s;
      if (!pen) { ctx.moveTo(p.x, p.y); pen = true; } else ctx.lineTo(p.x, p.y);
    }
    ctx.strokeStyle = done ? 'rgba(120,230,160,0.5)' : next ? '#ffd166' : 'rgba(94,234,212,0.75)';
    ctx.lineWidth = clamp(2.6 * scale, 1.6, 15);
    ctx.shadowColor = next ? 'rgba(255,180,60,0.9)' : 'transparent';
    ctx.shadowBlur = next ? 18 : 0;
    ctx.stroke();
    ctx.shadowBlur = 0;
    void n;
  });
}

function drawParticles(cam) {
  for (const pt of particles) {
    const p = cam.project(pt.x, pt.y, pt.z);
    if (!p) continue;
    const a = 1 - pt.life / pt.ttl;
    ctx.fillStyle = pt.kind === 'puff' ? `rgba(240,235,230,${a * 0.32})` : `rgba(255,255,255,${a * 0.4})`;
    ctx.beginPath();
    ctx.arc(p.x, p.y, clamp(pt.size * (1 + pt.life * 2.2) * p.s, 1, 26), 0, Math.PI * 2);
    ctx.fill();
  }
}

// The Emberwing herself, seen from the chase camera: cream fuselage, ember
// wings, a spinning prop and lit navigation lamps.
function drawPlane(now) {
  if (game.view === 'cockpit') return drawCockpit(now);
  const p = plane;
  const cx = W / 2, cy = H * 0.615 - Math.sin(p.pitch) * H * 0.05;
  const s = Math.min(W, H) / 640;
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(p.roll * 0.92);
  ctx.scale(s, s);
  const squash = 1 - Math.abs(Math.sin(p.pitch)) * 0.35;

  // Main wing (behind the fuselage from this angle).
  const wing = ctx.createLinearGradient(-215, 0, 215, 0);
  wing.addColorStop(0, '#b33a2b'); wing.addColorStop(0.5, '#e4572e'); wing.addColorStop(1, '#b33a2b');
  ctx.fillStyle = wing;
  ctx.beginPath();
  ctx.moveTo(-218, 16 * squash);
  ctx.quadraticCurveTo(-120, -14 * squash, -34, -8 * squash);
  ctx.lineTo(34, -8 * squash);
  ctx.quadraticCurveTo(120, -14 * squash, 218, 16 * squash);
  ctx.quadraticCurveTo(120, 30 * squash, 30, 26 * squash);
  ctx.lineTo(-30, 26 * squash);
  ctx.quadraticCurveTo(-120, 30 * squash, -218, 16 * squash);
  ctx.closePath(); ctx.fill();
  // Cream wing stripes and registration.
  ctx.fillStyle = 'rgba(250,240,220,0.92)';
  for (const side of [-1, 1]) {
    ctx.save();
    ctx.translate(side * 150, 8 * squash);
    ctx.rotate(side * 0.05);
    ctx.fillRect(-46, -4, 92, 7);
    ctx.restore();
  }
  ctx.fillStyle = 'rgba(60,26,20,0.85)';
  ctx.font = 'bold 17px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('EW-01', 150, 24 * squash);
  // Aileron hinge lines.
  ctx.strokeStyle = 'rgba(90,30,20,0.5)';
  ctx.lineWidth = 2;
  for (const side of [-1, 1]) {
    ctx.beginPath();
    ctx.moveTo(side * 96, 20 * squash);
    ctx.lineTo(side * 205, 15 * squash);
    ctx.stroke();
  }

  // Tailplane and fin (nearest the camera).
  ctx.fillStyle = '#c9452c';
  ctx.beginPath();
  ctx.moveTo(-86, 74); ctx.quadraticCurveTo(0, 58, 86, 74);
  ctx.quadraticCurveTo(40, 90, 0, 88); ctx.quadraticCurveTo(-40, 90, -86, 74);
  ctx.closePath(); ctx.fill();

  // Fuselage tapering away to the cowling.
  const body = ctx.createLinearGradient(0, -70, 0, 92);
  body.addColorStop(0, '#f3e3c2'); body.addColorStop(0.55, '#ecd3a8'); body.addColorStop(1, '#d9b57e');
  ctx.fillStyle = body;
  ctx.beginPath();
  ctx.moveTo(-17, -58);
  ctx.quadraticCurveTo(-24, -6, -15, 52);
  ctx.quadraticCurveTo(-9, 86, 0, 90);
  ctx.quadraticCurveTo(9, 86, 15, 52);
  ctx.quadraticCurveTo(24, -6, 17, -58);
  ctx.quadraticCurveTo(0, -70, -17, -58);
  ctx.closePath(); ctx.fill();
  // Ember cheatline.
  ctx.strokeStyle = '#c9452c';
  ctx.lineWidth = 5;
  ctx.beginPath();
  ctx.moveTo(-19, 6); ctx.quadraticCurveTo(-16, 48, -8, 80);
  ctx.moveTo(19, 6); ctx.quadraticCurveTo(16, 48, 8, 80);
  ctx.stroke();
  // The fin rises behind the canopy, cream flash and all — the first thing
  // the chase camera should read as "aeroplane".
  ctx.fillStyle = '#e4572e';
  ctx.beginPath();
  ctx.moveTo(-8, 86); ctx.quadraticCurveTo(-11, 26, -2, -2);
  ctx.quadraticCurveTo(3, -12, 7, 2); ctx.quadraticCurveTo(11, 34, 8, 86);
  ctx.closePath(); ctx.fill();
  ctx.fillStyle = '#f7ead2';
  ctx.beginPath();
  ctx.moveTo(-6, 34); ctx.quadraticCurveTo(-2, 4, 4, 10); ctx.lineTo(6, 44); ctx.lineTo(-5, 46);
  ctx.closePath(); ctx.fill();
  ctx.fillStyle = '#a83a28';
  ctx.beginPath(); ctx.arc(0, 62, 4.6, 0, Math.PI * 2); ctx.fill();
  // Canopy glass with dawn reflection.
  const glass = ctx.createLinearGradient(-14, -46, 14, 4);
  glass.addColorStop(0, '#bfe3f2'); glass.addColorStop(0.5, '#4d7fa8'); glass.addColorStop(1, '#2c4a6b');
  ctx.fillStyle = glass;
  ctx.beginPath();
  ctx.ellipse(0, -22, 13.5, 27, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,0.5)';
  ctx.beginPath(); ctx.ellipse(-5, -34, 4, 11, -0.35, 0, Math.PI * 2); ctx.fill();

  // Cowling and spinning propeller.
  ctx.fillStyle = '#a83a28';
  ctx.beginPath(); ctx.ellipse(0, -62, 19, 12, 0, 0, Math.PI * 2); ctx.fill();
  const blur = 0.1 + plane.throttle * 0.22;
  ctx.fillStyle = `rgba(40,36,34,${blur})`;
  ctx.beginPath(); ctx.ellipse(0, -66, 74, 13, 0, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = `rgba(30,28,28,${0.35 + plane.throttle * 0.3})`;
  ctx.lineWidth = 6;
  for (let i = 0; i < 2; i++) {
    const a = plane.prop + i * Math.PI;
    ctx.beginPath();
    ctx.moveTo(Math.cos(a) * -70, -66 + Math.sin(a) * 10);
    ctx.lineTo(Math.cos(a) * 70, -66 - Math.sin(a) * 10);
    ctx.stroke();
  }
  ctx.fillStyle = '#f7ead2';
  ctx.beginPath(); ctx.ellipse(0, -66, 7, 6, 0, 0, Math.PI * 2); ctx.fill();

  // Navigation lamps: red left, green right, white strobe on the tail.
  const blink = (now % 1.1) < 0.09;
  lamp(-218, 15 * squash, '#ff4d4d', true);
  lamp(218, 15 * squash, '#3dff7a', true);
  lamp(0, 88, '#ffffff', blink);
  ctx.restore();

  function lamp(x, y, colour, on) {
    if (!on) return;
    const g = ctx.createRadialGradient(x, y, 1, x, y, 17);
    g.addColorStop(0, colour);
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g;
    ctx.beginPath(); ctx.arc(x, y, 17, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#fff';
    ctx.beginPath(); ctx.arc(x, y, 2.6, 0, Math.PI * 2); ctx.fill();
  }
}

function drawCockpit(now) {
  // Nose and cowling low in frame; the panel is the HUD below.
  const cx = W / 2, base = H * 0.86, s = Math.min(W, H) / 640;
  ctx.save();
  ctx.translate(cx, base);
  ctx.rotate(plane.roll * 0.25);
  ctx.scale(s, s);
  ctx.fillStyle = '#a83a28';
  ctx.beginPath();
  ctx.moveTo(-120, 130); ctx.quadraticCurveTo(-70, -46, 0, -58);
  ctx.quadraticCurveTo(70, -46, 120, 130); ctx.closePath(); ctx.fill();
  ctx.fillStyle = `rgba(40,36,34,${0.1 + plane.throttle * 0.2})`;
  ctx.beginPath(); ctx.ellipse(0, -62, 150, 20, 0, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#f7ead2';
  ctx.beginPath(); ctx.ellipse(0, -62, 10, 8, 0, 0, Math.PI * 2); ctx.fill();
  ctx.restore();
  void now;
}

// ---------------------------------------------------------------- HUD
function panel(x, y, w, h, r = 14) {
  ctx.fillStyle = 'rgba(16,22,38,0.72)';
  ctx.strokeStyle = 'rgba(255,209,102,0.35)';
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
  ctx.fill(); ctx.stroke();
}

function dial(cx, cy, r, frac, label, value, colour) {
  ctx.fillStyle = 'rgba(10,14,26,0.9)';
  ctx.strokeStyle = 'rgba(255,255,255,0.25)';
  ctx.lineWidth = 1.4;
  ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
  for (let i = 0; i <= 10; i++) {
    const a = (135 + i * 27) * DEG;
    ctx.strokeStyle = i % 5 === 0 ? '#ffd166' : 'rgba(255,255,255,0.45)';
    ctx.lineWidth = i % 5 === 0 ? 2.2 : 1.1;
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(a) * r * 0.8, cy + Math.sin(a) * r * 0.8);
    ctx.lineTo(cx + Math.cos(a) * r * 0.93, cy + Math.sin(a) * r * 0.93);
    ctx.stroke();
  }
  const a = (135 + clamp(frac, 0, 1) * 270) * DEG;
  ctx.strokeStyle = colour;
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(cx - Math.cos(a) * r * 0.16, cy - Math.sin(a) * r * 0.16);
  ctx.lineTo(cx + Math.cos(a) * r * 0.78, cy + Math.sin(a) * r * 0.78);
  ctx.stroke();
  ctx.fillStyle = '#ffd166';
  ctx.beginPath(); ctx.arc(cx, cy, 3.4, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,0.75)';
  ctx.font = `600 ${Math.max(9, r * 0.3)}px system-ui, sans-serif`;
  ctx.textAlign = 'center';
  ctx.fillText(label, cx, cy + r * 0.52);
  ctx.fillStyle = '#fff';
  ctx.font = `bold ${Math.max(11, r * 0.42)}px system-ui, sans-serif`;
  ctx.fillText(value, cx, cy + r * 1.28);
}

function drawHud(now) {
  const p = plane;
  const knots = p.speed * 1.944;
  const feet = Math.max(0, p.y * 3.281);
  const agl = Math.max(0, p.y - Math.max(groundHeight(p.x, p.z), WATER_LEVEL));

  // Compass strip.
  const cw = Math.min(520, W * 0.52), cx0 = W / 2 - cw / 2;
  panel(cx0, 14, cw, 40, 12);
  ctx.save();
  ctx.beginPath(); ctx.roundRect(cx0, 14, cw, 40, 12); ctx.clip();
  ctx.textAlign = 'center';
  for (let d = -70; d <= 70; d += 5) {
    const heading = Math.round((p.heading + d) / 5) * 5;
    const x = W / 2 + (heading - p.heading) * (cw / 130);
    const norm = ((heading % 360) + 360) % 360;
    ctx.strokeStyle = 'rgba(255,255,255,0.5)';
    ctx.lineWidth = 1;
    ctx.beginPath(); ctx.moveTo(x, 40); ctx.lineTo(x, norm % 30 === 0 ? 28 : 34); ctx.stroke();
    if (norm % 30 === 0) {
      ctx.fillStyle = norm === 0 ? '#ffd166' : '#e8ecf4';
      ctx.font = 'bold 13px system-ui, sans-serif';
      ctx.fillText(norm % 90 === 0 ? compassName(norm) : String(norm / 10).padStart(2, '0'), x, 27);
    }
  }
  // Bearing bug for the next gate (or the strip, once gates are done).
  const target = game.ring < RINGS.length ? RINGS[game.ring] : { x: RUNWAY.x, z: RUNWAY.z };
  const bearing = (Math.atan2(target.x - p.x, -(target.z - p.z)) / DEG + 360) % 360;
  const bx = W / 2 + clamp(angDiff(bearing, p.heading), -64, 64) * (cw / 130);
  ctx.fillStyle = '#ffd166';
  ctx.beginPath();
  ctx.moveTo(bx, 52); ctx.lineTo(bx - 6, 42); ctx.lineTo(bx + 6, 42);
  ctx.closePath(); ctx.fill();
  ctx.restore();
  ctx.fillStyle = '#ffd166';
  ctx.beginPath();
  ctx.moveTo(W / 2, 58); ctx.lineTo(W / 2 - 7, 46); ctx.lineTo(W / 2 + 7, 46);
  ctx.closePath(); ctx.fill();

  // Score block.
  panel(16, 14, 196, 86);
  ctx.textAlign = 'left';
  ctx.fillStyle = '#ffd166';
  ctx.font = 'bold 15px system-ui, sans-serif';
  ctx.fillText(`GATES  ${game.ring} / ${RINGS.length}`, 30, 40);
  ctx.fillStyle = '#fff';
  ctx.font = 'bold 24px system-ui, sans-serif';
  ctx.fillText(String(game.score).padStart(5, '0'), 30, 70);
  const mm = Math.floor(game.clock / 60), ss = Math.floor(game.clock % 60);
  ctx.fillStyle = 'rgba(255,255,255,0.8)';
  ctx.font = '600 14px system-ui, sans-serif';
  ctx.fillText(`TIME  ${mm}:${String(ss).padStart(2, '0')}`, 30, 92);

  // Next-gate readout.
  const dist = Math.hypot(target.x - p.x, target.z - p.z);
  panel(W - 212, 14, 196, 86);
  ctx.fillStyle = '#ffd166';
  ctx.font = 'bold 15px system-ui, sans-serif';
  ctx.fillText(game.ring < RINGS.length ? `NEXT GATE ${game.ring + 1}` : 'LAND ON THE STRIP', W - 198, 40);
  ctx.fillStyle = '#fff';
  ctx.font = 'bold 24px system-ui, sans-serif';
  ctx.fillText(dist >= 1000 ? `${(dist / 1000).toFixed(2)} km` : `${Math.round(dist)} m`, W - 198, 70);
  ctx.fillStyle = 'rgba(255,255,255,0.8)';
  ctx.font = '600 14px system-ui, sans-serif';
  const rel = angDiff(bearing, p.heading);
  ctx.fillText(`HDG ${String(Math.round(p.heading)).padStart(3, '0')}° ${compassName(p.heading)}  ·  gate ${rel >= 0 ? '→' : '←'} ${Math.abs(Math.round(rel))}°`, W - 198, 92);

  // Instrument panel.
  const pw = Math.min(620, W * 0.72), px = W / 2 - pw / 2, py = H - 128;
  panel(px, py, pw, 114, 18);
  const r = 34, cy = py + 52;
  dial(px + pw * 0.14, cy, r, knots / 220, 'KNOTS', String(Math.round(knots)), '#7ee2a8');
  // Attitude indicator.
  const ax = px + pw * 0.38;
  ctx.save();
  ctx.beginPath(); ctx.arc(ax, cy, r, 0, Math.PI * 2); ctx.clip();
  ctx.translate(ax, cy);
  ctx.rotate(-p.roll);
  ctx.translate(0, clamp(p.pitch, -0.6, 0.6) * 46);
  ctx.fillStyle = '#4d7fa8'; ctx.fillRect(-r - 8, -r - 40, (r + 8) * 2, r + 40);
  ctx.fillStyle = '#8a6a48'; ctx.fillRect(-r - 8, 0, (r + 8) * 2, r + 40);
  ctx.fillStyle = '#fff'; ctx.fillRect(-r - 8, -1, (r + 8) * 2, 2);
  ctx.restore();
  ctx.strokeStyle = 'rgba(255,255,255,0.25)';
  ctx.beginPath(); ctx.arc(ax, cy, r, 0, Math.PI * 2); ctx.stroke();
  ctx.strokeStyle = '#ffd166'; ctx.lineWidth = 3.4;
  ctx.beginPath();
  ctx.moveTo(ax - 24, cy); ctx.lineTo(ax - 8, cy); ctx.lineTo(ax, cy + 5); ctx.lineTo(ax + 8, cy); ctx.lineTo(ax + 24, cy);
  ctx.stroke();
  ctx.fillStyle = 'rgba(255,255,255,0.75)';
  ctx.font = '600 10px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('ATTITUDE', ax, cy + r * 0.52 + 14);
  dial(px + pw * 0.62, cy, r, feet / 4000, 'ALT FT', String(Math.round(feet)), '#ffd166');
  dial(px + pw * 0.86, cy, r, (p.vspeed * 196.85 + 2000) / 4000, 'VSI', `${p.vspeed >= 0 ? '+' : ''}${Math.round(p.vspeed * 196.85)}`, '#9fd8ff');

  // Throttle bar, left of the panel.
  const tx = px - 46;
  if (tx > 8) {
    panel(tx, py, 34, 114, 12);
    const th = 84;
    ctx.fillStyle = 'rgba(255,255,255,0.14)';
    ctx.fillRect(tx + 11, py + 14, 12, th);
    const fillH = th * p.throttle;
    const tg = ctx.createLinearGradient(0, py + 14 + th, 0, py + 14);
    tg.addColorStop(0, '#7ee2a8'); tg.addColorStop(0.7, '#ffd166'); tg.addColorStop(1, '#ff7a59');
    ctx.fillStyle = tg;
    ctx.fillRect(tx + 11, py + 14 + th - fillH, 12, fillH);
    ctx.fillStyle = 'rgba(255,255,255,0.8)';
    ctx.font = 'bold 10px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('THR', tx + 17, py + 110);
  }

  drawMinimap(target);

  // Warnings and centre messages.
  const stalled = !p.onGround && p.speed < 27;
  const terrainWarn = !p.onGround && agl < 55 && p.vspeed < -4;
  ctx.textAlign = 'center';
  if (stalled || terrainWarn) {
    const flash = Math.floor(now * 2.4) % 2 === 0;
    if (flash) {
      ctx.fillStyle = 'rgba(160,30,20,0.85)';
      ctx.beginPath(); ctx.roundRect(W / 2 - 130, 128, 260, 40, 10); ctx.fill();
      ctx.fillStyle = '#fff';
      ctx.font = 'bold 21px system-ui, sans-serif';
      ctx.fillText(stalled ? '⚠ STALL — NOSE DOWN' : '⚠ PULL UP — TERRAIN', W / 2, 155);
    }
  }
  if (game.message && now < game.messageUntil) {
    ctx.font = 'bold 23px system-ui, sans-serif';
    const wdt = ctx.measureText(game.message).width + 44;
    ctx.fillStyle = 'rgba(16,22,38,0.78)';
    ctx.beginPath(); ctx.roundRect(W / 2 - wdt / 2, 182, wdt, 44, 12); ctx.fill();
    ctx.strokeStyle = 'rgba(255,209,102,0.5)';
    ctx.stroke();
    ctx.fillStyle = '#ffe9b8';
    ctx.fillText(game.message, W / 2, 211);
  }
  // Off-screen gate arrow.
  const relB = angDiff(bearing, p.heading);
  if (Math.abs(relB) > 38 && game.mode === 'flying') {
    const axp = W / 2 + Math.sign(relB) * (W * 0.36);
    ctx.save();
    ctx.translate(axp, H * 0.42);
    ctx.rotate(Math.sign(relB) * Math.PI / 2 + clamp(relB, -90, 90) * DEG * 0.4);
    ctx.fillStyle = 'rgba(255,209,102,0.9)';
    ctx.beginPath();
    ctx.moveTo(0, -26); ctx.lineTo(15, 12); ctx.lineTo(0, 4); ctx.lineTo(-15, 12);
    ctx.closePath(); ctx.fill();
    ctx.restore();
  }
}

function drawMinimap(target) {
  const r = Math.min(86, W * 0.11);
  const cx = W - r - 22, cy = H - r - 22;
  if (W < 760) return;
  ctx.fillStyle = 'rgba(16,22,38,0.72)';
  ctx.strokeStyle = 'rgba(255,209,102,0.35)';
  ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
  ctx.save();
  ctx.beginPath(); ctx.arc(cx, cy, r - 2, 0, Math.PI * 2); ctx.clip();
  const scale = r / 5200;
  const mx = (x) => cx + x * scale, mz = (z) => cy + z * scale;
  // Lake blob and peaks, schematic.
  ctx.fillStyle = 'rgba(64,116,158,0.8)';
  ctx.beginPath(); ctx.ellipse(mx(-2300), mz(-500), 1150 * scale, 1500 * scale, 0, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = 'rgba(200,180,170,0.55)';
  for (const [px, pz] of [[2600, -3400], [900, -4200], [3800, -1600]]) {
    ctx.beginPath(); ctx.arc(mx(px), mz(pz), 900 * scale, 0, Math.PI * 2); ctx.fill();
  }
  // Course line and gates.
  ctx.strokeStyle = 'rgba(255,255,255,0.35)';
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  ctx.moveTo(mx(0), mz(250));
  for (const ring of RINGS) ctx.lineTo(mx(ring.x), mz(ring.z));
  ctx.lineTo(mx(0), mz(0));
  ctx.stroke();
  RINGS.forEach((ring, i) => {
    ctx.fillStyle = i < game.ring ? '#7ee2a8' : i === game.ring ? '#ffd166' : 'rgba(94,234,212,0.8)';
    ctx.beginPath(); ctx.arc(mx(ring.x), mz(ring.z), i === game.ring ? 5 : 3.4, 0, Math.PI * 2); ctx.fill();
  });
  // Strip and plane.
  ctx.fillStyle = '#fff';
  ctx.fillRect(mx(0) - 2, mz(-310), 4, 620 * scale);
  ctx.save();
  ctx.translate(mx(plane.x), mz(plane.z));
  ctx.rotate(plane.heading * DEG);
  ctx.fillStyle = '#ff8c5a';
  ctx.beginPath();
  ctx.moveTo(0, -8); ctx.lineTo(5.5, 6); ctx.lineTo(0, 3); ctx.lineTo(-5.5, 6);
  ctx.closePath(); ctx.fill();
  ctx.restore();
  ctx.restore();
  ctx.fillStyle = 'rgba(255,255,255,0.75)';
  ctx.font = 'bold 11px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('N', cx, cy - r + 14);
  void target;
}

// ---------------------------------------------------------------- overlays
function button(x, y, w, h, label, act, primary = false) {
  buttons.push({ x, y, w, h, act });
  const hover = mouse.seen && mouse.x * W >= x && mouse.x * W <= x + w && mouse.y * H >= y && mouse.y * H <= y + h;
  ctx.fillStyle = primary ? (hover ? '#ff8c5a' : '#e4572e') : hover ? 'rgba(255,255,255,0.22)' : 'rgba(16,22,38,0.78)';
  ctx.strokeStyle = 'rgba(255,209,102,0.6)';
  ctx.lineWidth = 1.4;
  ctx.beginPath(); ctx.roundRect(x, y, w, h, 13); ctx.fill(); ctx.stroke();
  ctx.fillStyle = '#fff';
  ctx.font = 'bold 19px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(label, x + w / 2, y + h / 2 + 7);
}

function overlayCard(w, h) {
  const x = W / 2 - w / 2, y = H / 2 - h / 2;
  ctx.fillStyle = 'rgba(10,14,28,0.55)';
  ctx.fillRect(0, 0, W, H);
  panel(x, y, w, h, 22);
  return { x, y, w, h };
}

const CONTROLS = [
  ['Shift / Ctrl', 'throttle up / down  (or mouse wheel)'],
  ['↑ ↓  or  W S', 'pitch — climb and dive'],
  ['← →  or  A D', 'bank left and right'],
  ['Q / E', 'rudder yaw'],
  ['Mouse', 'move to steer — a gentle virtual stick'],
  ['Space', 'wheel brakes / air brake'],
  ['C', 'chase ⇄ cockpit view'],
  ['P', 'pause        M  sound on/off'],
  ['R', 'restart the patrol'],
];

function drawTitle() {
  buttons = [];
  const card = overlayCard(Math.min(680, W * 0.92), Math.min(560, H * 0.9));
  ctx.textAlign = 'center';
  ctx.fillStyle = '#ffd166';
  ctx.font = '600 17px system-ui, sans-serif';
  ctx.fillText('T H E   E M B E R   C O A S T   A T   D A W N', W / 2, card.y + 52);
  ctx.fillStyle = '#fff';
  ctx.font = `bold ${Math.min(58, W * 0.07)}px Georgia, serif`;
  ctx.fillText('Emberwing', W / 2, card.y + 112);
  ctx.font = `bold ${Math.min(34, W * 0.045)}px Georgia, serif`;
  ctx.fillStyle = '#ffb26b';
  ctx.fillText('DAWN PATROL', W / 2, card.y + 156);
  ctx.fillStyle = 'rgba(255,255,255,0.88)';
  ctx.font = '17px system-ui, sans-serif';
  ctx.fillText('Thread twelve gold gates over lake, farmland and ember peaks,', W / 2, card.y + 196);
  ctx.fillText('then land back on the strip. Fast, clean and gentle wins.', W / 2, card.y + 220);
  if (game.best > 0) {
    ctx.fillStyle = '#7ee2a8';
    ctx.font = 'bold 16px system-ui, sans-serif';
    ctx.fillText(`Best patrol: ${game.best}`, W / 2, card.y + 250);
  }
  const bw = 250, bh = 54, by = card.y + card.h - 148;
  button(W / 2 - bw - 12, by, bw, bh, '▶  Take off  (Enter)', () => startFlight(false), true);
  button(W / 2 + 12, by, bw, bh, '✈  Airborne start  (F)', () => startFlight(true));
  button(W / 2 - 110, by + 68, 220, 44, game.showHelp ? 'Hide controls' : 'How to fly  (H)', () => { game.showHelp = !game.showHelp; });
  if (game.showHelp) {
    const hy = card.y + 268;
    ctx.font = '15px system-ui, sans-serif';
    CONTROLS.forEach(([k, v], i) => {
      ctx.textAlign = 'right';
      ctx.fillStyle = '#ffd166';
      ctx.font = 'bold 15px system-ui, sans-serif';
      ctx.fillText(k, W / 2 - 16, hy + i * 24);
      ctx.textAlign = 'left';
      ctx.fillStyle = 'rgba(255,255,255,0.9)';
      ctx.font = '15px system-ui, sans-serif';
      ctx.fillText(v, W / 2 + 2, hy + i * 24);
    });
  }
}

function drawEnd() {
  buttons = [];
  const won = game.mode === 'finished';
  const card = overlayCard(Math.min(600, W * 0.92), 430);
  ctx.textAlign = 'center';
  ctx.fillStyle = won ? '#7ee2a8' : '#ff8c5a';
  ctx.font = 'bold 40px Georgia, serif';
  ctx.fillText(won ? (game.ring >= RINGS.length ? 'Patrol Complete!' : 'Patrol Ended') : 'Down in the Dawn', W / 2, card.y + 66);
  ctx.fillStyle = 'rgba(255,255,255,0.9)';
  ctx.font = '17px system-ui, sans-serif';
  const lines = won
    ? [
        `Gates threaded: ${game.ring} of ${RINGS.length}`,
        `Flight time: ${Math.floor(game.clock / 60)}:${String(Math.floor(game.clock % 60)).padStart(2, '0')}`,
        game.landingBonus ? `Landing bonus: +${game.landingBonus}` : 'No strip landing bonus this time.',
        game.timeBonus ? `Time bonus: +${game.timeBonus}` : '',
      ]
    : [game.crashReason, `Gates threaded: ${game.ring} of ${RINGS.length}`];
  lines.filter(Boolean).forEach((line, i) => ctx.fillText(line, W / 2, card.y + 112 + i * 28));
  ctx.fillStyle = '#fff';
  ctx.font = 'bold 44px system-ui, sans-serif';
  ctx.fillText(String(game.score), W / 2, card.y + 252);
  ctx.font = '600 15px system-ui, sans-serif';
  ctx.fillStyle = 'rgba(255,255,255,0.75)';
  ctx.fillText(won && game.grade !== '—' ? `SCORE  ·  GRADE ${game.grade}  ·  BEST ${game.best}` : `SCORE  ·  BEST ${game.best}`, W / 2, card.y + 280);
  button(W / 2 - 252, card.y + card.h - 84, 240, 52, '↻  Fly again  (R)', () => startFlight(game.airborneStart), true);
  button(W / 2 + 12, card.y + card.h - 84, 240, 52, 'Title  (T)', () => { game.mode = 'title'; reset(false); });
}

function drawPaused() {
  buttons = [];
  const card = overlayCard(420, 320);
  ctx.textAlign = 'center';
  ctx.fillStyle = '#fff';
  ctx.font = 'bold 36px Georgia, serif';
  ctx.fillText('Paused', W / 2, card.y + 70);
  ctx.font = '16px system-ui, sans-serif';
  ctx.fillStyle = 'rgba(255,255,255,0.85)';
  ctx.fillText('The dawn waits for no pilot — except now.', W / 2, card.y + 104);
  button(W / 2 - 120, card.y + 140, 240, 50, 'Resume  (P)', () => { game.mode = 'flying'; }, true);
  button(W / 2 - 120, card.y + 204, 240, 50, 'Restart  (R)', () => startFlight(game.airborneStart));
}

// ---------------------------------------------------------------- loop
let last = performance.now();
function frame(nowMs) {
  requestAnimationFrame(frame);
  const now = nowMs / 1000;
  let dt = Math.min((nowMs - last) / 1000, 0.05);
  last = nowMs;
  if (game.mode === 'title') {
    // Slow orbit for the title backdrop: the plane parked, dawn breaking.
    plane.heading = 18 + Math.sin(now * 0.07) * 14;
    plane.pitch = 0.02;
    plane.roll = Math.sin(now * 0.11) * 0.05;
    plane.prop += dt * 2.2;
  }
  if (game.mode === 'flying') {
    const steps = 3;
    for (let i = 0; i < steps; i++) step(dt / steps);
  }
  const cam = camera();
  drawSky(cam);
  drawTerrain(cam);
  drawRunway(cam);
  drawScenery(cam, now);
  drawRings(cam, now);
  drawParticles(cam);
  if (game.mode !== 'crashed') drawPlane(now);
  if (game.mode === 'flying' || game.mode === 'paused') drawHud(now);
  if (game.mode === 'title') drawTitle();
  else if (game.mode === 'paused') drawPaused();
  else if (game.mode === 'crashed' || game.mode === 'finished') drawEnd();
  else buttons = [];
}
requestAnimationFrame(frame);

// A small handle for the maker's own playtesting and screenshots.
window.__ember = {
  game, plane, start: startFlight,
  pose(patch) { Object.assign(plane, patch); },
  snapshot() {
    return {
      mode: game.mode, ring: game.ring, score: game.score, clock: Math.round(game.clock),
      x: Math.round(plane.x), y: Math.round(plane.y), z: Math.round(plane.z),
      heading: Math.round(plane.heading), speed: Math.round(plane.speed),
      throttle: Number(plane.throttle.toFixed(2)), onGround: plane.onGround,
    };
  },
};
