// Pi Craft v3.1 main loop: Survival & Creative, tool durability, 4 difficulties, night slimes, XP bar, crafting, furnace, mobs, hand, audio.
import {
  AIR, WATER, GRASS, DIRT, SAND, SNOW_GRASS,
  COAL_ORE, IRON_ORE, GOLD_ORE, DIAMOND_ORE, CRAFTING_TABLE, FURNACE,
  BLOCKS, CREATIVE_CATALOG, ITEM_APPLE,
  isBlock, isSolid, itemName, itemColor, isLog, isTool, getToolMaxDurability,
  getBreakTime, canHarvest, harvestHint, getBlockDrops, TORCH } from './blocks.js';
import { World, randomSeed, normalizeSeed, SAVE_KEY } from './world.js';
import { buildChunkMesh } from './mesher.js';
import {
  createPlayer, stepPlayer, raycastVoxel, blockIntersectsPlayer,
  playerIsFinite, boxCollides, computeFallDamage, EYE_HEIGHT, REACH, applyMouseLook, cameraForward, contactShadowY,
  DIFFICULTIES, normalizeDifficulty, xpToNext, addXp, compassFacing } from './physics.js';
import {
  createInventory, sanitizeInventory, addItem, consumeSlot, swapSlots, damageToolSlot, createToolSlot,
  RECIPES, SMELT_RECIPES, ANY_LOG, canCraft, quickCraft, matchGrid,
  canSmelt, smeltItem,
} from './inventory.js';
import { EntityManager } from './entities.js';
import { Renderer } from './renderer.js';
import { createAtlasCanvas, drawAnyIcon } from './textures.js';
import { SoundFX } from './audio.js';

const QUALITY = {
  lite: { label: 'Pi Lite', radius: 3, dpr: 1.0, mobs: 6 },
  balanced: { label: 'Balanced', radius: 4, dpr: 1.25, mobs: 12 },
  high: { label: 'High', radius: 5, dpr: 2.0, mobs: 14 },
};
const SETTINGS_KEY = 'pi-craft-settings-v2';
const DAY_LENGTH = 600;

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
let mode = 'survival'; // Survival is the default!
let difficulty = normalizeDifficulty(settings.difficulty);
let world = new World(1337);
let player = createPlayer({ x: 0.5, y: 40, z: 0.5 });
let spawn = { x: 0.5, y: 40, z: 0.5 };
let inv = createInventory('survival');
let slot = 0;

let started = false;
let paused = false;
let invOpen = false;
let invMode = 'hand'; // 'hand' (2x2) | 'table' (3x3) | 'furnace'
let pickerOpen = false;
let pickerTargetSlot = 0;
let dead = false;

let timeOfDay = 0.27;
let dayMode = settings.dayMode || 'day';
let quality = settings.quality && QUALITY[settings.quality] ? settings.quality : 'balanced';
let showFps = settings.showFps !== false;
let mouseSens = Number.isFinite(settings.mouseSens) ? Math.max(0.2, Math.min(2.5, settings.mouseSens)) : 1.0;
let invertY = !!settings.invertY;

const entities = new EntityManager();
let particles = [];
let target = null;
let fps = 60, fpsAccum = 0, fpsFrames = 0;
let elapsed = 0;
let saveTimer = 0, lastStepDist = 0, labelTimer = 0;
let pointerLocked = false, dragging = false, dragMoved = 0, lastMouseX = null, lastMouseY = null, cursorInCanvas = false, cursorNormX = 0.5, mouseDownButton = -1;
let torchFxAccum = 0;
let dustAccum = 0;
let nightMobCheckAccum = 0;
let breakHeld = false, placeHeld = false, actionCooldown = 0;
let lastSpaceTap = -10;

// Mining & animation state
let mining = null; // { x, y, z, id, progress, total, hitTimer }
let swingAnim = 0;
let bobPhase = 0;
let bobAmp = 0;
let currentFov = 72;
let hungerAccum = 0;
let regenAccum = 0;
let starveAccum = 0;

// Crafting grid state (temporary items placed into manual grid)
let craftGrid = [];
let craftGridSize = 2;
let selectedInvSlot = -1;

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
    localStorage.setItem(SETTINGS_KEY, JSON.stringify({ quality, difficulty, dayMode, showFps, mouseSens, invertY, muted: sound.muted, musicOn: sound.musicOn }));
  } catch { /* ignore */ }
}
if (settings.muted) sound.setMuted(true);
if (settings.musicOn) sound.setMusic(true);

// ---------- Pixel SVG icons for Hearts & Hunger ----------
const HEART_FULL = "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 9 9'%3E%3Cpath d='M1 1h2v1h1v1h1V2h1V1h2v3H7v1H6v1H5v1H4V6H3V5H2V4H1z' fill='%23200'/%3E%3Cpath d='M1 2h2v1h1v1h1V3h1V2h2v2H7v1H6v1H5v1H4V6H3V5H2V4H1z' fill='%23e21b1b'/%3E%3Crect x='2' y='2' width='1' height='1' fill='%23ff9e9e'/%3E%3C/svg%3E";
const HEART_HALF = "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 9 9'%3E%3Cpath d='M1 1h2v1h1v1h1V2h1V1h2v3H7v1H6v1H5v1H4V6H3V5H2V4H1z' fill='%23200'/%3E%3Cpath d='M1 2h2v1h1v4H3V5H2V4H1z' fill='%23e21b1b'/%3E%3Crect x='2' y='2' width='1' height='1' fill='%23ff9e9e'/%3E%3Cpath d='M5 3h1V2h2v2H7v1H6v1H5z' fill='%23333'/%3E%3C/svg%3E";
const HEART_EMPTY = "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 9 9'%3E%3Cpath d='M1 1h2v1h1v1h1V2h1V1h2v3H7v1H6v1H5v1H4V6H3V5H2V4H1z' fill='%23200'/%3E%3Cpath d='M1 2h2v1h1v1h1V3h1V2h2v2H7v1H6v1H5v1H4V6H3V5H2V4H1z' fill='%23333'/%3E%3C/svg%3E";

const FOOD_FULL = "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 9 9'%3E%3Cpath d='M4 1h3v1h1v3H7v1H5v1H3v1H1V6h1V5h1V4h1V2z' fill='%23210'/%3E%3Cpath d='M4 2h3v3H5v1H4V4h1z' fill='%23b55c24'/%3E%3Crect x='5' y='2' width='1' height='1' fill='%23e08a48'/%3E%3Crect x='2' y='6' width='1' height='1' fill='%23eee'/%3E%3C/svg%3E";
const FOOD_HALF = "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 9 9'%3E%3Cpath d='M4 1h3v1h1v3H7v1H5v1H3v1H1V6h1V5h1V4h1V2z' fill='%23210'/%3E%3Cpath d='M4 2h2v3H4z' fill='%23b55c24'/%3E%3Cpath d='M6 2h1v3H6z' fill='%23333'/%3E%3Crect x='2' y='6' width='1' height='1' fill='%23eee'/%3E%3C/svg%3E";
const FOOD_EMPTY = "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 9 9'%3E%3Cpath d='M4 1h3v1h1v3H7v1H5v1H3v1H1V6h1V5h1V4h1V2z' fill='%23210'/%3E%3Cpath d='M4 2h3v3H5v1H4z' fill='%23333'/%3E%3C/svg%3E";

function renderStatusBars() {
  const bar = $('status-bars');
  const xpBar = $('xp-bar');
  const isSurv = mode === 'survival';
  bar.hidden = !isSurv;
  if (xpBar) xpBar.hidden = !isSurv;
  if (!isSurv) return;
  const hEl = $('hearts');
  const fEl = $('hunger');
  hEl.innerHTML = '';
  fEl.innerHTML = '';
  for (let i = 0; i < 10; i++) {
    const hi = document.createElement('img');
    hi.className = 'stat-icon';
    hi.alt = '';
    const v = player.health - i * 2;
    hi.src = v >= 2 ? HEART_FULL : v === 1 ? HEART_HALF : HEART_EMPTY;
    hEl.appendChild(hi);

    const fi = document.createElement('img');
    fi.className = 'stat-icon';
    fi.alt = '';
    const fv = player.hunger - i * 2;
    fi.src = fv >= 2 ? FOOD_FULL : fv === 1 ? FOOD_HALF : FOOD_EMPTY;
    fEl.appendChild(fi);
  }
  const lvEl = $('xp-level');
  const fillEl = $('xp-fill');
  const lv = player.level || 0;
  const need = xpToNext(lv);
  const pct = Math.max(0, Math.min(100, ((player.xp || 0) / need) * 100));
  if (lvEl) lvEl.textContent = lv > 0 ? String(lv) : '';
  if (fillEl) fillEl.style.width = pct.toFixed(1) + '%';
}

