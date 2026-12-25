// Friendly blocky mobs (Sheep, Cow, Pig, Chicken) and spinning magnetic dropped items. Pure JS.
import { GRASS, WATER, ITEM_COAL, IRON_ORE, ITEM_APPLE, getToolInfo, isSolid, itemColor } from './blocks.js';
import { addItem, canFitItem } from './inventory.js';

export const MOB_TYPES = ['sheep', 'cow', 'pig', 'chicken'];
export const NIGHT_MOB_TYPES = ['slime', 'purple_cube'];

export class EntityManager {
  constructor() {
    this.drops = [];
    this.mobs = [];
    this.nightMobs = [];
    this.time = 0;
  }

  clear() {
    this.drops.length = 0;
    this.mobs.length = 0;
    this.nightMobs.length = 0;
  }

  clearNightMobs() {
    const removed = this.nightMobs.map((m) => ({ x: m.x, y: m.y, z: m.z, type: m.type }));
    this.nightMobs.length = 0;
    return removed;
  }

  spawnNightMob(x, y, z, type = 'slime', rng = Math.random) {
    const isPurple = type === 'purple_cube';
    const m = {
      type: isPurple ? 'purple_cube' : 'slime',
      x, y, z,
      vx: 0, vy: 0, vz: 0,
      yaw: rng() * Math.PI * 2,
      hp: isPurple ? 6 : 4,
      maxHp: isPurple ? 6 : 4,
      size: isPurple ? 0.92 : 0.82,
      hopTimer: 0.4 + rng() * 0.9,
      hitFlash: 0,
      onGround: true,
      seed: rng() * 100,
    };
    this.nightMobs.push(m);
    return m;
  }

  /**
   * Ensure kid-safe night enemies exist during nighttime on Easy/Normal/Hard.
   * Returns array of dissolved mobs ({ x, y, z, type }) if sunrise or Peaceful cleared them.
   */
  ensureNightMobs(world, player, diffCfg, lite, daylight, rng = Math.random) {
    if (!diffCfg || diffCfg.id === 'peaceful' || daylight > 0.65) {
      return this.clearNightMobs();
    }
    const cap = lite ? diffCfg.maxNightLite : diffCfg.maxNightBalanced;
    if (cap <= 0) return this.clearNightMobs();
    for (let i = this.nightMobs.length - 1; i >= 0; i--) {
      const m = this.nightMobs[i];
      if (Math.hypot(m.x - player.x, m.z - player.z) > 56) this.nightMobs.splice(i, 1);
    }
    while (this.nightMobs.length > cap) this.nightMobs.pop();
    let tries = 0;
    while (this.nightMobs.length < cap && tries < 24) {
      tries++;
      const ang = rng() * Math.PI * 2;
      const dist = 11 + rng() * 18;
      const bx = Math.floor(player.x + Math.cos(ang) * dist);
      const bz = Math.floor(player.z + Math.sin(ang) * dist);
      if (!world.hasChunk(Math.floor(bx / 16), Math.floor(bz / 16))) continue;
      const sy = world.surfaceY(bx, bz);
      const surf = world.getBlock(bx, sy, bz);
      if (surf === WATER || world.getBlock(bx, sy + 1, bz) === WATER) continue;
      if (!isSolid(surf)) continue;
      const type = (diffCfg.allowPurple && rng() < 0.38) ? 'purple_cube' : 'slime';
      this.spawnNightMob(bx + 0.5, sy + 1, bz + 0.5, type, rng);
    }
    return [];
  }

