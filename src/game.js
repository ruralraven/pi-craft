// Pi Craft main game: world streaming, input, UI, day/night, saving.
import {
  AIR, BLOCKS, DEFAULT_HOTBAR, PLACEABLE, WATER, blockName, isSolid,
} from './blocks.js';
import { World, randomSeed, normalizeSeed, SAVE_KEY } from './world.js';
import { buildChunkMesh } from './mesher.js';
import {
  createPlayer, stepPlayer, raycastVoxel, blockIntersectsPlayer, playerIsFinite, boxCollides,
  EYE_HEIGHT, REACH,
} from './physics.js';
import { Renderer } from './renderer.js';
import { createAtlasCanvas, drawBlockIcon } from './textures.js';
import { SoundFX } from './audio.js';

const QUALITY = {
  lite: { label: 'Pi Lite', radius: 3, dpr: 1.0 },
  balanced: { label: 'Balanced', radius: 4, dpr: 1.25 },
  high: { label: 'High', radius: 5, dpr: 2.0 },
};
const SETTINGS_KEY = 'pi-craft-settings-v1';
const DAY_LENGTH = 600; // seconds for a full cycle when cycling

const $ = (id) => document.getElementById(id);

const canvas = $('game');
const sound = new SoundFX();

let renderer;
try {
  renderer = new Renderer(canvas);
} catch (err) {
  $('webgl-error').hidden = false;
  $('webgl-error').textContent = 'Sorry, this browser could not start 3D graphics (WebGL). Try Chromium with hardware acceleration on.';
  throw err;
}

const atlas = createAtlasCanvas();
renderer.setAtlas(atlas);

const settings = loadSettings();
let world = new World(1337);
let player = createPlayer({ x: 0.5, y: 40, z: 0.5 });
let spawn = { x: 0.5, y: 40, z: 0.5 };
let hotbar = DEFAULT_HOTBAR.slice();
let slot = 0;
let started = false;
let paused = false;
let pickerOpen = false;
let pickerTargetSlot = 0;
let timeOfDay = 0.28; // 0..1, 0.25 = noon-ish
let dayMode = settings.dayMode || 'day'; // day | sunset | night | cycle
let quality = settings.quality && QUALITY[settings.quality] ? settings.quality : 'balanced';
let showFps = settings.showFps !== false;
let particles = [];
let target = null;
let fps = 60;
let fpsAccum = 0, fpsFrames = 0;
let saveTimer = 0;
let lastStepDist = 0;
let pointerLocked = false;
let dragging = false;
let dragMoved = 0;
let lastPointer = null;
let mouseDownButton = -1;
let breakHeld = false;
let placeHeld = false;
let actionCooldown = 0;
let lastSpaceTap = -10;
let titleSpin = 0;

const keys = new Set();
const touch = { forward: 0, strafe: 0, jump: false, down: false, sprint: false };

function loadSettings() {
  try {
    const t = localStorage.getItem(SETTINGS_KEY);
    if (!t) return {};
    const o = JSON.parse(t);
    return o && typeof o === 'object' ? o : {};
  } catch { return {}; }
}
function saveSettings() {
  try {
    localStorage.setItem(SETTINGS_KEY, JSON.stringify({ quality, dayMode, showFps, muted: sound.muted, hotbar }));
  } catch { /* storage may be blocked */ }
}
if (Array.isArray(settings.hotbar) && settings.hotbar.length === 9 && settings.hotbar.every((id) => PLACEABLE.includes(id))) {
  hotbar = settings.hotbar.slice();
}
if (settings.muted) sound.setMuted(true);

// ---------- World setup ----------
function loadOrCreateWorld() {
  const parsed = world.loadFrom(localStorage);
  if (!parsed) {
    world = new World(1337);
  }
  spawn = world.findSpawn();
  player = createPlayer(spawn);
  if (parsed && parsed.extra && parsed.extra.player && isFiniteVec(parsed.extra.player)) {
    const pp = parsed.extra.player;
    player.x = pp.x; player.y = pp.y; player.z = pp.z;
    if (Number.isFinite(pp.yaw)) player.yaw = pp.yaw;
    if (Number.isFinite(pp.pitch)) player.pitch = pp.pitch;
    player.flying = !!pp.flying;
    if (boxCollides(world, player) || player.y < 1 || player.y > 80) {
      player.x = spawn.x; player.y = spawn.y; player.z = spawn.z;
    }
  } else {
    faceInterestingDirection();
  }
  if (parsed && parsed.extra && Number.isFinite(parsed.extra.time)) timeOfDay = parsed.extra.time;
  renderer.clearChunks();
  meshed.clear();
}

