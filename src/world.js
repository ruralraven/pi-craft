// Seeded procedural world, chunk storage, BFS block-light, deltas, and v1->v2 save migration.
import {
  AIR, GRASS, DIRT, STONE, LOG, BIRCH_LOG, SPRUCE_LOG,
  LEAVES, BIRCH_LEAVES, SPRUCE_LEAVES, SAND, WATER,
  COAL_ORE, IRON_ORE, GOLD_ORE, DIAMOND_ORE,
  SNOW_GRASS, BEDROCK, TALL_GRASS, POPPY, DANDELION, SUGAR_CANE,
  MOSSY_COBBLE, PUMPKIN, CORNFLOWER, OXEYE_DAISY, RED_MUSHROOM, BROWN_MUSHROOM,
  CHUNK_X, CHUNK_Z, WORLD_H, isValidBlockId, isSolid, isOpaque, blockLightLevel, isLog,
} from './blocks.js';

export const SEA_LEVEL = 23;
export const SNOW_LEVEL = 41;
export const SAVE_KEY = 'pi-craft-save-v1';
export const SAVE_VERSION = 2;

const CHUNK_VOL = CHUNK_X * WORLD_H * CHUNK_Z;

export function chunkIndex(lx, y, lz) {
  return (y * CHUNK_Z + lz) * CHUNK_X + lx;
}