  /**
   * Step night slimes & purple cubes: hop cheerfully toward player, apply knockback,
   * and detect gentle bump hits on Survival players.
   */
  updateNightMobs(world, player, diffCfg, dt, mode = 'survival', rng = Math.random) {
    let playerHit = null;
    const baseSpeed = diffCfg ? diffCfg.slimeSpeed : 2.4;
    const dmgMult = diffCfg ? diffCfg.damageMult : 1.0;

    for (const m of this.nightMobs) {
      if (m.hitFlash > 0) m.hitFlash = Math.max(0, m.hitFlash - dt);
      const dx = player.x - m.x;
      const dz = player.z - m.z;
      const dist = Math.hypot(dx, dz);
      if (dist > 0.05) {
        m.yaw = Math.atan2(dx, dz);
      }

      // Cheerful hopping toward player
      m.hopTimer -= dt;
      if (m.onGround && m.hopTimer <= 0) {
        const sp = baseSpeed * (m.type === 'purple_cube' ? 0.94 : 1.05);
        m.vy = (m.type === 'purple_cube' ? 6.2 : 6.8) + rng() * 0.9;
        if (dist > 0.25 && dist < 34) {
          m.vx += (dx / dist) * sp;
          m.vz += (dz / dist) * sp;
        }
        m.onGround = false;
        m.hopTimer = (m.type === 'purple_cube' ? 0.85 : 0.65) + rng() * 0.55;
      }

      // Horizontal motion + voxel collision
      const nx = m.x + m.vx * dt;
      const nz = m.z + m.vz * dt;
      if (!isSolid(world.getBlock(Math.floor(nx), Math.floor(m.y + 0.15), Math.floor(m.z)))) m.x = nx;
      else m.vx *= -0.35;
      if (!isSolid(world.getBlock(Math.floor(m.x), Math.floor(m.y + 0.15), Math.floor(nz)))) m.z = nz;
      else m.vz *= -0.35;

      const drag = m.onGround ? Math.max(0, 1 - 8 * dt) : Math.max(0, 1 - 2.2 * dt);
      m.vx *= drag;
      m.vz *= drag;

      // Gravity
      m.vy = Math.max(-20, m.vy - 22 * dt);
      const ny = m.y + m.vy * dt;
      if (m.vy <= 0 && isSolid(world.getBlock(Math.floor(m.x), Math.floor(ny), Math.floor(m.z)))) {
        m.y = Math.floor(ny) + 1;
        m.vy = 0;
        m.onGround = true;
      } else {
        m.y = ny;
        m.onGround = false;
      }
      if (m.y < 1) { m.y = world.surfaceY(Math.floor(m.x), Math.floor(m.z)) + 1; m.vy = 0; }

      // Check gentle bump against Survival player
      if (!playerHit && mode === 'survival' && (player.invulnTimer || 0) <= 0) {
        const hDist = Math.hypot(player.x - m.x, player.z - m.z);
        const vDist = Math.abs((player.y + 0.8) - (m.y + m.size * 0.5));
        if (hDist < 0.95 && vDist < 1.25) {
          const baseDmg = m.type === 'purple_cube' ? 3 : 2;
          const damage = Math.max(1, Math.round(baseDmg * dmgMult));
          const invD = hDist > 0.01 ? 1 / hDist : 1;
          playerHit = {
            damage,
            knockX: (player.x - m.x) * invD * 5.2,
            knockZ: (player.z - m.z) * invD * 5.2,
            mob: m,
          };
          // Bounce the slime back too so it doesn't stick to the player
          m.vx = -(player.x - m.x) * invD * 4.0;
          m.vz = -(player.z - m.z) * invD * 4.0;
          m.vy = 4.2;
          m.onGround = false;
        }
      }
    }
    return playerHit;
  }

  /** Raycast player's look ray against night slimes / purple cubes. */
  raycastNightMob(ox, oy, oz, dx, dy, dz, maxDist = 4.6) {
    let best = null, bestT = maxDist;
    for (const m of this.nightMobs) {
      const r = m.size * 0.72;
      const cy = m.y + m.size * 0.5;
      const cx = m.x - ox, cdy = cy - oy, cz = m.z - oz;
      const proj = cx * dx + cdy * dy + cz * dz;
      if (proj < 0 || proj > bestT) continue;
      const px = ox + dx * proj - m.x;
      const py = oy + dy * proj - cy;
      const pz = oz + dz * proj - m.z;
      if (px * px + py * py + pz * pz <= r * r) {
        best = m;
        bestT = proj;
      }
    }
    return best;
  }

  /**
   * Bonk a night slime or purple cube! Tools deal bonus bonk power.
   * Returns { popped, hp, drops, xp, x, y, z, type }.
   */
  bonkNightMob(mob, player, heldItemId = 0, rng = Math.random) {
    if (!mob) return null;
    const tool = getToolInfo(heldItemId);
    const power = tool ? (tool.tool === 'axe' || tool.tool === 'pickaxe' ? 3 : 2) : 1.5;
    mob.hp -= power;
    mob.hitFlash = 0.24;
    const dx = mob.x - player.x;
    const dz = mob.z - player.z;
    const d = Math.hypot(dx, dz) || 1;
    mob.vx = (dx / d) * 6.4;
    mob.vz = (dz / d) * 6.4;
    mob.vy = 5.4;
    mob.onGround = false;

    if (mob.hp <= 0) {
      const idx = this.nightMobs.indexOf(mob);
      if (idx >= 0) this.nightMobs.splice(idx, 1);
      const drops = [];
      const roll = rng();
      if (mob.type === 'purple_cube') {
        drops.push({ id: roll < 0.55 ? IRON_ORE : ITEM_COAL, count: 1 });
        if (rng() < 0.3) drops.push({ id: ITEM_APPLE, count: 1 });
      } else {
        drops.push({ id: roll < 0.6 ? ITEM_COAL : roll < 0.85 ? ITEM_APPLE : IRON_ORE, count: 1 });
      }
      const xp = mob.type === 'purple_cube' ? 5 : 3;
      return { popped: true, hp: 0, drops, xp, x: mob.x, y: mob.y, z: mob.z, type: mob.type };
    }
    return { popped: false, hp: mob.hp, drops: [], xp: 0, x: mob.x, y: mob.y, z: mob.z, type: mob.type };
  }