function isFiniteVec(p) {
  return p && Number.isFinite(p.x) && Number.isFinite(p.y) && Number.isFinite(p.z);
}

function faceInterestingDirection() {
  // Look toward the nearest water or trees if possible.
  let bestYaw = 0.6, bestScore = -1;
  for (let i = 0; i < 12; i++) {
    const yaw = (i / 12) * Math.PI * 2;
    let score = 0;
    for (let d = 4; d <= 28; d += 3) {
      const x = Math.floor(player.x - Math.sin(yaw) * d);
      const z = Math.floor(player.z - Math.cos(yaw) * d);
      const sy = world.surfaceY(x, z);
      const b = world.getBlock(x, sy, z);
      if (b === WATER || world.getBlock(x, sy + 1, z) === WATER) score += 2;
      for (let y = sy; y < sy + 6; y++) if (world.getBlock(x, y, z) === 5) { score += 1; break; }
    }
    if (score > bestScore) { bestScore = score; bestYaw = yaw; }
  }
  player.yaw = bestYaw;
  player.pitch = -0.12;
}

function saveWorld() {
  world.saveTo(localStorage, {
    player: { x: player.x, y: player.y, z: player.z, yaw: player.yaw, pitch: player.pitch, flying: player.flying },
    time: timeOfDay,
  });
  saveSettings();
}

// ---------- Chunk streaming ----------
const meshed = new Set();
const meshQueue = [];

function chunkKeyOf(x, z) {
  return Math.floor(x / 16) + ',' + Math.floor(z / 16);
}

function neighboursReady(cx, cz) {
  return world.hasChunk(cx - 1, cz) && world.hasChunk(cx + 1, cz) && world.hasChunk(cx, cz - 1) && world.hasChunk(cx, cz + 1);
}

function streamChunks(budgetMs) {
  const radius = QUALITY[quality].radius;
  const pcx = Math.floor(player.x / 16), pcz = Math.floor(player.z / 16);
  const start = performance.now();

  // Generate chunks in radius+1 (needed for neighbour face culling), nearest first.
  const need = [];
  for (let dz = -radius - 1; dz <= radius + 1; dz++) {
    for (let dx = -radius - 1; dx <= radius + 1; dx++) {
      const cx = pcx + dx, cz = pcz + dz;
      if (!world.hasChunk(cx, cz)) need.push({ cx, cz, d: dx * dx + dz * dz });
    }
  }
  need.sort((a, b) => a.d - b.d);
  for (const n of need) {
    world.getChunk(n.cx, n.cz);
    if (performance.now() - start > budgetMs) break;
  }

  // Dirty meshes (block edits) are rebuilt right away.
  if (world.dirtyChunks.size) {
    for (const k of Array.from(world.dirtyChunks)) {
      const [cx, cz] = k.split(',').map(Number);
      if (Math.abs(cx - pcx) <= radius && Math.abs(cz - pcz) <= radius && neighboursReady(cx, cz)) {
        rebuildChunk(cx, cz);
      }
      world.dirtyChunks.delete(k);
    }
  }

  // Mesh visible chunks that are not meshed yet.
  const todo = [];
  for (let dz = -radius; dz <= radius; dz++) {
    for (let dx = -radius; dx <= radius; dx++) {
      const cx = pcx + dx, cz = pcz + dz;
      const k = cx + ',' + cz;
      if (!meshed.has(k) && world.hasChunk(cx, cz) && neighboursReady(cx, cz)) todo.push({ cx, cz, d: dx * dx + dz * dz });
    }
  }
  todo.sort((a, b) => a.d - b.d);
  for (const n of todo) {
    rebuildChunk(n.cx, n.cz);
    if (performance.now() - start > budgetMs * 1.6) break;
  }

  // Unload far chunks.
  for (const k of Array.from(meshed)) {
    const [cx, cz] = k.split(',').map(Number);
    if (Math.abs(cx - pcx) > radius || Math.abs(cz - pcz) > radius) {
      renderer.deleteChunk(k);
      meshed.delete(k);
    }
  }
  world.unloadFar(pcx, pcz, radius + 2);
  void meshQueue;
}