function awardXp(amount) {
  if (mode !== 'survival' || !(amount > 0)) return;
  const res = addXp(player, amount);
  renderStatusBars();
  if (res.leveledUp > 0) {
    sound.levelUp();
    toast('Level Up! Level ' + res.level);
  }
}

function oreXpAmount(blockId) {
  if (blockId === COAL_ORE) return 2;
  if (blockId === IRON_ORE) return 3;
  if (blockId === GOLD_ORE) return 4;
  if (blockId === DIAMOND_ORE) return 7;
  return 0;
}

function craftXpAmount(outId) {
  if (isTool(outId)) return 3;
  if (outId === CRAFTING_TABLE || outId === FURNACE) return 2;
  return 0;
}

// ---------- World setup & migration ----------
function loadOrCreateWorld() {
  const parsed = world.loadFrom(localStorage);
  if (!parsed) {
    world = new World(1337);
    mode = 'survival';
    inv = createInventory('survival');
  } else {
    mode = parsed.extra.mode === 'creative' ? 'creative' : 'survival';
    if (parsed.version === 1 || !parsed.extra.inv) {
      inv = createInventory(mode);
    } else {
      inv = sanitizeInventory(parsed.extra.inv, mode);
    }
  }
  spawn = world.findSpawn();
  player = createPlayer(spawn);
  if (parsed && parsed.extra && parsed.extra.player && isFiniteVec(parsed.extra.player)) {
    const pp = parsed.extra.player;
    player.x = pp.x; player.y = pp.y; player.z = pp.z;
    if (Number.isFinite(pp.yaw)) player.yaw = pp.yaw;
    if (Number.isFinite(pp.pitch)) player.pitch = pp.pitch;
    player.flying = mode === 'creative' && !!pp.flying;
    if (Number.isFinite(pp.health)) player.health = Math.max(1, Math.min(20, Math.round(pp.health)));
    if (Number.isFinite(pp.hunger)) player.hunger = Math.max(0, Math.min(20, Math.round(pp.hunger)));
    if (Number.isFinite(pp.xp) && pp.xp >= 0) player.xp = Math.floor(pp.xp);
    if (Number.isFinite(pp.level) && pp.level >= 0) player.level = Math.floor(pp.level);
    if (boxCollides(world, player) || player.y < 1 || player.y > 80) {
      player.x = spawn.x; player.y = spawn.y; player.z = spawn.z;
    }
  } else {
    faceInterestingDirection();
  }
  if (parsed && parsed.extra && Number.isFinite(parsed.extra.time)) timeOfDay = parsed.extra.time;
  if (parsed && parsed.extra && parsed.extra.difficulty) difficulty = normalizeDifficulty(parsed.extra.difficulty);
  renderer.clearChunks();
  meshed.clear();
  entities.clear();
}

function isFiniteVec(p) {
  return p && Number.isFinite(p.x) && Number.isFinite(p.y) && Number.isFinite(p.z);
}

function faceInterestingDirection() {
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
      for (let y = sy; y < sy + 6; y++) if (isLog(world.getBlock(x, y, z))) { score += 1; break; }
    }
    if (score > bestScore) { bestScore = score; bestYaw = yaw; }
  }
  player.yaw = bestYaw;
  player.pitch = -0.14;
}

function saveWorld() {
  returnCraftGridToInv();
  world.saveTo(localStorage, {
    mode,
    difficulty,
    inv,
    player: {
      x: player.x, y: player.y, z: player.z,
      yaw: player.yaw, pitch: player.pitch,
      flying: player.flying, health: player.health, hunger: player.hunger,
      xp: player.xp, level: player.level,
    },
    time: timeOfDay,
  });
  saveSettings();
}

// ---------- Chunk streaming ----------
const meshed = new Set();

function neighboursReady(cx, cz) {
  return world.hasChunk(cx - 1, cz) && world.hasChunk(cx + 1, cz) && world.hasChunk(cx, cz - 1) && world.hasChunk(cx, cz + 1);
}

function rebuildChunk(cx, cz) {
  const lightGrid = world.computeChunkLight(cx, cz);
  const meshes = buildChunkMesh((x, y, z) => world.getBlock(x, y, z), cx, cz, lightGrid);
  const k = cx + ',' + cz;
  renderer.setChunkMesh(k, meshes);
  meshed.add(k);
}

function streamChunks(budgetMs) {
  const radius = QUALITY[quality].radius;
  const pcx = Math.floor(player.x / 16), pcz = Math.floor(player.z / 16);
  const start = performance.now();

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

  if (world.dirtyChunks.size) {
    for (const k of Array.from(world.dirtyChunks)) {
      const [cx, cz] = k.split(',').map(Number);
      if (Math.abs(cx - pcx) <= radius && Math.abs(cz - pcz) <= radius && neighboursReady(cx, cz)) {
        rebuildChunk(cx, cz);
      }
      world.dirtyChunks.delete(k);
    }
  }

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

  for (const k of Array.from(meshed)) {
    const [cx, cz] = k.split(',').map(Number);
    if (Math.abs(cx - pcx) > radius || Math.abs(cz - pcz) > radius) {
      renderer.deleteChunk(k);
      meshed.delete(k);
    }
  }
  world.unloadFar(pcx, pcz, radius + 2);
}

function initialLoad() {
  const radius = QUALITY[quality].radius;
  const pcx = Math.floor(player.x / 16), pcz = Math.floor(player.z / 16);
  for (let dz = -radius - 1; dz <= radius + 1; dz++) for (let dx = -radius - 1; dx <= radius + 1; dx++) world.getChunk(pcx + dx, pcz + dz);
  for (let dz = -radius; dz <= radius; dz++) for (let dx = -radius; dx <= radius; dx++) rebuildChunk(pcx + dx, pcz + dz);
  entities.ensureMobs(world, player, QUALITY[quality].mobs);
}

// ---------- Look & Helpers ----------
function isActivelyPlaying() {
  return started && !paused && !invOpen && !pickerOpen && !dead;
}
function resetMouseTrack() {
  lastMouseX = null;
  lastMouseY = null;
}
function forwardVec() {
  return cameraForward(player.yaw, player.pitch);
}
function eyePos() { return [player.x, player.y + EYE_HEIGHT, player.z]; }
function heldItemId() { return inv[slot] ? inv[slot].id : 0; }

function addLook(dx, dy) {
  applyMouseLook(player, dx, dy, 0.0024 * mouseSens, invertY);
}

function updateTarget() {
  const e = eyePos();
  const f = forwardVec();
  target = raycastVoxel(world, e[0], e[1], e[2], f[0], f[1], f[2], REACH);
}

function triggerSwing() { swingAnim = 1.0; }

// ---------- Particles ----------
function spawnCrumbs(x, y, z, id, nx = 0, ny = 1, nz = 0) {
  const c = itemColor(id);
  for (let i = 0; i < 14; i++) {
    const shade = 0.72 + Math.random() * 0.42;
    particles.push({
      x: x + 0.5 + nx * 0.38 + (Math.random() - 0.5) * 0.55,
      y: y + 0.55 + ny * 0.35 + Math.random() * 0.35,
      z: z + 0.5 + nz * 0.38 + (Math.random() - 0.5) * 0.55,
      vx: nx * 1.5 + (Math.random() - 0.5) * 3.4,
      vy: 2.3 + Math.random() * 2.8,
      vz: nz * 1.5 + (Math.random() - 0.5) * 3.4,
      r: Math.min(1, c[0] * shade),
      g: Math.min(1, c[1] * shade),
      b: Math.min(1, c[2] * shade),
      grav: 16,
      life: 0.42 + Math.random() * 0.3,
    });
  }
  if (particles.length > 220) particles.splice(0, particles.length - 220);
}