  spawnDrop(x, y, z, id, count = 1, rng = Math.random) {
    if (!id || count <= 0) return null;
    const drop = {
      x: x + 0.35 + rng() * 0.3,
      y: y + 0.45,
      z: z + 0.35 + rng() * 0.3,
      vx: (rng() - 0.5) * 2.4,
      vy: 3.0 + rng() * 1.4,
      vz: (rng() - 0.5) * 2.4,
      id,
      count,
      age: 0,
      spin: rng() * Math.PI * 2,
      color: itemColor(id),
    };
    this.drops.push(drop);
    if (this.drops.length > 64) this.drops.shift();
    return drop;
  }

  /**
   * Update dropped items: gravity, ground rest, magnet toward player, pickup into inv.
   * Returns array of picked-up { id, count }.
   */
  updateDrops(world, player, inv, dt) {
    const picked = [];
    for (let i = this.drops.length - 1; i >= 0; i--) {
      const d = this.drops[i];
      d.age += dt;
      d.spin += dt * 2.6;
      if (d.age > 180) { this.drops.splice(i, 1); continue; }

      const px = player.x, py = player.y + 0.75, pz = player.z;
      const dx = px - d.x, dy = py - d.y, dz = pz - d.z;
      const dist = Math.hypot(dx, dy, dz);

      if (d.age > 0.28 && dist < 2.6 && canFitItem(inv, d.id, 1)) {
        const pull = Math.min(14, 5 + (2.6 - dist) * 5);
        const invD = dist > 0.001 ? 1 / dist : 0;
        d.vx = dx * invD * pull;
        d.vy = dy * invD * pull;
        d.vz = dz * invD * pull;
        d.x += d.vx * dt;
        d.y += d.vy * dt;
        d.z += d.vz * dt;
        if (dist < 0.85) {
          const left = addItem(inv, d.id, d.count);
          const got = d.count - left;
          if (got > 0) picked.push({ id: d.id, count: got });
          if (left <= 0) { this.drops.splice(i, 1); continue; }
          d.count = left;
        }
        continue;
      }

      // Gravity + simple voxel ground rest
      d.vy = Math.max(-16, d.vy - 18 * dt);
      const nx = d.x + d.vx * dt;
      const nz = d.z + d.vz * dt;
      if (!isSolid(world.getBlock(Math.floor(nx), Math.floor(d.y), Math.floor(d.z)))) d.x = nx;
      else d.vx *= -0.3;
      if (!isSolid(world.getBlock(Math.floor(d.x), Math.floor(d.y), Math.floor(nz)))) d.z = nz;
      else d.vz *= -0.3;

      const ny = d.y + d.vy * dt;
      if (d.vy < 0 && isSolid(world.getBlock(Math.floor(d.x), Math.floor(ny - 0.16), Math.floor(d.z)))) {
        d.y = Math.floor(ny - 0.16) + 1 + 0.16;
        d.vy = 0;
        d.vx *= Math.max(0, 1 - 10 * dt);
        d.vz *= Math.max(0, 1 - 10 * dt);
      } else {
        d.y = ny;
      }
      if (d.y < 1) this.drops.splice(i, 1);
    }
    return picked;
  }

  /** Ensure friendly mobs exist near the player up to maxCount. */
  ensureMobs(world, player, maxCount, rng = Math.random) {
    // Despawn mobs very far away
    for (let i = this.mobs.length - 1; i >= 0; i--) {
      const m = this.mobs[i];
      if (Math.hypot(m.x - player.x, m.z - player.z) > 64) this.mobs.splice(i, 1);
    }
    let tries = 0;
    while (this.mobs.length < maxCount && tries < 24) {
      tries++;
      const ang = rng() * Math.PI * 2;
      const dist = 7 + rng() * 24;
      const wx = Math.floor(player.x + Math.cos(ang) * dist);
      const wz = Math.floor(player.z + Math.sin(ang) * dist);
      if (!world.hasChunk(Math.floor(wx / 16), Math.floor(wz / 16))) continue;
      const sy = world.surfaceY(wx, wz);
      if (world.getBlock(wx, sy, wz) !== GRASS) continue;
      if (world.getBlock(wx, sy + 1, wz) === WATER || isSolid(world.getBlock(wx, sy + 1, wz))) continue;
      const type = MOB_TYPES[Math.floor(rng() * MOB_TYPES.length)];
      this.mobs.push({
        type,
        x: wx + 0.5, y: sy + 1, z: wz + 0.5,
        vy: 0,
        yaw: rng() * Math.PI * 2,
        headYaw: 0,
        walkPhase: rng() * 6,
        state: 'idle', // idle | walk | flee
        timer: 1 + rng() * 3,
        fleeTimer: 0,
        boopTimer: 0,
        onGround: true,
      });
    }
  }