function rebuildChunk(cx, cz) {
  const meshes = buildChunkMesh((x, y, z) => world.getBlock(x, y, z), cx, cz);
  const k = cx + ',' + cz;
  renderer.setChunkMesh(k, meshes);
  meshed.add(k);
}

function visibleKeys() {
  return meshed;
}

function initialLoad() {
  const radius = QUALITY[quality].radius;
  const pcx = Math.floor(player.x / 16), pcz = Math.floor(player.z / 16);
  for (let dz = -radius - 1; dz <= radius + 1; dz++) for (let dx = -radius - 1; dx <= radius + 1; dx++) world.getChunk(pcx + dx, pcz + dz);
  for (let dz = -radius; dz <= radius; dz++) for (let dx = -radius; dx <= radius; dx++) rebuildChunk(pcx + dx, pcz + dz);
}

// ---------- Look direction ----------
function forwardVec() {
  const cp = Math.cos(player.pitch);
  return [-Math.sin(player.yaw) * cp, Math.sin(player.pitch), -Math.cos(player.yaw) * cp];
}

function eyePos() {
  return [player.x, player.y + EYE_HEIGHT, player.z];
}

function addLook(dx, dy) {
  const sens = 0.0024;
  player.yaw += dx * sens;
  player.pitch -= dy * sens;
  const lim = Math.PI / 2 - 0.01;
  if (player.pitch > lim) player.pitch = lim;
  if (player.pitch < -lim) player.pitch = -lim;
}

// ---------- Block actions ----------
function updateTarget() {
  const e = eyePos();
  const f = forwardVec();
  target = raycastVoxel(world, e[0], e[1], e[2], f[0], f[1], f[2], REACH);
}

const PARTICLE_COLORS = {
  1: [0.42, 0.66, 0.25], 2: [0.52, 0.38, 0.26], 3: [0.5, 0.5, 0.5], 4: [0.48, 0.48, 0.48],
  5: [0.42, 0.3, 0.18], 6: [0.63, 0.48, 0.28], 7: [0.22, 0.45, 0.14], 8: [0.86, 0.8, 0.58],
  9: [0.2, 0.4, 0.8], 10: [0.8, 0.9, 0.95], 11: [0.58, 0.28, 0.22], 12: [0.3, 0.3, 0.3],
  13: [0.9, 0.76, 0.25], 14: [0.36, 0.88, 0.88], 15: [0.95, 0.8, 0.4], 16: [1, 0.75, 0.3],
  17: [0.92, 0.95, 0.98], 18: [0.25, 0.25, 0.25],
};

function spawnCrumbs(x, y, z, id) {
  const c = PARTICLE_COLORS[id] || [0.6, 0.6, 0.6];
  for (let i = 0; i < 14; i++) {
    particles.push({
      x: x + 0.2 + Math.random() * 0.6,
      y: y + 0.2 + Math.random() * 0.6,
      z: z + 0.2 + Math.random() * 0.6,
      vx: (Math.random() - 0.5) * 4,
      vy: 2 + Math.random() * 3,
      vz: (Math.random() - 0.5) * 4,
      r: c[0] * (0.8 + Math.random() * 0.3), g: c[1] * (0.8 + Math.random() * 0.3), b: c[2] * (0.8 + Math.random() * 0.3),
      life: 0.5 + Math.random() * 0.4,
    });
  }
  if (particles.length > 200) particles.splice(0, particles.length - 200);
}

function breakBlock() {
  if (!target) return false;
  const b = BLOCKS[target.id];
  if (!b || !b.breakable) {
    sound.tick();
    return false;
  }
  const { x, y, z, id } = target;
  if (world.setBlock(x, y, z, AIR)) {
    spawnCrumbs(x, y, z, id);
    sound.brk(b.sound);
    scheduleSave();
    updateTarget();
    return true;
  }
  return false;
}

function placeBlock() {
  if (!target) return false;
  // If we hit a replaceable? none. Place adjacent to hit face.
  if (target.nx === 0 && target.ny === 0 && target.nz === 0) return false; // eye inside block
  const bx = target.x + target.nx, by = target.y + target.ny, bz = target.z + target.nz;
  if (by < 1 || by >= 64) return false;
  const cur = world.getBlock(bx, by, bz);
  if (cur !== AIR && cur !== WATER) return false;
  const id = hotbar[slot];
  if (isSolid(id) && blockIntersectsPlayer(player, bx, by, bz)) return false;
  if (world.setBlock(bx, by, bz, id)) {
    sound.place(BLOCKS[id].sound);
    scheduleSave();
    updateTarget();
    return true;
  }
  return false;
}