function spawnTorchParticles() {
  if (quality === 'lite') return;
  const px = Math.floor(player.x), py = Math.floor(player.y), pz = Math.floor(player.z);
  const r = 14;
  for (let dz = -r; dz <= r; dz++) {
    for (let dx = -r; dx <= r; dx++) {
      const wx = px + dx, wz = pz + dz;
      const minY = Math.max(1, py - 6), maxY = Math.min(62, py + 8);
      for (let wy = minY; wy <= maxY; wy++) {
        if (world.getBlock(wx, wy, wz) === TORCH) {
          // Warm flickering flame spark
          if (Math.random() < 0.75) {
            particles.push({
              x: wx + 0.5 + (Math.random() - 0.5) * 0.14,
              y: wy + 0.74 + Math.random() * 0.08,
              z: wz + 0.5 + (Math.random() - 0.5) * 0.14,
              vx: (Math.random() - 0.5) * 0.25,
              vy: 0.45 + Math.random() * 0.45,
              vz: (Math.random() - 0.5) * 0.25,
              r: 1.0,
              g: 0.58 + Math.random() * 0.38,
              b: 0.14 + Math.random() * 0.18,
              grav: -0.4,
              life: 0.24 + Math.random() * 0.22,
            });
          }
          // Tiny rising smoke puff
          if (Math.random() < 0.45) {
            const gShade = 0.32 + Math.random() * 0.18;
            particles.push({
              x: wx + 0.5 + (Math.random() - 0.5) * 0.18,
              y: wy + 0.86,
              z: wz + 0.5 + (Math.random() - 0.5) * 0.18,
              vx: (Math.random() - 0.5) * 0.22,
              vy: 0.65 + Math.random() * 0.4,
              vz: (Math.random() - 0.5) * 0.22,
              r: gShade, g: gShade, b: gShade + 0.02,
              grav: -0.3,
              life: 0.55 + Math.random() * 0.35,
            });
          }
        }
      }
    }
  }
  if (particles.length > 240) particles.splice(0, particles.length - 240);
}

function spawnSparkles(x, y, z, col = [0.45, 0.96, 0.35], count = 12) {
  for (let i = 0; i < count; i++) {
    const shade = 0.8 + Math.random() * 0.35;
    particles.push({
      x: x + (Math.random() - 0.5) * 0.8,
      y: y + 0.35 + Math.random() * 0.65,
      z: z + (Math.random() - 0.5) * 0.8,
      vx: (Math.random() - 0.5) * 3.4,
      vy: 1.8 + Math.random() * 2.4,
      vz: (Math.random() - 0.5) * 3.4,
      r: Math.min(1, col[0] * shade),
      g: Math.min(1, col[1] * shade),
      b: Math.min(1, col[2] * shade),
      grav: 9,
      life: 0.4 + Math.random() * 0.35,
    });
  }
  if (particles.length > 260) particles.splice(0, particles.length - 260);
}

function spawnDustPuffs(x, y, z, blockId, count = 4) {
  if (quality === 'lite') return;
  if (blockId !== GRASS && blockId !== DIRT && blockId !== SAND && blockId !== SNOW_GRASS) return;
  const base = blockId === SAND ? [0.88, 0.82, 0.62] : blockId === SNOW_GRASS ? [0.92, 0.95, 0.98] : [0.64, 0.56, 0.44];
  for (let i = 0; i < count; i++) {
    const ang = Math.random() * Math.PI * 2;
    const sp = 0.4 + Math.random() * 1.1;
    particles.push({
      x: x + (Math.random() - 0.5) * 0.45,
      y: y + 0.08 + Math.random() * 0.08,
      z: z + (Math.random() - 0.5) * 0.45,
      vx: Math.cos(ang) * sp,
      vy: 0.7 + Math.random() * 0.8,
      vz: Math.sin(ang) * sp,
      r: base[0], g: base[1], b: base[2],
      grav: 4.5,
      life: 0.25 + Math.random() * 0.22,
    });
  }
  if (particles.length > 260) particles.splice(0, particles.length - 260);
}

function spawnHeartParticles(x, y, z) {
  for (let i = 0; i < 7; i++) {
    particles.push({
      x: x + (Math.random() - 0.5) * 0.7,
      y: y + 0.8 + Math.random() * 0.5,
      z: z + (Math.random() - 0.5) * 0.7,
      vx: (Math.random() - 0.5) * 0.9,
      vy: 1.4 + Math.random() * 1.2,
      vz: (Math.random() - 0.5) * 0.9,
      r: 1.0, g: 0.35, b: 0.55,
      life: 0.65 + Math.random() * 0.3,
    });
  }
}

function updateParticles(dt) {
  for (let i = particles.length - 1; i >= 0; i--) {
    const p = particles[i];
    p.life -= dt;
    if (p.life <= 0) { particles.splice(i, 1); continue; }
    p.vy -= (p.grav != null ? p.grav : 16) * dt;
    const nx = p.x + p.vx * dt, ny = p.y + p.vy * dt, nz = p.z + p.vz * dt;
    if (isSolid(world.getBlock(Math.floor(nx), Math.floor(ny), Math.floor(nz)))) {
      particles.splice(i, 1);
      continue;
    }
    p.x = nx; p.y = ny; p.z = nz;
  }
}

// ---------- Mining, Breaking, Placing, Using ----------
function finishBreak(x, y, z, id, nx = 0, ny = 1, nz = 0) {
  const b = BLOCKS[id];
  if (!b || !b.breakable) { sound.tick(); return false; }
  const held = heldItemId();
  if (world.setBlock(x, y, z, AIR)) {
    spawnCrumbs(x, y, z, id, nx, ny, nz);
    sound.brk(b.sound);
    triggerSwing();
    if (mode === 'survival') {
      if (canHarvest(id, held)) {
        const drops = getBlockDrops(id, held);
        for (const d of drops) entities.spawnDrop(x, y, z, d.id, d.count);
        const oxp = oreXpAmount(id);
        if (oxp > 0) awardXp(oxp);
      } else {
        const hint = harvestHint(id);
        if (hint) toast(hint);
      }
      if (isTool(held)) {
        const durRes = damageToolSlot(inv, slot, 1, mode);
        if (durRes.broke) {
          sound.toolBreak();
          toast('Your ' + itemName(durRes.id) + ' broke!');
        }
        if (durRes.damaged) refreshHotbar();
      }
    }
    scheduleSave();
    updateTarget();
    return true;
  }
  return false;
}

function tryInstantBreakOrBoop() {
  const e = eyePos(), f = forwardVec();
  const nightMob = entities.raycastNightMob(e[0], e[1], e[2], f[0], f[1], f[2], 4.6);
  if (nightMob && (!target || Math.hypot(nightMob.x - e[0], nightMob.y - e[1], nightMob.z - e[2]) < target.dist)) {
    const res = entities.bonkNightMob(nightMob, player, heldItemId());
    if (res) {
      sound.slimeBonk(res.popped);
      triggerSwing();
      const col = res.type === 'purple_cube' ? [0.76, 0.42, 1.0] : [0.4, 0.96, 0.32];
      spawnSparkles(res.x, res.y, res.z, col, res.popped ? 18 : 8);
      if (res.popped) {
        for (const d of res.drops) entities.spawnDrop(Math.floor(res.x), Math.floor(res.y), Math.floor(res.z), d.id, d.count);
        awardXp(res.xp);
        scheduleSave();
      }
      return true;
    }
  }
  const mob = entities.raycastMob(e[0], e[1], e[2], f[0], f[1], f[2], 4.5);
  if (mob && (!target || Math.hypot(mob.x - e[0], mob.y - e[1], mob.z - e[2]) < target.dist)) {
    entities.boopMob(mob, player);
    spawnHeartParticles(mob.x, mob.y, mob.z);
    sound.boop(mob.type);
    triggerSwing();
    return true;
  }
  if (!target) return false;
  if (mode === 'creative') return finishBreak(target.x, target.y, target.z, target.id, target.nx, target.ny, target.nz);
  const t = getBreakTime(target.id, heldItemId(), mode);
  if (t <= 0.06) return finishBreak(target.x, target.y, target.z, target.id, target.nx, target.ny, target.nz);
  // Start mining
  mining = { x: target.x, y: target.y, z: target.z, id: target.id, progress: 0, total: t, hitTimer: 0 };
  if (!canHarvest(target.id, heldItemId())) {
    const hint = harvestHint(target.id);
    if (hint) toast(hint);
  }
  return false;
}