export function hashString(str) {
  let h = 2166136261 >>> 0;
  const s = String(str);
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function hash2(x, z, seed) {
  let h = Math.imul(x | 0, 374761393) ^ Math.imul(z | 0, 668265263) ^ Math.imul(seed | 0, 1442695041);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}

function hash3(x, y, z, seed) {
  let h = Math.imul(x | 0, 374761393) ^ Math.imul(y | 0, 2246822519) ^ Math.imul(z | 0, 668265263) ^ Math.imul(seed | 0, 3266489917);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}

function smooth(t) { return t * t * (3 - 2 * t); }
function lerp(a, b, t) { return a + (b - a) * t; }

export function valueNoise2(x, z, seed) {
  const x0 = Math.floor(x), z0 = Math.floor(z);
  const tx = smooth(x - x0), tz = smooth(z - z0);
  const a = hash2(x0, z0, seed), b = hash2(x0 + 1, z0, seed);
  const c = hash2(x0, z0 + 1, seed), d = hash2(x0 + 1, z0 + 1, seed);
  return lerp(lerp(a, b, tx), lerp(c, d, tx), tz);
}

export function fbm2(x, z, seed, octaves = 4) {
  let amp = 1, freq = 1, sum = 0, norm = 0;
  for (let i = 0; i < octaves; i++) {
    sum += amp * valueNoise2(x * freq, z * freq, seed + i * 101);
    norm += amp;
    amp *= 0.5;
    freq *= 2;
  }
  return sum / norm;
}

export function valueNoise3(x, y, z, seed) {
  const x0 = Math.floor(x), y0 = Math.floor(y), z0 = Math.floor(z);
  const tx = smooth(x - x0), ty = smooth(y - y0), tz = smooth(z - z0);
  const c000 = hash3(x0, y0, z0, seed), c100 = hash3(x0 + 1, y0, z0, seed);
  const c010 = hash3(x0, y0 + 1, z0, seed), c110 = hash3(x0 + 1, y0 + 1, z0, seed);
  const c001 = hash3(x0, y0, z0 + 1, seed), c101 = hash3(x0 + 1, y0, z0 + 1, seed);
  const c011 = hash3(x0, y0 + 1, z0 + 1, seed), c111 = hash3(x0 + 1, y0 + 1, z0 + 1, seed);
  const x00 = lerp(c000, c100, tx), x10 = lerp(c010, c110, tx);
  const x01 = lerp(c001, c101, tx), x11 = lerp(c011, c111, tx);
  return lerp(lerp(x00, x10, ty), lerp(x01, x11, ty), tz);
}

export function normalizeSeed(seed) {
  if (typeof seed === 'number' && Number.isFinite(seed)) return seed >>> 0;
  if (typeof seed === 'string' && seed.length) {
    if (/^\d+$/.test(seed.trim())) return Number(seed.trim()) >>> 0;
    return hashString(seed.trim());
  }
  return 1337;
}

export function randomSeed() {
  return (Math.floor(Math.random() * 0xffffffff) >>> 0) || 1;
}

export function terrainHeight(x, z, seed) {
  const base = fbm2(x * 0.018, z * 0.018, seed, 4);
  const detail = fbm2(x * 0.07 + 50, z * 0.07 - 30, seed + 7, 3);
  const mountainMask = fbm2(x * 0.006 + 200, z * 0.006 + 200, seed + 13, 3);
  let h = 17 + base * 15 + (detail - 0.5) * 3.5;
  const m = Math.max(0, mountainMask - 0.56) / 0.44;
  h += m * m * 34 + m * 4;
  h = Math.round(h);
  if (h < 4) h = 4;
  if (h > WORLD_H - 10) h = WORLD_H - 10;
  return h;
}

function columnSurfaceBlock(h) {
  if (h >= SNOW_LEVEL) return SNOW_GRASS;
  if (h <= SEA_LEVEL + 1) return SAND;
  return GRASS;
}

export class World {
  constructor(seed = 1337) {
    this.seed = normalizeSeed(seed);
    this.chunks = new Map();
    this.deltas = new Map();
    this.dirtyChunks = new Set();
    this.lightSources = new Map(); // "x,y,z" -> light level (fast lookup for BFS)
    this.generatedCount = 0;
  }

  key(cx, cz) { return cx + ',' + cz; }
  hasChunk(cx, cz) { return this.chunks.has(this.key(cx, cz)); }

  getChunk(cx, cz) {
    const k = this.key(cx, cz);
    let c = this.chunks.get(k);
    if (!c) {
      c = this.generateChunk(cx, cz);
      this.chunks.set(k, c);
    }
    return c;
  }

  generateChunk(cx, cz) {
    const data = new Uint8Array(CHUNK_VOL);
    const seed = this.seed;
    const x0 = cx * CHUNK_X, z0 = cz * CHUNK_Z;
    const heights = new Int16Array(CHUNK_X * CHUNK_Z);

    for (let lz = 0; lz < CHUNK_Z; lz++) {
      for (let lx = 0; lx < CHUNK_X; lx++) {
        const wx = x0 + lx, wz = z0 + lz;
        const h = terrainHeight(wx, wz, seed);
        heights[lz * CHUNK_X + lx] = h;
        const sandy = h <= SEA_LEVEL + 1;
        const top = columnSurfaceBlock(h);
        for (let y = 0; y <= h; y++) {
          let id;
          if (y === 0) id = BEDROCK;
          else if (y === h) id = top;
          else if (y >= h - 3) id = sandy ? SAND : DIRT;
          else {
            id = STONE;
            const nCoal = valueNoise3(wx * 0.22, y * 0.3, wz * 0.22, seed + 31);
            const nIron = valueNoise3(wx * 0.23 - 11, y * 0.31 + 5, wz * 0.23 + 7, seed + 43);
            const nGold = valueNoise3(wx * 0.25 + 9, y * 0.33, wz * 0.25 - 4, seed + 57);
            const nDiam = valueNoise3(wx * 0.3 - 3, y * 0.36, wz * 0.3 + 8, seed + 91);
            if (y <= 12 && nDiam > 0.80) id = DIAMOND_ORE;
            else if (y <= 22 && nGold > 0.79) id = GOLD_ORE;
            else if (y <= 34 && y <= h - 4 && nIron > 0.76) id = IRON_ORE;
            else if (y <= h - 4 && nCoal > 0.75) id = COAL_ORE;
          }
          data[chunkIndex(lx, y, lz)] = id;
        }
        for (let y = h + 1; y <= SEA_LEVEL; y++) data[chunkIndex(lx, y, lz)] = WATER;
      }
    }

    // Caves & overhangs
    for (let lz = 0; lz < CHUNK_Z; lz++) {
      for (let lx = 0; lx < CHUNK_X; lx++) {
        const wx = x0 + lx, wz = z0 + lz;
        const h = heights[lz * CHUNK_X + lx];
        const maxY = Math.min(h, WORLD_H - 1);
        for (let y = 2; y <= maxY; y++) {
          const idx = chunkIndex(lx, y, lz);
          const cur = data[idx];
          if (cur === AIR || cur === WATER || cur === BEDROCK) continue;
          const a = valueNoise3(wx * 0.075, y * 0.11, wz * 0.075, seed + 201);
          const b = valueNoise3(wx * 0.075 + 40, y * 0.11 - 20, wz * 0.075 + 40, seed + 202);
          const d = (a - 0.5) * (a - 0.5) + (b - 0.5) * (b - 0.5);
          const nearSurface = y > h - 3;
          if (d < (nearSurface ? 0.0022 : 0.0045)) data[idx] = AIR;
        }
      }
    }

    // Trees (Oak, Birch, Spruce)
    for (let tz = z0 - 2; tz < z0 + CHUNK_Z + 2; tz++) {
      for (let tx = x0 - 2; tx < x0 + CHUNK_X + 2; tx++) {
        const tree = this.treeAt(tx, tz);
        if (!tree) continue;
        this.stampTree(data, x0, z0, tx, tz, tree);
      }
    }

    // Ground plants: tall grass, poppies, dandelions on grass; sugar cane on sand near water.
    for (let lz = 0; lz < CHUNK_Z; lz++) {
      for (let lx = 0; lx < CHUNK_X; lx++) {
        const wx = x0 + lx, wz = z0 + lz;
        const h = heights[lz * CHUNK_X + lx];
        if (h + 1 >= WORLD_H) continue;
        const ground = data[chunkIndex(lx, h, lz)];
        const above = data[chunkIndex(lx, h + 1, lz)];
        if (above !== AIR) continue;
        if (ground === GRASS) {
          const r = hash2(wx, wz, seed + 909);
          if (r < 0.105) data[chunkIndex(lx, h + 1, lz)] = TALL_GRASS;
          else if (r < 0.119) data[chunkIndex(lx, h + 1, lz)] = POPPY;
          else if (r < 0.133) data[chunkIndex(lx, h + 1, lz)] = DANDELION;
          else if (r < 0.146) data[chunkIndex(lx, h + 1, lz)] = CORNFLOWER;
          else if (r < 0.159) data[chunkIndex(lx, h + 1, lz)] = OXEYE_DAISY;
          else if (r < 0.166) data[chunkIndex(lx, h + 1, lz)] = RED_MUSHROOM;
          else if (r < 0.173) data[chunkIndex(lx, h + 1, lz)] = BROWN_MUSHROOM;
          else if (r < 0.177) data[chunkIndex(lx, h + 1, lz)] = PUMPKIN;
          else if (r < 0.180 && lx > 1 && lx < CHUNK_X - 2 && lz > 1 && lz < CHUNK_Z - 2) {
            if (hash2(wx, wz, seed + 919) < 0.55) {
              data[chunkIndex(lx, h + 1, lz)] = MOSSY_COBBLE;
              if (data[chunkIndex(lx + 1, h, lz)] === GRASS && data[chunkIndex(lx + 1, h + 1, lz)] === AIR) data[chunkIndex(lx + 1, h + 1, lz)] = MOSSY_COBBLE;
              if (h + 2 < WORLD_H && hash2(wx + 1, wz, seed + 920) < 0.5) data[chunkIndex(lx, h + 2, lz)] = MOSSY_COBBLE;
            } else {
              const logId = hash2(wx, wz, seed + 921) < 0.5 ? LOG : BIRCH_LOG;
              data[chunkIndex(lx, h + 1, lz)] = logId;
              if (data[chunkIndex(lx + 1, h, lz)] === GRASS && data[chunkIndex(lx + 1, h + 1, lz)] === AIR) data[chunkIndex(lx + 1, h + 1, lz)] = logId;
              if (data[chunkIndex(lx - 1, h, lz)] === GRASS && data[chunkIndex(lx - 1, h + 1, lz)] === AIR) data[chunkIndex(lx - 1, h + 1, lz)] = logId;
            }
          }
        } else if (ground === SAND && h === SEA_LEVEL) {
          const r = hash2(wx, wz, seed + 913);
          if (r < 0.065) {
            // Check if adjacent to water (terrainHeight < SEA_LEVEL)
            const nearWater =
              terrainHeight(wx + 1, wz, seed) < SEA_LEVEL ||
              terrainHeight(wx - 1, wz, seed) < SEA_LEVEL ||
              terrainHeight(wx, wz + 1, seed) < SEA_LEVEL ||
              terrainHeight(wx, wz - 1, seed) < SEA_LEVEL;
            if (nearWater) {
              const caneH = 1 + Math.floor(hash2(wx, wz, seed + 914) * 3);
              for (let k = 1; k <= caneH && h + k < WORLD_H; k++) {
                if (data[chunkIndex(lx, h + k, lz)] === AIR) data[chunkIndex(lx, h + k, lz)] = SUGAR_CANE;
              }
            }
          }
        }
      }
    }

    // Apply saved deltas
    if (this.deltas.size) {
      for (const [k, id] of this.deltas) {
        const p = k.split(',');
        const x = +p[0], y = +p[1], z = +p[2];
        if (x >= x0 && x < x0 + CHUNK_X && z >= z0 && z < z0 + CHUNK_Z && y >= 0 && y < WORLD_H) {
          data[chunkIndex(x - x0, y, z - z0)] = id;
        }
      }
    }

    this.generatedCount++;
    return { cx, cz, data };
  }

  treeAt(x, z) {
    const seed = this.seed;
    const r = hash2(x, z, seed + 777);
    if (r > 0.018) return null;
    const h = terrainHeight(x, z, seed);
    if (h <= SEA_LEVEL + 1 || h >= SNOW_LEVEL - 1) return null;
    for (let dz = -2; dz <= 2; dz++) {
      for (let dx = -2; dx <= 2; dx++) {
        if (dx === 0 && dz === 0) continue;
        const nr = hash2(x + dx, z + dz, seed + 777);
        if (nr <= 0.018 && (nr < r || (nr === r && (dx < 0 || (dx === 0 && dz < 0))))) {
          const nh = terrainHeight(x + dx, z + dz, seed);
          if (nh > SEA_LEVEL + 1 && nh < SNOW_LEVEL - 1) return null;
        }
      }
    }
    const biome = fbm2(x * 0.015 - 120, z * 0.015 + 80, seed + 888, 2);
    let kind = 'oak';
    if (biome > 0.60 || h > 34) kind = 'spruce';
    else if (biome < 0.42) kind = 'birch';
    const height = kind === 'spruce' ? 5 + Math.floor(hash2(x, z, seed + 778) * 3) : 4 + Math.floor(hash2(x, z, seed + 778) * 3);
    return { base: h, height, kind };
  }

  stampTree(data, x0, z0, tx, tz, tree) {
    const put = (wx, y, wz, id, onlyAir) => {
      const lx = wx - x0, lz = wz - z0;
      if (lx < 0 || lx >= CHUNK_X || lz < 0 || lz >= CHUNK_Z || y < 0 || y >= WORLD_H) return;
      const idx = chunkIndex(lx, y, lz);
      if (onlyAir && data[idx] !== AIR) return;
      data[idx] = id;
    };
    const logId = tree.kind === 'birch' ? BIRCH_LOG : tree.kind === 'spruce' ? SPRUCE_LOG : LOG;
    const leafId = tree.kind === 'birch' ? BIRCH_LEAVES : tree.kind === 'spruce' ? SPRUCE_LEAVES : LEAVES;
    const topY = tree.base + tree.height;

    if (tree.kind === 'spruce') {
      // Tiered pine canopy
      for (let y = tree.base + 2; y <= topY + 1; y++) {
        const fromTop = topY + 1 - y;
        const radius = fromTop === 0 ? 0 : fromTop === 1 ? 1 : (fromTop % 2 === 0 ? 2 : 1);
        for (let dz = -radius; dz <= radius; dz++) {
          for (let dx = -radius; dx <= radius; dx++) {
            if (radius === 2 && Math.abs(dx) === 2 && Math.abs(dz) === 2) continue;
            if (dx === 0 && dz === 0 && y <= topY) continue;
            put(tx + dx, y, tz + dz, leafId, true);
          }
        }
      }
      put(tx, topY + 2, tz, leafId, true);
    } else {
      for (let y = topY - 2; y <= topY + 1; y++) {
        const radius = y <= topY - 1 ? 2 : 1;
        for (let dz = -radius; dz <= radius; dz++) {
          for (let dx = -radius; dx <= radius; dx++) {
            if (radius === 2 && Math.abs(dx) === 2 && Math.abs(dz) === 2) {
              if (hash3(tx + dx, y, tz + dz, this.seed + 779) < 0.5) continue;
            }
            if (dx === 0 && dz === 0 && y <= topY) continue;
            put(tx + dx, y, tz + dz, leafId, true);
          }
        }
      }
      put(tx, topY + 1, tz, leafId, true);
    }
    for (let y = tree.base + 1; y <= topY; y++) put(tx, y, tz, logId, false);
  }

  getBlock(x, y, z) {
    x = Math.floor(x); y = Math.floor(y); z = Math.floor(z);
    if (y < 0) return BEDROCK;
    if (y >= WORLD_H) return AIR;
    const cx = Math.floor(x / CHUNK_X), cz = Math.floor(z / CHUNK_Z);
    const c = this.getChunk(cx, cz);
    return c.data[chunkIndex(x - cx * CHUNK_X, y, z - cz * CHUNK_Z)];
  }

  peekBlock(x, y, z) {
    if (y < 0) return BEDROCK;
    if (y >= WORLD_H) return AIR;
    const cx = Math.floor(x / CHUNK_X), cz = Math.floor(z / CHUNK_Z);
    const c = this.chunks.get(this.key(cx, cz));
    if (!c) return null;
    return c.data[chunkIndex(x - cx * CHUNK_X, y, z - cz * CHUNK_Z)];
  }

  isSolidAt(x, y, z) {
    return isSolid(this.getBlock(x, y, z));
  }

  setBlock(x, y, z, id, record = true) {
    x = Math.floor(x); y = Math.floor(y); z = Math.floor(z);
    if (y < 1 || y >= WORLD_H) return false;
    if (!isValidBlockId(id)) return false;
    const cx = Math.floor(x / CHUNK_X), cz = Math.floor(z / CHUNK_Z);
    const c = this.getChunk(cx, cz);
    const lx = x - cx * CHUNK_X, lz = z - cz * CHUNK_Z;
    const idx = chunkIndex(lx, y, lz);
    const prev = c.data[idx];
    if (prev === id) return false;
    if (prev === BEDROCK) return false;
    c.data[idx] = id;
    const dk = x + ',' + y + ',' + z;
    if (record) this.deltas.set(dk, id);

    const prevLight = blockLightLevel(prev);
    const newLight = blockLightLevel(id);
    if (newLight > 0) this.lightSources.set(dk, newLight);
    else if (prevLight > 0) this.lightSources.delete(dk);

    this.markDirty(cx, cz);
    if (lx === 0) this.markDirty(cx - 1, cz);
    if (lx === CHUNK_X - 1) this.markDirty(cx + 1, cz);
    if (lz === 0) this.markDirty(cx, cz - 1);
    if (lz === CHUNK_Z - 1) this.markDirty(cx, cz + 1);

    // If a light source changed, dirty neighbouring chunks within light reach too.
    if (prevLight > 0 || newLight > 0) {
      for (let dz = -1; dz <= 1; dz++) {
        for (let dx = -1; dx <= 1; dx++) this.markDirty(cx + dx, cz + dz);
      }
    }
    return true;
  }

  markDirty(cx, cz) {
    if (this.hasChunk(cx, cz)) this.dirtyChunks.add(this.key(cx, cz));
  }

  /**
   * Compute BFS block-light volume (0..15) for chunk (cx, cz) padded by 1 block on X/Z.
   * Fast-path returns null if no light sources are within 16 blocks of this chunk.
   */
  computeChunkLight(cx, cz) {
    if (this.lightSources.size === 0) return null;
    const x0 = cx * CHUNK_X, z0 = cz * CHUNK_Z;
    const margin = 15;
    const seeds = [];
    for (const [k, lv] of this.lightSources) {
      const p = k.split(',');
      const sx = +p[0], sy = +p[1], sz = +p[2];
      if (sx >= x0 - margin && sx < x0 + CHUNK_X + margin && sz >= z0 - margin && sz < z0 + CHUNK_Z + margin) {
        seeds.push([sx, sy, sz, lv]);
      }
    }
    if (seeds.length === 0) return null;

    // Work in a 48x64x48 local light grid covering [x0-16 .. x0+31], [z0-16 .. z0+31].
    const W = CHUNK_X + 32; // 48
    const D = CHUNK_Z + 32; // 48
    const offX = x0 - 16, offZ = z0 - 16;
    const grid = new Uint8Array(W * WORLD_H * D);
    const gidx = (gx, y, gz) => (y * D + gz) * W + gx;

    const qx = [], qy = [], qz = [];
    for (const [sx, sy, sz, lv] of seeds) {
      const gx = sx - offX, gz = sz - offZ;
      if (gx < 0 || gx >= W || gz < 0 || gz >= D || sy < 0 || sy >= WORLD_H) continue;
      const gi = gidx(gx, sy, gz);
      if (lv > grid[gi]) {
        grid[gi] = lv;
        qx.push(gx); qy.push(sy); qz.push(gz);
      }
    }

    const dirs = [[1,0,0],[-1,0,0],[0,1,0],[0,-1,0],[0,0,1],[0,0,-1]];
    let head = 0;
    while (head < qx.length) {
      const gx = qx[head], y = qy[head], gz = qz[head];
      head++;
      const lv = grid[gidx(gx, y, gz)];
      if (lv <= 1) continue;
      const nl = lv - 1;
      for (let d = 0; d < 6; d++) {
        const nx = gx + dirs[d][0], ny = y + dirs[d][1], nz = gz + dirs[d][2];
        if (nx < 0 || nx >= W || nz < 0 || nz >= D || ny < 0 || ny >= WORLD_H) continue;
        const ni = gidx(nx, ny, nz);
        if (grid[ni] >= nl) continue;
        const blk = this.peekBlock(offX + nx, ny, offZ + nz);
        if (blk !== null && isOpaque(blk)) continue;
        grid[ni] = nl;
        qx.push(nx); qy.push(ny); qz.push(nz);
      }
    }

    // Extract padded (18 x 64 x 18) slice for the mesher
    const PW = CHUNK_X + 2, PD = CHUNK_Z + 2;
    const out = new Uint8Array(PW * WORLD_H * PD);
    for (let y = 0; y < WORLD_H; y++) {
      for (let lz = -1; lz <= CHUNK_Z; lz++) {
        for (let lx = -1; lx <= CHUNK_X; lx++) {
          out[(y * PD + (lz + 1)) * PW + (lx + 1)] = grid[gidx(lx + 16, y, lz + 16)];
        }
      }
    }
    return out;
  }

  unloadFar(pcx, pcz, keepRadius) {
    for (const [k, c] of this.chunks) {
      if (Math.abs(c.cx - pcx) > keepRadius || Math.abs(c.cz - pcz) > keepRadius) {
        this.chunks.delete(k);
        this.dirtyChunks.delete(k);
      }
    }
  }

  surfaceY(x, z) {
    for (let y = WORLD_H - 1; y >= 0; y--) {
      if (isSolid(this.getBlock(x, y, z))) return y;
    }
    return 0;
  }

  findSpawn() {
    let best = null;
    for (let r = 0; r < 220; r += 2) {
      const steps = r === 0 ? 1 : Math.max(8, Math.floor(r * 1.5));
      for (let s = 0; s < steps; s++) {
        const ang = (s / steps) * Math.PI * 2;
        const x = Math.round(Math.cos(ang) * r);
        const z = Math.round(Math.sin(ang) * r);
        const score = this.spawnScore(x, z);
        if (score !== null && (best === null || score > best.score)) {
          best = { x, z, score };
          if (score >= 100) return this.spawnPoint(best.x, best.z);
        }
      }
      if (best && r > 60) break;
    }
    if (best) return this.spawnPoint(best.x, best.z);
    const y = this.surfaceY(0, 0);
    return { x: 0.5, y: y + 1, z: 0.5 };
  }

  spawnScore(x, z) {
    const y = this.surfaceY(x, z);
    const top = this.getBlock(x, y, z);
    if (top !== GRASS) return null;
    if (y <= SEA_LEVEL) return null;
    for (let yy = y + 1; yy <= y + 3; yy++) {
      if (isSolid(this.getBlock(x, yy, z)) || this.getBlock(x, yy, z) === WATER) return null;
    }
    let flat = true, nearWater = false, nearTree = false;
    for (let dz = -3; dz <= 3; dz++) {
      for (let dx = -3; dx <= 3; dx++) {
        const sy = this.surfaceY(x + dx, z + dz);
        if (Math.abs(dx) <= 1 && Math.abs(dz) <= 1 && Math.abs(sy - y) > 1) flat = false;
        const st = this.getBlock(x + dx, sy, z + dz);
        if (st === WATER || this.getBlock(x + dx, sy + 1, z + dz) === WATER) nearWater = true;
      }
    }
    if (!flat) return null;
    for (let dz = -8; dz <= 8 && !nearTree; dz++) {
      for (let dx = -8; dx <= 8; dx++) {
        for (let yy = y; yy <= y + 8; yy++) {
          if (isLog(this.getBlock(x + dx, yy, z + dz))) { nearTree = true; break; }
        }
        if (nearTree) break;
      }
    }
    let score = 10 - Math.abs(y - (SEA_LEVEL + 4));
    if (nearWater) score += 50;
    if (nearTree) score += 40;
    return score;
  }

  spawnPoint(x, z) {
    const y = this.surfaceY(x, z);
    return { x: x + 0.5, y: y + 1, z: z + 0.5 };
  }

  serialize(extra = {}) {
    const deltas = [];
    for (const [k, id] of this.deltas) {
      const p = k.split(',');
      deltas.push(+p[0], +p[1], +p[2], id);
    }
    return JSON.stringify({ v: SAVE_VERSION, seed: this.seed, deltas, ...extra });
  }

  /**
   * Parse v1 (legacy) or v2 save string. Returns { version, seed, deltas, extra } or null.
   */
  static parseSave(text) {
    if (typeof text !== 'string' || !text.length) return null;
    let obj;
    try { obj = JSON.parse(text); } catch { return null; }
    if (!obj || typeof obj !== 'object' || Array.isArray(obj)) return null;
    if (obj.v !== 1 && obj.v !== SAVE_VERSION) return null;
    if (!Number.isInteger(obj.seed)) return null;
    if (!Array.isArray(obj.deltas) || obj.deltas.length % 4 !== 0) return null;
    const deltas = new Map();
    for (let i = 0; i < obj.deltas.length; i += 4) {
      const x = obj.deltas[i], y = obj.deltas[i + 1], z = obj.deltas[i + 2], id = obj.deltas[i + 3];
      if (!Number.isInteger(x) || !Number.isInteger(z) || !Number.isInteger(y)) return null;
      if (y < 1 || y >= WORLD_H) return null;
      if (!isValidBlockId(id)) return null;
      deltas.set(x + ',' + y + ',' + z, id);
    }
    const extra = { ...obj };
    delete extra.v; delete extra.seed; delete extra.deltas;
    return { version: obj.v, seed: obj.seed >>> 0, deltas, extra };
  }

  loadFrom(storage, key = SAVE_KEY) {
    let text = null;
    try { text = storage.getItem(key); } catch { return null; }
    const parsed = World.parseSave(text);
    if (!parsed) return null;
    this.seed = parsed.seed;
    this.deltas = parsed.deltas;
    this.lightSources.clear();
    for (const [k, id] of this.deltas) {
      const lv = blockLightLevel(id);
      if (lv > 0) this.lightSources.set(k, lv);
    }
    this.chunks.clear();
    this.dirtyChunks.clear();
    return parsed;
  }

  saveTo(storage, extra = {}, key = SAVE_KEY) {
    try {
      storage.setItem(key, this.serialize(extra));
      return true;
    } catch {
      return false;
    }
  }
}