function scheduleSave() {
  saveTimer = 0.8;
}

// ---------- Day / night ----------
function skyState() {
  let t = timeOfDay;
  if (dayMode === 'day') t = 0.3;
  else if (dayMode === 'sunset') t = 0.5;
  else if (dayMode === 'night') t = 0.78;
  // sun height: t=0.25 -> 1, t=0.75 -> -1
  const sun = Math.sin((t - 0.0) * Math.PI * 2);
  const day = Math.max(0, Math.min(1, sun * 1.6 + 0.25));
  const sunsetAmt = Math.max(0, 1 - Math.abs(sun) * 3.2) * (dayMode === 'night' ? 0 : 1);
  const daylight = 0.28 + 0.72 * day;
  const mix = (a, b, k) => a.map((v, i) => v + (b[i] - v) * k);
  let horizon = mix([0.03, 0.04, 0.1], [0.62, 0.8, 0.98], day);
  let top = mix([0.01, 0.015, 0.05], [0.28, 0.55, 0.95], day);
  horizon = mix(horizon, [0.98, 0.55, 0.32], sunsetAmt * 0.85);
  top = mix(top, [0.36, 0.3, 0.55], sunsetAmt * 0.6);
  const starAlpha = Math.max(0, Math.min(1, (0.35 - day) * 2.2));
  return { daylight, horizon, top, starAlpha, sun };
}

function cycleDayMode() {
  const order = ['day', 'sunset', 'night', 'cycle'];
  dayMode = order[(order.indexOf(dayMode) + 1) % order.length];
  updateDayButtons();
  saveSettings();
  sound.tick();
}

// ---------- UI ----------
const hotbarEl = $('hotbar');
const slotEls = [];

function makeIcon(blockId, size) {
  const c = document.createElement('canvas');
  c.width = size; c.height = size;
  c.className = 'icon';
  drawBlockIcon(c.getContext('2d'), atlas, BLOCKS[blockId], size);
  return c;
}

function buildHotbar() {
  hotbarEl.innerHTML = '';
  slotEls.length = 0;
  for (let i = 0; i < 9; i++) {
    const el = document.createElement('button');
    el.className = 'slot';
    el.type = 'button';
    el.setAttribute('aria-label', 'Hotbar slot ' + (i + 1));
    const num = document.createElement('span');
    num.className = 'num';
    num.textContent = String(i + 1);
    el.appendChild(num);
    el.appendChild(makeIcon(hotbar[i], 64));
    el.addEventListener('pointerdown', (ev) => {
      ev.preventDefault();
      ev.stopPropagation();
      selectSlot(i);
    });
    hotbarEl.appendChild(el);
    slotEls.push(el);
  }
  updateHotbar();
}

function refreshHotbarIcons() {
  for (let i = 0; i < 9; i++) {
    const old = slotEls[i].querySelector('canvas');
    if (old) old.remove();
    slotEls[i].appendChild(makeIcon(hotbar[i], 64));
  }
  updateHotbar();
}

let labelTimer = 0;
function updateHotbar() {
  slotEls.forEach((el, i) => el.classList.toggle('active', i === slot));
  const label = $('block-label');
  label.textContent = blockName(hotbar[slot]);
  label.classList.add('show');
  labelTimer = 1.8;
}

function selectSlot(i) {
  slot = ((i % 9) + 9) % 9;
  updateHotbar();
  sound.tick();
}

function buildPicker() {
  const grid = $('picker-grid');
  grid.innerHTML = '';
  for (const id of PLACEABLE) {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'pick';
    b.appendChild(makeIcon(id, 64));
    const name = document.createElement('span');
    name.textContent = blockName(id);
    b.appendChild(name);
    b.addEventListener('click', () => {
      hotbar[pickerTargetSlot] = id;
      refreshHotbarIcons();
      saveSettings();
      sound.tick();
      closePicker();
    });
    grid.appendChild(b);
  }
}

function openPicker() {
  pickerTargetSlot = slot;
  pickerOpen = true;
  $('picker').hidden = false;
  $('picker-slot').textContent = String(slot + 1);
  exitLock();
  keys.clear();
}
function closePicker() {
  pickerOpen = false;
  $('picker').hidden = true;
}