function stepMining(dt) {
  if (!breakHeld || !target || mode === 'creative') {
    mining = null;
    return;
  }
  if (!mining || mining.x !== target.x || mining.y !== target.y || mining.z !== target.z || mining.id !== target.id) {
    const total = getBreakTime(target.id, heldItemId(), mode);
    if (!Number.isFinite(total)) { mining = null; return; }
    mining = { x: target.x, y: target.y, z: target.z, id: target.id, progress: 0, total, hitTimer: 0 };
  }
  mining.progress += dt / Math.max(0.05, mining.total);
  mining.hitTimer -= dt;
  if (mining.hitTimer <= 0) {
    mining.hitTimer = 0.24;
    triggerSwing();
    const b = BLOCKS[mining.id];
    sound.hit(b ? b.sound : 'stone');
  }
  if (mining.progress >= 1) {
    const m = mining;
    mining = null;
    finishBreak(m.x, m.y, m.z, m.id, target.nx, target.ny, target.nz);
  }
}

function useOrPlace() {
  // 1. Interact with Crafting Table or Furnace
  if (target && isBlock(target.id)) {
    const inter = BLOCKS[target.id].interactive;
    if (inter === 'crafting') {
      openInventory('table');
      return true;
    }
    if (inter === 'furnace') {
      openInventory('furnace');
      return true;
    }
  }
  // 2. Eat Apple in Survival
  const held = heldItemId();
  if (mode === 'survival' && held === ITEM_APPLE && (player.hunger < 20 || player.health < 20)) {
    consumeSlot(inv, slot, 1);
    player.hunger = Math.min(20, player.hunger + 4);
    if (player.health < 20) player.health = Math.min(20, player.health + 2);
    sound.eat();
    triggerSwing();
    renderStatusBars();
    refreshHotbar();
    scheduleSave();
    toast('Yum! +2 Hunger');
    return true;
  }
  // 3. Place block
  if (!target || !isBlock(held)) return false;
  if (target.nx === 0 && target.ny === 0 && target.nz === 0) return false;
  const bx = target.x + target.nx, by = target.y + target.ny, bz = target.z + target.nz;
  if (by < 1 || by >= 64) return false;
  const cur = world.getBlock(bx, by, bz);
  if (cur !== AIR && cur !== WATER && BLOCKS[cur].shape !== 'cross') return false;
  if (isSolid(held) && blockIntersectsPlayer(player, bx, by, bz)) return false;
  if (world.setBlock(bx, by, bz, held)) {
    if (mode === 'survival') {
      consumeSlot(inv, slot, 1);
      refreshHotbar();
    }
    sound.place(BLOCKS[held].sound);
    triggerSwing();
    scheduleSave();
    updateTarget();
    return true;
  }
  return false;
}

function hurtPlayer(amount) {
  if (mode !== 'survival' || dead || amount <= 0) return;
  player.health = Math.max(0, player.health - amount);
  player.hurtTimer = 0.28;
  sound.hurt();
  renderStatusBars();
  $('hurt-flash').classList.add('on');
  setTimeout(() => $('hurt-flash').classList.remove('on'), 220);
  if (player.health <= 0) {
    dead = true;
    breakHeld = false; placeHeld = false;
    exitLock();
    keys.clear();
    $('dead').hidden = false;
  }
  scheduleSave();
}

function respawnPlayer() {
  const sx = Math.floor(spawn.x), sz = Math.floor(spawn.z);
  const y = world.surfaceY(sx, sz);
  player.x = sx + 0.5; player.z = sz + 0.5; player.y = y + 1;
  player.vx = player.vy = player.vz = 0;
  player.fallStart = player.y;
  player.health = 20;
  player.hunger = 20;
  player.flying = false;
  dead = false;
  $('dead').hidden = true;
  renderStatusBars();
  saveWorld();
  toast('Respawned on the surface');
}

function scheduleSave() { saveTimer = 0.8; }

// ---------- Day / Night ----------
function skyState() {
  let t = timeOfDay;
  if (dayMode === 'day') t = 0.26;
  else if (dayMode === 'sunset') t = 0.49;
  else if (dayMode === 'night') t = 0.76;
  const sunAngle = t * Math.PI * 2;
  const sun = Math.sin(sunAngle);
  const day = Math.max(0, Math.min(1, sun * 1.6 + 0.25));
  const sunsetAmt = Math.max(0, 1 - Math.abs(sun) * 3.2) * (dayMode === 'night' ? 0 : 1);
  const daylight = 0.24 + 0.76 * day;
  const mix = (a, b, k) => a.map((v, i) => v + (b[i] - v) * k);
  let horizon = mix([0.03, 0.04, 0.1], [0.62, 0.8, 0.98], day);
  let top = mix([0.01, 0.015, 0.05], [0.28, 0.55, 0.95], day);
  horizon = mix(horizon, [0.98, 0.55, 0.32], sunsetAmt * 0.85);
  top = mix(top, [0.36, 0.3, 0.55], sunsetAmt * 0.6);
  const starAlpha = Math.max(0, Math.min(1, (0.35 - day) * 2.2));
  const sunTint = mix([1.0, 1.0, 1.0], [1.14, 0.86, 0.64], sunsetAmt * 0.85);
  return { daylight, horizon, top, starAlpha, sunAngle, sunTint };
}

function cycleDayMode() {
  const order = ['day', 'sunset', 'night', 'cycle'];
  dayMode = order[(order.indexOf(dayMode) + 1) % order.length];
  updateDayButtons();
  saveSettings();
  sound.tick();
}

// ---------- UI: Hotbar, Inventory, Crafting, Furnace, Creative Picker ----------
const hotbarEl = $('hotbar');
const slotEls = [];

function makeIcon(id, size) {
  const c = document.createElement('canvas');
  c.width = size; c.height = size;
  c.className = 'icon';
  drawAnyIcon(c.getContext('2d'), atlas, id, size);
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
    el.addEventListener('pointerdown', (ev) => {
      ev.preventDefault();
      ev.stopPropagation();
      selectSlot(i);
    });
    hotbarEl.appendChild(el);
    slotEls.push(el);
  }
  refreshHotbar();
}

function formatSlotLabel(s) {
  if (!s) return '';
  if (isTool(s.id)) {
    const maxD = getToolMaxDurability(s.id);
    const cur = Number.isInteger(s.durability) ? s.durability : maxD;
    return itemName(s.id) + ' (' + cur + '/' + maxD + ')';
  }
  return itemName(s.id);
}

function appendDurabilityBar(el, s) {
  if (!s || !isTool(s.id)) return;
  const maxD = getToolMaxDurability(s.id);
  const cur = Number.isInteger(s.durability) ? s.durability : maxD;
  if (cur >= maxD) return;
  const ratio = Math.max(0, Math.min(1, cur / maxD));
  const bar = document.createElement('div');
  bar.className = 'dur-bar';
  const fill = document.createElement('div');
  fill.className = 'dur-fill';
  fill.style.width = Math.max(6, Math.round(ratio * 100)) + '%';
  fill.style.background = ratio > 0.5 ? '#4ee03b' : ratio > 0.2 ? '#f0cf2b' : '#e8382c';
  bar.appendChild(fill);
  el.appendChild(bar);
}

function refreshHotbar() {
  for (let i = 0; i < 9; i++) {
    const el = slotEls[i];
    el.innerHTML = '';
    const num = document.createElement('span');
    num.className = 'num';
    num.textContent = String(i + 1);
    el.appendChild(num);
    const s = inv[i];
    if (s) {
      el.title = formatSlotLabel(s);
      el.appendChild(makeIcon(s.id, 64));
      if (mode === 'survival' && s.count > 1) {
        const cnt = document.createElement('span');
        cnt.className = 'cnt';
        cnt.textContent = String(s.count);
        el.appendChild(cnt);
      }
      appendDurabilityBar(el, s);
    } else {
      el.title = '';
    }
    el.classList.toggle('active', i === slot);
  }
  showBlockLabel();
}

function showBlockLabel() {
  const label = $('block-label');
  const s = inv[slot];
  if (s && s.id) {
    label.textContent = formatSlotLabel(s);
    label.classList.add('show');
    labelTimer = 2.0;
  } else {
    label.classList.remove('show');
  }
}

function selectSlot(i) {
  slot = ((i % 9) + 9) % 9;
  refreshHotbar();
  sound.tick();
}