  updateMobs(world, dt, rng = Math.random) {
    this.time += dt;
    for (const m of this.mobs) {
      m.timer -= dt;
      if (m.boopTimer > 0) m.boopTimer -= dt;
      if (m.fleeTimer > 0) {
        m.fleeTimer -= dt;
        m.state = 'flee';
      } else if (m.timer <= 0) {
        if (m.state === 'walk' || m.state === 'flee') {
          m.state = 'idle';
          m.timer = 1.2 + rng() * 2.8;
          m.headYaw = (rng() - 0.5) * 0.8;
        } else {
          m.state = 'walk';
          m.yaw += (rng() - 0.5) * 2.6;
          m.headYaw = 0;
          m.timer = 1.5 + rng() * 3.0;
        }
      }

      const speed = m.state === 'flee' ? 3.4 : m.state === 'walk' ? 1.35 : 0;
      if (speed > 0) {
        const dx = Math.sin(m.yaw), dz = Math.cos(m.yaw);
        const nx = m.x + dx * speed * dt;
        const nz = m.z + dz * speed * dt;
        const bx = Math.floor(nx), bz = Math.floor(nz), by = Math.floor(m.y);
        const blocked = isSolid(world.getBlock(bx, by, bz));
        const blockedHead = isSolid(world.getBlock(bx, by + 1, bz));
        const waterAhead = world.getBlock(bx, by - 1, bz) === WATER || world.getBlock(bx, by, bz) === WATER;
        // Check pit (>2 blocks drop)
        const drop1 = !isSolid(world.getBlock(bx, by - 1, bz));
        const drop2 = drop1 && !isSolid(world.getBlock(bx, by - 2, bz));
        const drop3 = drop2 && !isSolid(world.getBlock(bx, by - 3, bz));

        if (waterAhead || drop3) {
          m.yaw += Math.PI * (0.6 + rng() * 0.8);
        } else if (blocked && !blockedHead && m.onGround) {
          m.vy = 6.8; // hop up 1-block ledge
          m.onGround = false;
        } else if (blocked && blockedHead) {
          m.yaw += Math.PI * (0.5 + rng() * 0.9);
        } else {
          m.x = nx; m.z = nz;
          m.walkPhase += dt * speed * 4.5;
        }
      }

      // Gravity
      m.vy = Math.max(-20, m.vy - 22 * dt);
      const ny = m.y + m.vy * dt;
      if (m.vy <= 0 && isSolid(world.getBlock(Math.floor(m.x), Math.floor(ny), Math.floor(m.z)))) {
        m.y = Math.floor(ny) + 1;
        m.vy = 0;
        m.onGround = true;
      } else {
        m.y = ny;
        m.onGround = false;
      }
      if (m.y < 1) { m.y = world.surfaceY(Math.floor(m.x), Math.floor(m.z)) + 1; m.vy = 0; }
    }
  }

  /**
   * Check if the player's look ray hits a friendly mob within maxDist.
   * Returns the closest mob or null.
   */
  raycastMob(ox, oy, oz, dx, dy, dz, maxDist = 4.5) {
    let best = null, bestT = maxDist;
    for (const m of this.mobs) {
      const h = m.type === 'chicken' ? 0.8 : 1.25;
      const r = m.type === 'chicken' ? 0.4 : 0.65;
      const cx = m.x - ox, cy = m.y + h * 0.5 - oy, cz = m.z - oz;
      const proj = cx * dx + cy * dy + cz * dz;
      if (proj < 0 || proj > bestT) continue;
      const px = ox + dx * proj - m.x;
      const py = oy + dy * proj - (m.y + h * 0.5);
      const pz = oz + dz * proj - m.z;
      if (px * px + py * py + pz * pz <= r * r) {
        best = m;
        bestT = proj;
      }
    }
    return best;
  }

  boopMob(mob, player) {
    if (!mob) return;
    mob.yaw = Math.atan2(mob.x - player.x, mob.z - player.z);
    mob.vy = 5.6;
    mob.onGround = false;
    mob.fleeTimer = 2.6;
    mob.boopTimer = 0.6;
  }
}