function openPause() {
  paused = true;
  $('pause').hidden = false;
  exitLock();
  keys.clear();
  updatePauseButtons();
}
function closePause() {
  paused = false;
  $('pause').hidden = true;
}

function updateQualityButtons() {
  document.querySelectorAll('[data-quality]').forEach((b) => b.classList.toggle('on', b.dataset.quality === quality));
  $('quality-btn').textContent = 'Quality: ' + QUALITY[quality].label;
}
function setQuality(q) {
  if (!QUALITY[q]) return;
  quality = q;
  updateQualityButtons();
  onResize();
  saveSettings();
  sound.tick();
}

function updateDayButtons() {
  const names = { day: 'Day', sunset: 'Sunset', night: 'Night', cycle: 'Cycle' };
  $('day-btn').textContent = names[dayMode];
  $('pause-day').textContent = 'Time: ' + names[dayMode];
}
function updatePauseButtons() {
  $('pause-fly').textContent = 'Fly: ' + (player.flying ? 'On' : 'Off');
  $('pause-sound').textContent = 'Sound: ' + (sound.muted ? 'Off' : 'On');
  updateQualityButtons();
  updateDayButtons();
}

function toast(msg) {
  const t = $('toast');
  t.textContent = msg;
  t.classList.add('show');
  clearTimeout(toast.timer);
  toast.timer = setTimeout(() => t.classList.remove('show'), 2200);
}

function startGame() {
  started = true;
  $('title').hidden = true;
  sound.unlock();
  requestLock();
  updateHotbar();
}

function requestLock() {
  if (isTouch()) return;
  try {
    const p = canvas.requestPointerLock && canvas.requestPointerLock();
    if (p && p.catch) p.catch(() => {});
  } catch { /* pointer lock unavailable: drag look still works */ }
}
function exitLock() {
  if (document.pointerLockElement) {
    try { document.exitPointerLock(); } catch { /* ignore */ }
  }
}

function isTouch() {
  return window.matchMedia && window.matchMedia('(pointer: coarse)').matches && ('ontouchstart' in window || navigator.maxTouchPoints > 0);
}

// ---------- Input ----------
window.addEventListener('keydown', (e) => {
  const code = e.code;
  if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Tab'].includes(code)) e.preventDefault();
  if (e.repeat) {
    keys.add(code);
    return;
  }
  sound.unlock();
  if (code === 'Escape' || code === 'KeyP') {
    if (pickerOpen) closePicker();
    else if (started && paused) closePause();
    else if (started) openPause();
    return;
  }
  if (code === 'KeyB' || code === 'KeyI') {
    if (!started) return;
    if (pickerOpen) closePicker();
    else { if (paused) closePause(); openPicker(); }
    return;
  }
  if (!started) {
    if (code === 'Enter' || code === 'Space') startGame();
    return;
  }
  if (pickerOpen || paused) return;
  if (/^Digit[1-9]$/.test(code)) selectSlot(Number(code.slice(5)) - 1);
  if (code === 'KeyF') toggleFly();
  if (code === 'F3') { e.preventDefault(); showFps = !showFps; $('fps').hidden = !showFps; saveSettings(); }
  if (code === 'KeyX' || code === 'KeyZ') { breakBlock(); breakHeld = true; }
  if (code === 'KeyE' || code === 'KeyR') { placeBlock(); placeHeld = true; }
  if (code === 'Space') {
    const now = performance.now() / 1000;
    if (now - lastSpaceTap < 0.3) toggleFly();
    lastSpaceTap = now;
  }
  keys.add(code);
});
window.addEventListener('keyup', (e) => {
  keys.delete(e.code);
  if (e.code === 'KeyX' || e.code === 'KeyZ') breakHeld = false;
  if (e.code === 'KeyE' || e.code === 'KeyR') placeHeld = false;
});
window.addEventListener('blur', () => { keys.clear(); breakHeld = false; placeHeld = false; });

function toggleFly() {
  player.flying = !player.flying;
  player.vy = 0;
  toast(player.flying ? 'Flying! Space = up, C or Q = down' : 'Flying off');
  sound.tick();
}

document.addEventListener('pointerlockchange', () => {
  pointerLocked = document.pointerLockElement === canvas;
});
document.addEventListener('mousemove', (e) => {
  if (pointerLocked && started && !paused && !pickerOpen) addLook(e.movementX || 0, e.movementY || 0);
});

canvas.addEventListener('contextmenu', (e) => e.preventDefault());
window.addEventListener('contextmenu', (e) => { if (e.target === canvas) e.preventDefault(); });