// Inventory & Crafting modal
function returnCraftGridToInv() {
  for (let i = 0; i < craftGrid.length; i++) {
    if (craftGrid[i]) {
      addItem(inv, craftGrid[i], 1);
      craftGrid[i] = 0;
    }
  }
}

function openInventory(kind = 'hand') {
  if (mode === 'creative' && kind === 'hand') {
    openPicker();
    return;
  }
  invMode = kind;
  craftGridSize = kind === 'table' ? 3 : 2;
  craftGrid = new Array(craftGridSize * craftGridSize).fill(0);
  selectedInvSlot = -1;
  invOpen = true;
  $('inv-modal').hidden = false;
  $('inv-title').textContent = kind === 'table' ? 'Crafting Table (3×3)' : kind === 'furnace' ? 'Furnace Smelting' : 'Inventory & Crafting';
  $('craft-box').hidden = kind === 'furnace';
  $('furnace-box').hidden = kind !== 'furnace';
  $('recipe-col').hidden = kind === 'furnace';
  $('craft-label').textContent = kind === 'table'
    ? '3×3 Crafting Table (click a backpack item, then a square)'
    : '2×2 Crafting (place a Crafting Table for 3×3 tools!)';
  exitLock();
  keys.clear();
  breakHeld = false; placeHeld = false;
  renderInventoryUI();
}

function closeInventory() {
  returnCraftGridToInv();
  invOpen = false;
  selectedInvSlot = -1;
  $('inv-modal').hidden = true;
  refreshHotbar();
}

function renderInventoryUI() {
  if (!invOpen) return;
  const isTable = invMode === 'table';

  // Manual crafting grid
  if (invMode !== 'furnace') {
    const cg = $('craft-grid');
    cg.className = 'craft-grid ' + (isTable ? 'g3' : 'g2');
    cg.innerHTML = '';
    for (let i = 0; i < craftGrid.length; i++) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'inv-slot';
      if (craftGrid[i]) btn.appendChild(makeIcon(craftGrid[i], 48));
      btn.addEventListener('click', () => {
        if (craftGrid[i]) {
          addItem(inv, craftGrid[i], 1);
          craftGrid[i] = 0;
          sound.tick();
        } else if (selectedInvSlot >= 0 && inv[selectedInvSlot]) {
          craftGrid[i] = inv[selectedInvSlot].id;
          consumeSlot(inv, selectedInvSlot, 1);
          if (!inv[selectedInvSlot]) selectedInvSlot = -1;
          sound.tick();
        }
        renderInventoryUI();
      });
      cg.appendChild(btn);
    }
    const matched = matchGrid(craftGrid, craftGridSize);
    const outBtn = $('craft-out');
    outBtn.innerHTML = '';
    if (matched) {
      outBtn.appendChild(makeIcon(matched.out.id, 48));
      if (matched.out.count > 1) {
        const cnt = document.createElement('span');
        cnt.className = 'cnt';
        cnt.textContent = String(matched.out.count);
        outBtn.appendChild(cnt);
      }
      outBtn.disabled = false;
      outBtn.onclick = () => {
        addItem(inv, matched.out.id, matched.out.count);
        craftGrid.fill(0);
        const cxp = craftXpAmount(matched.out.id);
        if (cxp > 0) awardXp(cxp);
        sound.craft();
        scheduleSave();
        refreshHotbar();
        renderInventoryUI();
      };
    } else {
      outBtn.disabled = true;
      outBtn.onclick = null;
    }

    // Quick-craft recipe cards
    const rList = $('recipe-list');
    rList.innerHTML = '';
    for (const rec of RECIPES) {
      if (rec.gridSize > (isTable ? 3 : 2)) continue;
      const ok = canCraft(inv, rec, isTable);
      const card = document.createElement('button');
      card.type = 'button';
      card.className = 'recipe-card' + (ok ? ' ready' : '');
      card.disabled = !ok;
      card.appendChild(makeIcon(rec.out.id, 48));
      const info = document.createElement('div');
      info.className = 'recipe-info';
      const nm = document.createElement('span');
      nm.className = 'recipe-name';
      nm.textContent = rec.name + (rec.out.count > 1 ? ' ×' + rec.out.count : '');
      const ing = document.createElement('span');
      ing.className = 'recipe-ing';
      ing.textContent = rec.ingredients.map((g) => g.count + ' ' + (g.id === ANY_LOG ? 'Log' : itemName(g.id))).join(' + ');
      info.appendChild(nm); info.appendChild(ing);
      card.appendChild(info);
      card.addEventListener('click', () => {
        if (quickCraft(inv, rec, isTable)) {
          const cxp = craftXpAmount(rec.out.id);
          if (cxp > 0) awardXp(cxp);
          sound.craft();
          scheduleSave();
          refreshHotbar();
          renderInventoryUI();
        }
      });
      rList.appendChild(card);
    }
  } else {
    // Furnace smelting list
    const sList = $('smelt-list');
    sList.innerHTML = '';
    for (const sm of SMELT_RECIPES) {
      const ok = canSmelt(inv, sm);
      const card = document.createElement('button');
      card.type = 'button';
      card.className = 'recipe-card' + (ok ? ' ready' : '');
      card.disabled = !ok;
      card.appendChild(makeIcon(sm.out.id, 48));
      const info = document.createElement('div');
      info.className = 'recipe-info';
      const nm = document.createElement('span');
      nm.className = 'recipe-name';
      nm.textContent = sm.name;
      const ing = document.createElement('span');
      ing.className = 'recipe-ing';
      ing.textContent = '1 ' + itemName(sm.input) + ' + 1 Coal or Wood';
      info.appendChild(nm); info.appendChild(ing);
      card.appendChild(info);
      card.addEventListener('click', () => {
        if (smeltItem(inv, sm)) {
          awardXp(3);
          sound.craft();
          scheduleSave();
          refreshHotbar();
          renderInventoryUI();
        }
      });
      sList.appendChild(card);
    }
  }

  // Render backpack (9..35) and hotbar (0..8)
  const renderSlots = (container, start, end) => {
    container.innerHTML = '';
    for (let i = start; i < end; i++) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'inv-slot' + (selectedInvSlot === i ? ' sel' : '');
      const s = inv[i];
      if (s) {
        btn.title = isTool(s.id) ? formatSlotLabel(s) : itemName(s.id) + ' (' + s.count + ')';
        btn.appendChild(makeIcon(s.id, 48));
        if (s.count > 1) {
          const cnt = document.createElement('span');
          cnt.className = 'cnt';
          cnt.textContent = String(s.count);
          btn.appendChild(cnt);
        }
        appendDurabilityBar(btn, s);
      }
      btn.addEventListener('click', () => {
        if (selectedInvSlot < 0) {
          if (inv[i]) { selectedInvSlot = i; sound.tick(); }
        } else if (selectedInvSlot === i) {
          selectedInvSlot = -1;
        } else {
          swapSlots(inv, selectedInvSlot, i);
          selectedInvSlot = -1;
          sound.tick();
          scheduleSave();
          refreshHotbar();
        }
        renderInventoryUI();
      });
      container.appendChild(btn);
    }
  };
  renderSlots($('backpack-grid'), 9, 36);
  renderSlots($('inv-hotbar-grid'), 0, 9);
}

