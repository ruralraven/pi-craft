// Player physics, camera look math, AABB voxel collision, contact shadow helper, and DDA raycast.
import { WATER, WORLD_H, isSolid, isTargetable } from './blocks.js';

export const PLAYER_HALF_W = 0.3;
export const PLAYER_HEIGHT = 1.8;
export const EYE_HEIGHT = 1.62;
export const REACH = 6;

export const GRAVITY = 26;
export const JUMP_SPEED = 8.6;
export const WALK_SPEED = 4.4;
export const SPRINT_SPEED = 6.8;
export const FLY_SPEED = 10.5;
export const FLY_SPRINT_SPEED = 17;

export function createPlayer(spawn) {
  return {
    x: spawn.x, y: spawn.y, z: spawn.z,
    vx: 0, vy: 0, vz: 0,
    yaw: 0, pitch: 0,
    onGround: false,
    flying: false,
    inWater: false,
    headInWater: false,
    walked: 0,
    fallStart: spawn.y,
    health: 20,
    hunger: 20,
    hurtTimer: 0,
    invulnTimer: 0,
    xp: 0,
    level: 0,
  };
}

/** Canonical camera forward vector: yaw=0 looks along -Z, pitch>0 looks UP. */
export function cameraForward(yaw, pitch) {
  const cp = Math.cos(pitch);
  return [-Math.sin(yaw) * cp, Math.sin(pitch), -Math.cos(yaw) * cp];
}

/** Canonical horizontal right vector: normalize(cross(forward, [0, 1, 0])). */
export function cameraRight(yaw) {
  return [Math.cos(yaw), 0, -Math.sin(yaw)];
}

/**
 * Apply mouse movement (dx, dy in screen pixels: dx>0 right, dy<0 up) to player yaw & pitch.
 * - Mouse UP (dy < 0)    -> looks UP    (pitch increases, forward.y increases) when invertY=false
 * - Mouse DOWN (dy > 0)  -> looks DOWN  (pitch decreases, forward.y decreases) when invertY=false
 * - Mouse RIGHT (dx > 0) -> looks RIGHT (yaw decreases -> turns along +cameraRight)
 * - Mouse LEFT (dx < 0)  -> looks LEFT  (yaw increases -> turns along -cameraRight)
 */
export function applyMouseLook(player, dx, dy, sens = 0.0024, invertY = false) {
  if (!Number.isFinite(dx) || !Number.isFinite(dy)) return;
  const cdx = Math.max(-160, Math.min(160, dx));
  const cdy = Math.max(-160, Math.min(160, dy));
  player.yaw -= cdx * sens;
  player.pitch += (invertY ? cdy : -cdy) * sens;
  const lim = Math.PI / 2 - 0.01;
  if (player.pitch > lim) player.pitch = lim;
  if (player.pitch < -lim) player.pitch = -lim;
}

/** Find ground surface Y directly below (x, y, z) for soft contact shadows (or null if >3 blocks drop). */
export function contactShadowY(world, x, y, z) {
  const bx = Math.floor(x), bz = Math.floor(z);
  const startY = Math.floor(y);
  for (let yy = startY; yy >= Math.max(0, startY - 3); yy--) {
    if (isSolid(world.getBlock(bx, yy, bz))) return yy + 1.015;
  }
  return null;
}

export function playerBox(p) {
  return {
    minX: p.x - PLAYER_HALF_W, maxX: p.x + PLAYER_HALF_W,
    minY: p.y, maxY: p.y + PLAYER_HEIGHT,
    minZ: p.z - PLAYER_HALF_W, maxZ: p.z + PLAYER_HALF_W,
  };
}

export function boxCollides(world, p) {
  const b = playerBox(p);
  const eps = 1e-7;
  const x0 = Math.floor(b.minX), x1 = Math.floor(b.maxX - eps);
  const y0 = Math.floor(b.minY), y1 = Math.floor(b.maxY - eps);
  const z0 = Math.floor(b.minZ), z1 = Math.floor(b.maxZ - eps);
  for (let y = y0; y <= y1; y++) {
    for (let z = z0; z <= z1; z++) {
      for (let x = x0; x <= x1; x++) {
        if (y < 0) return true;
        if (isSolid(world.getBlock(x, y, z))) return true;
      }
    }
  }
  return false;
}

export function blockIntersectsPlayer(p, bx, by, bz) {
  const b = playerBox(p);
  return bx + 1 > b.minX && bx < b.maxX && by + 1 > b.minY && by < b.maxY && bz + 1 > b.minZ && bz < b.maxZ;
}

function moveAxis(world, p, axis, amount) {
  if (amount === 0) return false;
  p[axis] += amount;
  if (!boxCollides(world, p)) return false;
  const b = playerBox(p);
  if (axis === 'y') {
    if (amount < 0) p.y = Math.floor(b.minY) + 1;
    else p.y = Math.ceil(b.maxY) - 1 - PLAYER_HEIGHT;
  } else if (axis === 'x') {
    if (amount > 0) p.x = Math.floor(b.maxX) - PLAYER_HALF_W - 1e-5;
    else p.x = Math.floor(b.minX) + 1 + PLAYER_HALF_W + 1e-5;
  } else {
    if (amount > 0) p.z = Math.floor(b.maxZ) - PLAYER_HALF_W - 1e-5;
    else p.z = Math.floor(b.minZ) + 1 + PLAYER_HALF_W + 1e-5;
  }
  if (boxCollides(world, p)) p[axis] -= amount;
  return true;
}