canvas.addEventListener('mousedown', (e) => {
  if (!started || paused || pickerOpen) return;
  sound.unlock();
  if (e.button === 0) {
    if (!pointerLocked && !isTouch()) requestLock();
    dragging = true;
    dragMoved = 0;
    lastPointer = { x: e.clientX, y: e.clientY };
    mouseDownButton = 0;
    if (pointerLocked) { breakBlock(); breakHeld = true; }
  } else if (e.button === 2) {
    e.preventDefault();
    placeBlock();
    placeHeld = true;
  } else if (e.button === 1) {
    e.preventDefault();
  }
});
window.addEventListener('mousemove', (e) => {
  if (dragging && !pointerLocked && lastPointer && started && !paused && !pickerOpen) {
    const dx = e.clientX - lastPointer.x, dy = e.clientY - lastPointer.y;
    dragMoved += Math.abs(dx) + Math.abs(dy);
    addLook(dx * 1.6, dy * 1.6);
    lastPointer = { x: e.clientX, y: e.clientY };
  }
});
window.addEventListener('mouseup', (e) => {
  if (e.button === 0) {
    // Without pointer lock, a click that did not drag breaks a block.
    if (dragging && !pointerLocked && dragMoved < 6 && started && !paused && !pickerOpen && mouseDownButton === 0) breakBlock();
    dragging = false;
    breakHeld = false;
    lastPointer = null;
  }
  if (e.button === 2) placeHeld = false;
});

canvas.addEventListener('wheel', (e) => {
  if (!started) return;
  e.preventDefault();
  selectSlot(slot + (e.deltaY > 0 ? 1 : -1));
}, { passive: false });

// Touch look: drag on the right half of the screen; quick tap breaks, long... use buttons.
let lookTouchId = null;
let lookLast = null;
let lookStart = null;
let lookStartTime = 0;
canvas.addEventListener('touchstart', (e) => {
  if (!started || paused || pickerOpen) return;
  for (const t of e.changedTouches) {
    if (lookTouchId === null && t.clientX > window.innerWidth * 0.35) {
      lookTouchId = t.identifier;
      lookLast = { x: t.clientX, y: t.clientY };
      lookStart = { x: t.clientX, y: t.clientY };
      lookStartTime = performance.now();
    }
  }
}, { passive: true });
canvas.addEventListener('touchmove', (e) => {
  for (const t of e.changedTouches) {
    if (t.identifier === lookTouchId && lookLast) {
      addLook((t.clientX - lookLast.x) * 1.8, (t.clientY - lookLast.y) * 1.8);
      lookLast = { x: t.clientX, y: t.clientY };
    }
  }
  e.preventDefault();
}, { passive: false });
canvas.addEventListener('touchend', (e) => {
  for (const t of e.changedTouches) {
    if (t.identifier === lookTouchId) {
      const dt = performance.now() - lookStartTime;
      const moved = lookStart ? Math.hypot(t.clientX - lookStart.x, t.clientY - lookStart.y) : 99;
      if (dt < 220 && moved < 10) breakBlock();
      lookTouchId = null;
    }
  }
}, { passive: true });

function bindHold(id, onDown, onUp) {
  const el = $(id);
  if (!el) return;
  el.addEventListener('pointerdown', (e) => { e.preventDefault(); e.stopPropagation(); sound.unlock(); onDown(); });
  const up = (e) => { e.preventDefault(); if (onUp) onUp(); };
  el.addEventListener('pointerup', up);
  el.addEventListener('pointercancel', up);
  el.addEventListener('pointerleave', up);
}

function setupTouchButtons() {
  bindHold('t-up', () => { touch.forward = 1; }, () => { touch.forward = 0; });
  bindHold('t-down', () => { touch.forward = -1; }, () => { touch.forward = 0; });
  bindHold('t-left', () => { touch.strafe = -1; }, () => { touch.strafe = 0; });
  bindHold('t-right', () => { touch.strafe = 1; }, () => { touch.strafe = 0; });
  bindHold('t-jump', () => { touch.jump = true; }, () => { touch.jump = false; });
  bindHold('t-flydown', () => { touch.down = true; }, () => { touch.down = false; });
  bindHold('t-break', () => { breakBlock(); breakHeld = true; }, () => { breakHeld = false; });
  bindHold('t-place', () => { placeBlock(); }, null);
  $('t-fly').addEventListener('click', (e) => { e.stopPropagation(); toggleFly(); });
  if (isTouch()) document.body.classList.add('touch');
}