// Creative Block Picker
function buildPicker() {
  const grid = $('picker-grid');
  grid.innerHTML = '';
  for (const id of CREATIVE_CATALOG) {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'pick';
    b.appendChild(makeIcon(id, 56));
    const name = document.createElement('span');
    name.textContent = itemName(id);
    b.appendChild(name);
    b.addEventListener('click', () => {
      inv[pickerTargetSlot] = isTool(id) ? createToolSlot(id) : { id, count: 64 };
      refreshHotbar();
      scheduleSave();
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
  resetMouseTrack();
}

function openPause() {
  paused = true;
  resetMouseTrack();
  $('pause').hidden = false;
  exitLock();
  keys.clear();
  breakHeld = false; placeHeld = false;
  updatePauseButtons();
}
function closePause() {
  paused = false;
  $('pause').hidden = true;
  resetMouseTrack();
}

function setMode(newMode) {
  if (newMode !== 'survival' && newMode !== 'creative') return;
  if (mode === newMode) return;
  mode = newMode;
  if (mode === 'survival') {
    player.flying = false;
    // Keep collected items if switching back, or if creative hotbar was full of 64s when switching on title before starting:
    if (!started) inv = createInventory('survival');
  } else {
    if (!started || inv.every((s) => !s)) inv = createInventory('creative');
  }
  updateModeButtons();
  renderStatusBars();
  refreshHotbar();
  saveWorld();
  sound.tick();
}

function updateModeButtons() {
  document.querySelectorAll('[data-mode]').forEach((b) => b.classList.toggle('on', b.dataset.mode === mode));
  $('inv-btn').textContent = mode === 'creative' ? 'Blocks' : 'Craft';
}

function updateDifficultyButtons() {
  document.querySelectorAll('[data-diff]').forEach((b) => b.classList.toggle('on', b.dataset.diff === difficulty));
}

function setDifficulty(d) {
  const next = normalizeDifficulty(d);
  difficulty = next;
  updateDifficultyButtons();
  if (difficulty === 'peaceful') {
    const removed = entities.clearNightMobs();
    for (const rm of removed) {
      spawnSparkles(rm.x, rm.y, rm.z, rm.type === 'purple_cube' ? [0.76, 0.42, 1.0] : [0.4, 0.96, 0.32], 10);
    }
  }
  saveSettings();
  if (started) saveWorld();
  sound.tick();
  toast('Difficulty: ' + DIFFICULTIES[difficulty].label);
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
  $('pause-fly').textContent = mode === 'creative' ? 'Fly: ' + (player.flying ? 'On' : 'Off') : 'Fly: Creative Only';
  $('pause-sound').textContent = 'Sound: ' + (sound.muted ? 'Off' : 'On');
  $('pause-music').textContent = 'Piano: ' + (sound.musicOn ? 'On' : 'Off');
  if ($('sens-slider')) $('sens-slider').value = String(mouseSens);
  if ($('sens-val')) $('sens-val').textContent = mouseSens.toFixed(1) + '×';
  if ($('invert-y-btn')) $('invert-y-btn').textContent = 'Invert Y: ' + (invertY ? 'On' : 'Off');
  updateModeButtons();
  updateDifficultyButtons();
  updateQualityButtons();
  updateDayButtons();
}

function toast(msg) {
  const t = $('toast');
  t.textContent = msg;
  t.classList.add('show');
  clearTimeout(toast.timer);
  toast.timer = setTimeout(() => t.classList.remove('show'), 2400);
}

function startGame() {
  started = true;
  resetMouseTrack();
  $('title').hidden = true;
  sound.unlock();
  requestLock();
  renderStatusBars();
  refreshHotbar();
  if (mode === 'survival' && inv.every((s) => !s)) {
    toast('Survival! Punch a tree to collect logs & craft tools');
  }
}

function startNewWorld(newMode) {
  const seed = randomSeed();
  try { localStorage.removeItem(SAVE_KEY); } catch { /* ignore */ }
  mode = newMode;
  world = new World(seed);
  inv = createInventory(mode);
  spawn = world.findSpawn();
  player = createPlayer(spawn);
  faceInterestingDirection();
  renderer.clearChunks();
  meshed.clear();
  entities.clear();
  initialLoad();
  updateModeButtons();
  renderStatusBars();
  refreshHotbar();
  saveWorld();
  closePause();
  toast('New ' + (mode === 'survival' ? 'Survival' : 'Creative') + ' world! Seed ' + seed);
}

function requestLock() {
  if (isTouch()) return;
  try {
    const p = canvas.requestPointerLock && canvas.requestPointerLock();
    if (p && p.catch) p.catch(() => {});
  } catch { /* fallback drag look */ }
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
  if (e.repeat) { keys.add(code); return; }
  sound.unlock();
  if (code === 'Escape' || code === 'KeyP') {
    if (invOpen) closeInventory();
    else if (pickerOpen) closePicker();
    else if (started && paused) closePause();
    else if (started && !dead) openPause();
    return;
  }
  if (code === 'KeyB' || code === 'KeyI' || code === 'Tab') {
    if (!started || dead) return;
    if (invOpen) closeInventory();
    else if (pickerOpen) closePicker();
    else { if (paused) closePause(); openInventory('hand'); }
    return;
  }
  if (!started) {
    if (code === 'Enter' || code === 'Space') startGame();
    return;
  }
  if (invOpen || pickerOpen || paused || dead) return;
  if (/^Digit[1-9]$/.test(code)) selectSlot(Number(code.slice(5)) - 1);
  if (code === 'KeyF') toggleFly();
  if (code === 'F3') { e.preventDefault(); showFps = !showFps; $('fps').hidden = !showFps; saveSettings(); }
  if (code === 'KeyX' || code === 'KeyZ') { breakHeld = true; tryInstantBreakOrBoop(); }
  if (code === 'KeyE' || code === 'KeyR') { useOrPlace(); placeHeld = true; }
  if (code === 'Space') {
    const now = performance.now() / 1000;
    if (now - lastSpaceTap < 0.3 && mode === 'creative') toggleFly();
    lastSpaceTap = now;
  }
  keys.add(code);
});
window.addEventListener('keyup', (e) => {
  keys.delete(e.code);
  if (e.code === 'KeyX' || e.code === 'KeyZ') { breakHeld = false; mining = null; }
  if (e.code === 'KeyE' || e.code === 'KeyR') placeHeld = false;
});
window.addEventListener('blur', () => { keys.clear(); breakHeld = false; placeHeld = false; mining = null; });

function toggleFly() {
  if (mode !== 'creative') {
    toast('Switch to Creative mode in Menu to fly');
    return;
  }
  player.flying = !player.flying;
  player.vy = 0;
  toast(player.flying ? 'Flying! Space = up, C or Q = down' : 'Flying off');
  sound.tick();
}

document.addEventListener('pointerlockchange', () => {
  pointerLocked = document.pointerLockElement === canvas;
  resetMouseTrack();
});
window.addEventListener('focus', () => resetMouseTrack());
window.addEventListener('blur', () => { cursorInCanvas = false; resetMouseTrack(); });
canvas.addEventListener('mouseenter', (e) => {
  cursorInCanvas = true;
  lastMouseX = e.clientX;
  lastMouseY = e.clientY;
});
canvas.addEventListener('mouseleave', () => {
  cursorInCanvas = false;
  resetMouseTrack();
});

// Immediate mouse look: works both WITH Pointer Lock AND WITHOUT Pointer Lock (no drag needed!)
document.addEventListener('mousemove', (e) => {
  if (!isActivelyPlaying()) return;
  if (pointerLocked) {
    addLook(e.movementX || 0, e.movementY || 0);
    return;
  }
  if (isTouch()) return;
  if (e.target !== canvas && !dragging) return;
  const rect = canvas.getBoundingClientRect();
  if (rect.width > 0) {
    cursorInCanvas = e.clientX >= rect.left && e.clientX <= rect.right && e.clientY >= rect.top && e.clientY <= rect.bottom;
    cursorNormX = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
  }
  if (lastMouseX !== null && lastMouseY !== null) {
    const dx = e.clientX - lastMouseX;
    const dy = e.clientY - lastMouseY;
    if (dragging) {
      dragMoved += Math.abs(dx) + Math.abs(dy);
      if (dragMoved > 6) { breakHeld = false; mining = null; }
    }
    if (dx !== 0 || dy !== 0) addLook(dx, dy);
  }
  lastMouseX = e.clientX;
  lastMouseY = e.clientY;
});

canvas.addEventListener('contextmenu', (e) => e.preventDefault());
window.addEventListener('contextmenu', (e) => { if (e.target === canvas) e.preventDefault(); });

canvas.addEventListener('mousedown', (e) => {
  if (!isActivelyPlaying()) return;
  sound.unlock();
  if (e.button === 0) {
    if (!pointerLocked && !isTouch()) requestLock();
    dragging = true;
    dragMoved = 0;
    lastMouseX = e.clientX;
    lastMouseY = e.clientY;
    mouseDownButton = 0;
    breakHeld = true;
    if (pointerLocked) tryInstantBreakOrBoop();
  } else if (e.button === 2) {
    e.preventDefault();
    useOrPlace();
    placeHeld = true;
  } else if (e.button === 1) {
    e.preventDefault();
  }
});
window.addEventListener('mouseup', (e) => {
  if (e.button === 0) {
    if (dragging && !pointerLocked && dragMoved < 6 && isActivelyPlaying() && mouseDownButton === 0) {
      tryInstantBreakOrBoop();
    }
    dragging = false;
    breakHeld = false;
    mining = null;
  }
  if (e.button === 2) placeHeld = false;
});

canvas.addEventListener('wheel', (e) => {
  if (!started || invOpen || pickerOpen || paused) return;
  e.preventDefault();
  selectSlot(slot + (e.deltaY > 0 ? 1 : -1));
}, { passive: false });

// Touch controls
let lookTouchId = null, lookLast = null, lookStart = null, lookStartTime = 0;
canvas.addEventListener('touchstart', (e) => {
  if (!started || paused || invOpen || pickerOpen || dead) return;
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
      if (dt < 220 && moved < 10) tryInstantBreakOrBoop();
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
  bindHold('t-break', () => { breakHeld = true; tryInstantBreakOrBoop(); }, () => { breakHeld = false; mining = null; });
  bindHold('t-place', () => { useOrPlace(); }, null);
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
$('fps-btn').addEventListener('click', () => { showFps = !showFps; $('fps').hidden = !showFps; saveSettings(); });
$('sound-btn').addEventListener('click', () => { sound.setMuted(!sound.muted); $('sound-btn').textContent = sound.muted ? '🔇' : '🔊'; saveSettings(); });
$('music-btn').addEventListener('click', () => {
  sound.setMusic(!sound.musicOn);
  $('music-btn').classList.toggle('on', sound.musicOn);
  saveSettings();
  toast(sound.musicOn ? 'Peaceful Piano: On' : 'Peaceful Piano: Off');
});
$('menu-btn').addEventListener('click', () => { if (started && !dead) { if (paused) closePause(); else openPause(); } });
$('inv-btn').addEventListener('click', () => {
  if (!started || dead) return;
  if (invOpen) closeInventory();
  else if (pickerOpen) closePicker();
  else openInventory('hand');
});

$('resume-btn').addEventListener('click', closePause);
$('pause-day').addEventListener('click', cycleDayMode);
$('pause-fly').addEventListener('click', () => { toggleFly(); updatePauseButtons(); });
$('pause-sound').addEventListener('click', () => { sound.setMuted(!sound.muted); $('sound-btn').textContent = sound.muted ? '🔇' : '🔊'; updatePauseButtons(); saveSettings(); });
$('pause-music').addEventListener('click', () => { sound.setMusic(!sound.musicOn); $('music-btn').classList.toggle('on', sound.musicOn); updatePauseButtons(); saveSettings(); });
$('pause-inv').addEventListener('click', () => { closePause(); openInventory('hand'); });
$('respawn-btn').addEventListener('click', () => {
  const sx = Math.floor(player.x), sz = Math.floor(player.z);
  const y = world.surfaceY(sx, sz);
  player.x = sx + 0.5; player.z = sz + 0.5; player.y = y + 1;
  player.vx = player.vy = player.vz = 0; player.fallStart = player.y;
  player.flying = false;
  closePause();
  toast('Back on the surface');
});
$('reset-btn').addEventListener('click', () => startNewWorld('survival'));
$('reset-creative-btn').addEventListener('click', () => startNewWorld('creative'));
$('inv-close').addEventListener('click', closeInventory);
$('craft-clear').addEventListener('click', () => { returnCraftGridToInv(); sound.tick(); renderInventoryUI(); });
$('picker-close').addEventListener('click', closePicker);
$('dead-respawn').addEventListener('click', respawnPlayer);
if ($('sens-slider')) {
  $('sens-slider').addEventListener('input', (e) => {
    mouseSens = Math.max(0.2, Math.min(2.5, parseFloat(e.target.value) || 1.0));
    if ($('sens-val')) $('sens-val').textContent = mouseSens.toFixed(1) + '×';
    saveSettings();
  });
}
if ($('invert-y-btn')) {
  $('invert-y-btn').addEventListener('click', () => {
    invertY = !invertY;
    updatePauseButtons();
    saveSettings();
    sound.tick();
  });
}

document.querySelectorAll('[data-quality]').forEach((b) => b.addEventListener('click', () => setQuality(b.dataset.quality)));
document.querySelectorAll('[data-mode]').forEach((b) => b.addEventListener('click', () => setMode(b.dataset.mode)));
document.querySelectorAll('[data-diff]').forEach((b) => b.addEventListener('click', () => setDifficulty(b.dataset.diff)));

window.addEventListener('beforeunload', () => { if (started) saveWorld(); });
document.addEventListener('visibilitychange', () => { if (document.hidden && started) saveWorld(); });

function onResize() {
  renderer.resize(window.innerWidth, window.innerHeight, QUALITY[quality].dpr);
}
window.addEventListener('resize', onResize);

// ---------- Main Loop ----------
let lastT = performance.now();
let autoSaveAccum = 0;
let mobCheckAccum = 0;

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
  const lookSpeed = 1.9 * dt;
  if (keys.has('ArrowLeft')) player.yaw += lookSpeed;
  if (keys.has('ArrowRight')) player.yaw -= lookSpeed;
  if (keys.has('ArrowUp')) player.pitch = Math.min(Math.PI / 2 - 0.01, player.pitch + lookSpeed);
  if (keys.has('ArrowDown')) player.pitch = Math.max(-Math.PI / 2 + 0.01, player.pitch - lookSpeed);
  return { forward, strafe, sprint, jump, down };
}

function frame(now) {
  requestAnimationFrame(frame);
  let dt = (now - lastT) / 1000;
  lastT = now;
  if (!(dt > 0)) dt = 0.016;
  dt = Math.min(dt, 0.1);
  elapsed += dt;

  fpsAccum += dt; fpsFrames++;
  if (fpsAccum >= 0.5) {
    fps = fpsFrames / fpsAccum;
    fpsAccum = 0; fpsFrames = 0;
    if (showFps) {
      $('fps').textContent = Math.floor(player.x) + ', ' + Math.floor(player.y) + ', ' + Math.floor(player.z) + ' • ' + compassFacing(player.yaw) + ' • ' + Math.round(fps) + ' FPS';
    }
  }

  const active = isActivelyPlaying();
  if (active) {
    // Gentle edge-turn in outer 7% left/right edges when Pointer Lock is not active
    if (!pointerLocked && cursorInCanvas && !isTouch()) {
      if (cursorNormX < 0.07) {
        const edge = (0.07 - cursorNormX) / 0.07;
        addLook(-edge * 420 * dt, 0);
      } else if (cursorNormX > 0.93) {
        const edge = (cursorNormX - 0.93) / 0.07;
        addLook(edge * 420 * dt, 0);
      }
    }
    const input = gatherInput(dt);
    const ev = stepPlayer(world, player, input, dt);
    if (ev.splashed) sound.splash();
    if (ev.jumped) sound.step('grass');
    const belowBlock = world.getBlock(Math.floor(player.x), Math.floor(player.y - 0.1), Math.floor(player.z));
    if (ev.landed && ev.fallDistance > 0.6) {
      spawnDustPuffs(player.x, player.y, player.z, belowBlock, 6);
    }
    if (input.sprint && ev.moved > 0.01 && player.onGround && !player.flying) {
      dustAccum += dt;
      if (dustAccum >= 0.14) {
        dustAccum = 0;
        spawnDustPuffs(player.x, player.y, player.z, belowBlock, 2);
      }
    }
    if (player.walked - lastStepDist > 2.3) {
      lastStepDist = player.walked;
      sound.step(BLOCKS[belowBlock] ? BLOCKS[belowBlock].sound : 'grass');
    }

    const dCfg = DIFFICULTIES[difficulty] || DIFFICULTIES.normal;

    // Survival fall damage, difficulty-scaled hunger drain, and natural regeneration
    if (mode === 'survival') {
      if (ev.landed && ev.fallDistance > 3.5) {
        const rawDmg = computeFallDamage(ev.fallDistance);
        const dmg = rawDmg > 0 ? Math.max(1, Math.round(rawDmg * dCfg.damageMult)) : 0;
        if (dmg > 0) hurtPlayer(dmg);
      }
      if (dCfg.hungerMult > 0) {
        if (input.sprint && ev.moved > 0.01) hungerAccum += dt * 0.45 * dCfg.hungerMult;
        if (ev.jumped) hungerAccum += 0.15 * dCfg.hungerMult;
        if (hungerAccum >= 18) {
          hungerAccum = 0;
          if (player.hunger > 0) {
            player.hunger--;
            renderStatusBars();
          }
        }
      } else {
        hungerAccum = 0;
      }
      const canRegen = (dCfg.passiveRegen || player.hunger >= 18) && player.health < 20;
      if (canRegen) {
        regenAccum += dt;
        const interval = dCfg.passiveRegen ? 2.5 : 4.0;
        if (regenAccum >= interval) {
          regenAccum = 0;
          player.health = Math.min(20, player.health + 1);
          renderStatusBars();
        }
      } else {
        regenAccum = 0;
      }
      if (dCfg.hungerMult > 0 && player.hunger === 0 && player.health > 2) {
        starveAccum += dt;
        if (starveAccum >= 5.0) {
          starveAccum = 0;
          hurtPlayer(1);
        }
      } else {
        starveAccum = 0;
      }
    }

    if (player.hurtTimer > 0) player.hurtTimer = Math.max(0, player.hurtTimer - dt);
    if (player.invulnTimer > 0) player.invulnTimer = Math.max(0, player.invulnTimer - dt);
    if (ev.fellOut || !playerIsFinite(player)) respawnPlayer();

    // View bob & sprint FOV
    const moving = ev.moved > 0.002 && player.onGround && !player.flying;
    if (moving) {
      bobPhase += dt * (input.sprint ? 11 : 7.5);
      bobAmp += (1 - bobAmp) * Math.min(1, dt * 10);
    } else {
      bobAmp += (0 - bobAmp) * Math.min(1, dt * 8);
    }
    const targetFov = (input.sprint && ev.moved > 0.01) ? 79 : 72;
    currentFov += (targetFov - currentFov) * Math.min(1, dt * 10);
    if (swingAnim > 0) swingAnim = Math.max(0, swingAnim - dt * 4.5);

    updateTarget();
    stepMining(dt);

    actionCooldown -= dt;
    if ((mode === 'creative' && breakHeld) || placeHeld) {
      if (actionCooldown <= 0) {
        if (mode === 'creative' && breakHeld) tryInstantBreakOrBoop();
        else if (placeHeld) useOrPlace();
        actionCooldown = 0.24;
      }
    }

    // Item drop physics & magnetic pickup
    const picked = entities.updateDrops(world, player, inv, dt);
    if (picked.length) {
      sound.pickup();
      refreshHotbar();
      scheduleSave();
      toast('+ ' + picked.map((p) => p.count + ' ' + itemName(p.id)).join(', '));
    }

    // Friendly mobs
    entities.updateMobs(world, dt);
    mobCheckAccum += dt;
    if (mobCheckAccum > 4) {
      mobCheckAccum = 0;
      entities.ensureMobs(world, player, QUALITY[quality].mobs);
    }

    // Kid-safe night slimes & purple cubes (Easy / Normal / Hard)
    const curSky = skyState();
    const nightHit = entities.updateNightMobs(world, player, dCfg, dt, mode);
    if (nightHit) {
      player.vx = nightHit.knockX;
      player.vz = nightHit.knockZ;
      player.vy = 4.2;
      player.onGround = false;
      player.invulnTimer = 0.85;
      hurtPlayer(nightHit.damage);
    }
    nightMobCheckAccum += dt;
    if (nightMobCheckAccum > 1.8) {
      nightMobCheckAccum = 0;
      const dissolved = entities.ensureNightMobs(world, player, dCfg, quality === 'lite', curSky.daylight);
      for (const rm of dissolved) {
        spawnSparkles(rm.x, rm.y, rm.z, rm.type === 'purple_cube' ? [0.76, 0.42, 1.0] : [0.4, 0.96, 0.32], 10);
      }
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
    player.yaw += dt * 0.03;
    entities.updateMobs(world, dt);
  }

  $('underwater').classList.toggle('on', !!player.headInWater);
  torchFxAccum += dt;
  if (torchFxAccum >= 0.14) {
    torchFxAccum = 0;
    spawnTorchParticles();
  }
  updateParticles(dt);
  streamChunks(started ? 6 : 8);
  if (active || !started) updateTarget();

  const sky = skyState();
  const radius = QUALITY[quality].radius;
  const crackStage = (mining && mining.progress > 0.02) ? Math.min(5, Math.floor(mining.progress * 6)) : -1;

  renderer.render({
    eye: eyePos(),
    forward: forwardVec(),
    fov: (currentFov * Math.PI) / 180,
    tilt: player.hurtTimer > 0 ? Math.sin(player.hurtTimer * 22) * 0.08 : 0,
    skyTop: sky.top,
    skyHorizon: sky.horizon,
    fogColor: sky.horizon,
    fogNear: radius * 16 * 0.55,
    fogFar: radius * 16 * 0.98,
    daylight: sky.daylight,
    sunTint: sky.sunTint,
    starAlpha: sky.starAlpha,
    sunAngle: sky.sunAngle,
    time: elapsed,
    lite: quality === 'lite',
    visibleKeys: meshed,
    target: active ? target : null,
    crackStage: active ? crackStage : -1,
    mobs: entities.mobs.map((m) => (m.shadowY = contactShadowY(world, m.x, m.y, m.z), m)),
    nightMobs: entities.nightMobs.map((m) => (m.shadowY = contactShadowY(world, m.x, m.y, m.z), m)),
    drops: entities.drops.map((d) => (d.shadowY = contactShadowY(world, d.x, d.y, d.z), d)),
    particles,
    underwater: player.headInWater,
    showHand: started && !dead,
    heldId: heldItemId(),
    bobPhase,
    bobAmp,
    swing: swingAnim,
  });
}

// ---------- Boot ----------
loadOrCreateWorld();
buildHotbar();
buildPicker();
setupTouchButtons();
updateModeButtons();
updateDifficultyButtons();
updateQualityButtons();
updateDayButtons();
renderStatusBars();
$('fps').hidden = !showFps;
$('sound-btn').textContent = sound.muted ? '🔇' : '🔊';
$('music-btn').classList.toggle('on', sound.musicOn);
onResize();
initialLoad();
requestAnimationFrame(frame);

// Debug / test hooks for automated verification
window.__piCraft = {
  get player() { return player; },
  get world() { return world; },
  get target() { return target; },
  get inv() { return inv; },
  get entities() { return entities; },
  get mode() { return mode; },
  get difficulty() { return difficulty; },
  get mouseSens() { return mouseSens; },
  get invertY() { return invertY; },
  forward() { return forwardVec(); },
  start: startGame,
  setMode,
  setDifficulty,
  setQuality,
  awardXp,
  compassFacing: () => compassFacing(player.yaw),
  spawnNightMob(x, y, z, type = 'slime') { return entities.spawnNightMob(x, y, z, type); },
  damageHeldTool(amount = 1) {
    const res = damageToolSlot(inv, slot, amount, mode);
    if (res.broke) { sound.toolBreak(); toast('Your ' + itemName(res.id) + ' broke!'); }
    refreshHotbar();
    return res;
  },
  setDayMode(m) { dayMode = m; updateDayButtons(); },
  setLook(yaw, pitch) { player.yaw = yaw; player.pitch = pitch; updateTarget(); },
  teleport(x, y, z) { player.x = x; player.y = y; player.z = z; player.fallStart = y; },
  breakBlock() {
    updateTarget();
    if (!target) return false;
    return finishBreak(target.x, target.y, target.z, target.id, target.nx, target.ny, target.nz);
  },
  placeBlock() { updateTarget(); return useOrPlace(); },
  setMiningProgress(p) {
    updateTarget();
    if (target) mining = { x: target.x, y: target.y, z: target.z, id: target.id, progress: p, total: 1, hitTimer: 1 };
    else mining = null;
  },
  giveItem(id, count = 1) { addItem(inv, id, count); refreshHotbar(); },
  selectSlot,
  openInventory,
  closeInventory,
  openPicker,
  openPause,
  spawnDrop(x, y, z, id, c = 1) { return entities.spawnDrop(x, y, z, id, c); },
  hurtPlayer,
  stats() {
    return {
      fps, meshed: meshed.size, deltas: world.deltas.size,
      quality, difficulty, dayMode, mode, flying: player.flying,
      health: player.health, hunger: player.hunger, xp: player.xp, level: player.level,
      facing: compassFacing(player.yaw),
      slot, held: heldItemId(), drops: entities.drops.length, mobs: entities.mobs.length, nightMobs: entities.nightMobs.length,
      seed: world.seed,
    };
  },
  normalizeSeed,
};
