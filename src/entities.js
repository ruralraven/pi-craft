// Friendly blocky mobs (Sheep, Cow, Pig, Chicken) and spinning magnetic dropped items. Pure JS.
import { GRASS, WATER, isSolid, itemColor } from './blocks.js';
import { addItem, canFitItem } from './inventory.js';

export const MOB_TYPES = ['sheep', 'cow', 'pig', 'chicken'];

export class EntityManager {
  constructor() {
    this.drops = [];
    this.mobs = [];
    this.time = 0;
  }

  clear() {
    this.drops.length = 0;
    this.mobs.length = 0;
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