// Buttons
$('play-btn').addEventListener('click', () => startGame());
$('quality-btn').addEventListener('click', () => {
  const order = ['lite', 'balanced', 'high'];
  setQuality(order[(order.indexOf(quality) + 1) % order.length]);
});
$('day-btn').addEventListener('click', cycleDayMode);
$('fps').addEventListener('click', () => {});
$('fps-btn').addEventListener('click', () => { showFps = !showFps; $('fps').hidden = !showFps; saveSettings(); });
$('sound-btn').addEventListener('click', () => { sound.setMuted(!sound.muted); $('sound-btn').textContent = sound.muted ? '🔇' : '🔊'; saveSettings(); });
$('menu-btn').addEventListener('click', () => { if (started) { if (paused) closePause(); else openPause(); } });
$('blocks-btn').addEventListener('click', () => { if (started) { if (pickerOpen) closePicker(); else openPicker(); } });

$('resume-btn').addEventListener('click', closePause);
$('pause-day').addEventListener('click', cycleDayMode);
$('pause-fly').addEventListener('click', () => { toggleFly(); updatePauseButtons(); });
$('pause-sound').addEventListener('click', () => { sound.setMuted(!sound.muted); $('sound-btn').textContent = sound.muted ? '🔇' : '🔊'; updatePauseButtons(); saveSettings(); });
$('pause-blocks').addEventListener('click', () => { closePause(); openPicker(); });
$('respawn-btn').addEventListener('click', () => {
  const sx = Math.floor(player.x), sz = Math.floor(player.z);
  const y = world.surfaceY(sx, sz);
  player.x = sx + 0.5; player.z = sz + 0.5; player.y = y + 1;
  player.vx = player.vy = player.vz = 0;
  player.flying = false;
  closePause();
  toast('Back on the surface');
});
$('reset-btn').addEventListener('click', () => {
  const seed = randomSeed();
  try { localStorage.removeItem(SAVE_KEY); } catch { /* ignore */ }
  world = new World(seed);
  spawn = world.findSpawn();
  player = createPlayer(spawn);
  faceInterestingDirection();
  renderer.clearChunks();
  meshed.clear();
  initialLoad();
  saveWorld();
  closePause();
  toast('New world! Seed ' + seed);
});
$('picker-close').addEventListener('click', closePicker);
document.querySelectorAll('[data-quality]').forEach((b) => b.addEventListener('click', () => setQuality(b.dataset.quality)));

window.addEventListener('beforeunload', () => { if (started) saveWorld(); });
document.addEventListener('visibilitychange', () => { if (document.hidden && started) saveWorld(); });

function onResize() {
  renderer.resize(window.innerWidth, window.innerHeight, QUALITY[quality].dpr);
}
window.addEventListener('resize', onResize);

// ---------- Main loop ----------
let lastT = performance.now();
let autoSaveAccum = 0;

function gatherInput(dt) {
  let forward = 0, strafe = 0;
  if (keys.has('KeyW')) forward += 1;
  if (keys.has('KeyS')) forward -= 1;
  if (keys.has('KeyA')) strafe -= 1;
  if (keys.has('KeyD')) strafe += 1;
  forward += touch.forward;
  strafe += touch.strafe;
  const sprint = keys.has('ShiftLeft') || keys.has('ShiftRight');
  const jump = keys.has('Space') || touch.jump;
  const down = keys.has('KeyC') || keys.has('KeyQ') || (player.flying && keys.has('ShiftLeft')) || touch.down;
  // Arrow keys look around (fallback when there is no mouse / pointer lock).
  const lookSpeed = 1.9 * dt;
  if (keys.has('ArrowLeft')) player.yaw -= lookSpeed;
  if (keys.has('ArrowRight')) player.yaw += lookSpeed;
  if (keys.has('ArrowUp')) player.pitch = Math.min(Math.PI / 2 - 0.01, player.pitch + lookSpeed);
  if (keys.has('ArrowDown')) player.pitch = Math.max(-Math.PI / 2 + 0.01, player.pitch - lookSpeed);
  return { forward, strafe, sprint: sprint && !player.flying ? true : sprint, jump, down };
}