export function stepPlayer(world, p, input, dt) {
  const events = { landed: false, jumped: false, splashed: false, fallDistance: 0, fellOut: false, moved: 0 };
  if (!(dt > 0)) return events;
  dt = Math.min(dt, 0.05);

  const feetBlock = world.getBlock(Math.floor(p.x), Math.floor(p.y + 0.2), Math.floor(p.z));
  const wasInWater = p.inWater;
  p.inWater = feetBlock === WATER || world.getBlock(Math.floor(p.x), Math.floor(p.y + 0.9), Math.floor(p.z)) === WATER;
  p.headInWater = world.getBlock(Math.floor(p.x), Math.floor(p.y + EYE_HEIGHT), Math.floor(p.z)) === WATER;
  if (p.inWater && !wasInWater) events.splashed = true;

  const sinY = Math.sin(p.yaw), cosY = Math.cos(p.yaw);
  const fx = -sinY, fz = -cosY;
  const rx = cosY, rz = -sinY;
  let mx = fx * (input.forward || 0) + rx * (input.strafe || 0);
  let mz = fz * (input.forward || 0) + rz * (input.strafe || 0);
  const len = Math.hypot(mx, mz);
  if (len > 1) { mx /= len; mz /= len; }

  const canSprint = input.sprint && (p.flying || p.hunger > 4);
  let speed = canSprint ? SPRINT_SPEED : WALK_SPEED;
  if (p.flying) speed = input.sprint ? FLY_SPRINT_SPEED : FLY_SPEED;
  else if (p.inWater) speed *= 0.6;

  const targetVx = mx * speed, targetVz = mz * speed;
  const accel = p.onGround || p.flying ? 18 : 8;
  const k = Math.min(1, accel * dt);
  p.vx += (targetVx - p.vx) * k;
  p.vz += (targetVz - p.vz) * k;

  if (p.flying) {
    let vy = 0;
    if (input.jump) vy += FLY_SPEED * 0.8;
    if (input.down) vy -= FLY_SPEED * 0.8;
    p.vy += (vy - p.vy) * Math.min(1, 14 * dt);
  } else if (p.inWater) {
    p.vy -= GRAVITY * 0.22 * dt;
    if (p.vy < -3.0) p.vy = -3.0;
    if (input.jump) p.vy += (4.6 - p.vy) * Math.min(1, 10 * dt);
  } else {
    p.vy -= GRAVITY * dt;
    if (p.vy < -50) p.vy = -50;
    if (input.jump && p.onGround) {
      p.vy = JUMP_SPEED;
      p.onGround = false;
      events.jumped = true;
    }
  }

  const px = p.x, pz = p.z;
  const wasGround = p.onGround;

  const maxMove = Math.max(Math.abs(p.vx * dt), Math.abs(p.vy * dt), Math.abs(p.vz * dt));
  const steps = Math.max(1, Math.ceil(maxMove / 0.4));
  const sdt = dt / steps;
  let hitY = false, hitDown = false;
  for (let i = 0; i < steps; i++) {
    if (moveAxis(world, p, 'x', p.vx * sdt)) p.vx = 0;
    if (moveAxis(world, p, 'z', p.vz * sdt)) p.vz = 0;
    const dy = p.vy * sdt;
    if (moveAxis(world, p, 'y', dy)) {
      hitY = true;
      if (dy < 0) hitDown = true;
      p.vy = 0;
    }
  }

  p.onGround = false;
  if (hitDown) p.onGround = true;
  else if (p.vy <= 0) {
    const probe = { x: p.x, y: p.y - 0.02, z: p.z };
    if (boxCollides(world, probe)) p.onGround = true;
  }

  if (p.flying || p.inWater) {
    p.fallStart = p.y;
  } else if (p.onGround) {
    if (!wasGround && hitY) {
      events.landed = true;
      const dist = p.fallStart - p.y;
      if (dist > 0) events.fallDistance = dist;
    }
    p.fallStart = p.y;
  } else if (p.y > p.fallStart) {
    p.fallStart = p.y;
  }

  const moved = Math.hypot(p.x - px, p.z - pz);
  events.moved = moved;
  if (p.onGround && !p.flying) p.walked += moved;
  events.stepped = p.onGround && !p.flying && moved > 0;

  if (p.y < -20) events.fellOut = true;
  return events;
}

export function computeFallDamage(fallDistance) {
  if (!(fallDistance > 3.5)) return 0;
  return Math.max(1, Math.floor(fallDistance - 3));
}