function updateParticles(dt) {
  for (let i = particles.length - 1; i >= 0; i--) {
    const p = particles[i];
    p.life -= dt;
    if (p.life <= 0) { particles.splice(i, 1); continue; }
    p.vy -= 18 * dt;
    p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt;
    if (isSolid(world.getBlock(Math.floor(p.x), Math.floor(p.y), Math.floor(p.z)))) {
      p.y = Math.floor(p.y) + 1.01;
      p.vy = 0; p.vx *= 0.5; p.vz *= 0.5;
    }
  }
}

function frame(now) {
  requestAnimationFrame(frame);
  let dt = (now - lastT) / 1000;
  lastT = now;
  if (!(dt > 0)) dt = 0.016;
  dt = Math.min(dt, 0.1);

  fpsAccum += dt; fpsFrames++;
  if (fpsAccum >= 0.5) {
    fps = fpsFrames / fpsAccum;
    fpsAccum = 0; fpsFrames = 0;
    if (showFps) {
      $('fps').textContent = Math.floor(player.x) + ', ' + Math.floor(player.y) + ', ' + Math.floor(player.z) + ' • ' + Math.round(fps) + ' FPS';
    }
  }

  const active = started && !paused && !pickerOpen;
  if (active) {
    const input = gatherInput(dt);
    const ev = stepPlayer(world, player, input, dt);
    if (ev.splashed) sound.splash();
    if (ev.jumped) sound.step('grass');
    if (player.walked - lastStepDist > 2.3) {
      lastStepDist = player.walked;
      const below = world.getBlock(Math.floor(player.x), Math.floor(player.y - 0.1), Math.floor(player.z));
      sound.step(BLOCKS[below] ? BLOCKS[below].sound : 'grass');
    }
    if (ev.fellOut || !playerIsFinite(player)) {
      player = createPlayer(spawn);
    }
    actionCooldown -= dt;
    if ((breakHeld || placeHeld) && actionCooldown <= 0) {
      updateTarget();
      if (breakHeld) breakBlock();
      else if (placeHeld) placeBlock();
      actionCooldown = 0.24;
    }
    if (dayMode === 'cycle') timeOfDay = (timeOfDay + dt / DAY_LENGTH) % 1;
    autoSaveAccum += dt;
    if (saveTimer > 0) {
      saveTimer -= dt;
      if (saveTimer <= 0) saveWorld();
    } else if (autoSaveAccum > 15) {
      autoSaveAccum = 0;
      saveWorld();
    }
    if (labelTimer > 0) {
      labelTimer -= dt;
      if (labelTimer <= 0) $('block-label').classList.remove('show');
    }
  } else if (!started) {
    titleSpin += dt * 0.05;
    player.yaw += dt * 0.03;
  }

  updateParticles(dt);
  streamChunks(started ? 6 : 8);
  if (active || !started) updateTarget();

  const sky = skyState();
  const radius = QUALITY[quality].radius;
  renderer.render({
    eye: eyePos(),
    forward: forwardVec(),
    fov: (72 * Math.PI) / 180,
    skyTop: sky.top,
    skyHorizon: sky.horizon,
    fogColor: sky.horizon,
    fogNear: radius * 16 * 0.55,
    fogFar: radius * 16 * 0.98,
    daylight: sky.daylight,
    starAlpha: sky.starAlpha,
    visibleKeys: visibleKeys(),
    target: active ? target : null,
    particles,
    underwater: player.headInWater,
  });
  void titleSpin;
}

// ---------- Boot ----------
loadOrCreateWorld();
buildHotbar();
buildPicker();
setupTouchButtons();
updateQualityButtons();
updateDayButtons();
$('fps').hidden = !showFps;
$('sound-btn').textContent = sound.muted ? '🔇' : '🔊';
onResize();
initialLoad();
requestAnimationFrame(frame);

// Debug / test hooks (used by automated screenshot tests).
window.__piCraft = {
  get player() { return player; },
  get world() { return world; },
  get target() { return target; },
  get meshed() { return meshed.size; },
  start: startGame,
  breakBlock,
  placeBlock,
  setLook(yaw, pitch) { player.yaw = yaw; player.pitch = pitch; },
  setDayMode(m) { dayMode = m; updateDayButtons(); },
  setQuality,
  openPicker,
  openPause,
  teleport(x, y, z) { player.x = x; player.y = y; player.z = z; },
  stats() { return { fps, meshed: meshed.size, deltas: world.deltas.size, quality, dayMode, flying: player.flying, slot, hotbar: hotbar.slice(), seed: world.seed }; },
  normalizeSeed,
};