export function raycastVoxel(world, ox, oy, oz, dx, dy, dz, maxDist = REACH) {
  const len = Math.hypot(dx, dy, dz);
  if (!(len > 0)) return null;
  dx /= len; dy /= len; dz /= len;
  let x = Math.floor(ox), y = Math.floor(oy), z = Math.floor(oz);
  const stepX = dx > 0 ? 1 : -1, stepY = dy > 0 ? 1 : -1, stepZ = dz > 0 ? 1 : -1;
  const tDeltaX = dx !== 0 ? Math.abs(1 / dx) : Infinity;
  const tDeltaY = dy !== 0 ? Math.abs(1 / dy) : Infinity;
  const tDeltaZ = dz !== 0 ? Math.abs(1 / dz) : Infinity;
  let tMaxX = dx !== 0 ? ((dx > 0 ? x + 1 - ox : ox - x) * tDeltaX) : Infinity;
  let tMaxY = dy !== 0 ? ((dy > 0 ? y + 1 - oy : oy - y) * tDeltaY) : Infinity;
  let tMaxZ = dz !== 0 ? ((dz > 0 ? z + 1 - oz : oz - z) * tDeltaZ) : Infinity;
  let nx = 0, ny = 0, nz = 0;
  let dist = 0;

  for (let i = 0; i < 256; i++) {
    if (y >= 0 && y < WORLD_H) {
      const id = world.getBlock(x, y, z);
      if (isTargetable(id)) return { x, y, z, nx, ny, nz, id, dist };
    }
    if (tMaxX < tMaxY && tMaxX < tMaxZ) {
      x += stepX; dist = tMaxX; tMaxX += tDeltaX; nx = -stepX; ny = 0; nz = 0;
    } else if (tMaxY < tMaxZ) {
      y += stepY; dist = tMaxY; tMaxY += tDeltaY; nx = 0; ny = -stepY; nz = 0;
    } else {
      z += stepZ; dist = tMaxZ; tMaxZ += tDeltaZ; nx = 0; ny = 0; nz = -stepZ;
    }
    if (dist > maxDist) return null;
  }
  return null;
}

export function playerIsFinite(p) {
  return [p.x, p.y, p.z, p.vx, p.vy, p.vz, p.yaw, p.pitch].every(Number.isFinite);
}

// Difficulty rules table (v3.1)
export const DIFFICULTIES = {
  peaceful: {
    id: 'peaceful', label: 'Peaceful',
    hungerMult: 0.0, damageMult: 0.5,
    maxNightBalanced: 0, maxNightLite: 0,
    slimeSpeed: 0, allowPurple: false, passiveRegen: true,
  },
  easy: {
    id: 'easy', label: 'Easy',
    hungerMult: 0.6, damageMult: 0.6,
    maxNightBalanced: 3, maxNightLite: 2,
    slimeSpeed: 2.0, allowPurple: false, passiveRegen: false,
  },
  normal: {
    id: 'normal', label: 'Normal',
    hungerMult: 1.0, damageMult: 1.0,
    maxNightBalanced: 5, maxNightLite: 3,
    slimeSpeed: 2.5, allowPurple: true, passiveRegen: false,
  },
  hard: {
    id: 'hard', label: 'Hard',
    hungerMult: 1.4, damageMult: 1.5,
    maxNightBalanced: 7, maxNightLite: 4,
    slimeSpeed: 3.1, allowPurple: true, passiveRegen: false,
  },
};

export function normalizeDifficulty(d) {
  return d && Object.prototype.hasOwnProperty.call(DIFFICULTIES, d) ? d : 'normal';
}

/** XP required to advance from level -> level + 1. */
export function xpToNext(level) {
  const lv = Number.isFinite(level) ? Math.max(0, Math.floor(level)) : 0;
  return 7 + lv * 4;
}

/** Add XP to a player/state object ({ xp, level }) and handle multi-level-ups. */
export function addXp(state, amount) {
  if (!state) return { leveledUp: 0, level: 0, xp: 0, next: xpToNext(0) };
  if (!Number.isFinite(state.level) || state.level < 0) state.level = 0;
  if (!Number.isFinite(state.xp) || state.xp < 0) state.xp = 0;
  const add = Number.isFinite(amount) && amount > 0 ? Math.floor(amount) : 0;
  state.xp += add;
  let leveledUp = 0;
  while (state.xp >= xpToNext(state.level)) {
    state.xp -= xpToNext(state.level);
    state.level += 1;
    leveledUp += 1;
  }
  return { leveledUp, level: state.level, xp: state.xp, next: xpToNext(state.level) };
}

/**
 * Cardinal compass facing ('N', 'E', 'S', 'W') matching cameraForward(yaw, 0):
 * yaw = 0 -> forward (0, 0, -1) -> 'N'
 * yaw = -PI/2 -> forward (+1, 0, 0) -> 'E'
 * yaw = PI -> forward (0, 0, +1) -> 'S'
 * yaw = +PI/2 -> forward (-1, 0, 0) -> 'W'
 */
export function compassFacing(yaw) {
  const fx = -Math.sin(yaw);
  const fz = -Math.cos(yaw);
  if (Math.abs(fz) >= Math.abs(fx)) return fz <= 0 ? 'N' : 'S';
  return fx >= 0 ? 'E' : 'W';
}
