// Seeded procedural world, chunk storage, block deltas and save/load. Pure JS (Node-testable).
import {
  AIR, GRASS, DIRT, STONE, LOG, LEAVES, SAND, WATER, COAL_ORE, GOLD_ORE, DIAMOND_ORE,
  SNOW_GRASS, BEDROCK, CHUNK_X, CHUNK_Z, WORLD_H, isValidBlockId, isSolid,
} from './blocks.js';

export const SEA_LEVEL = 23;
export const SNOW_LEVEL = 41;
export const SAVE_KEY = 'pi-craft-save-v1';
export const SAVE_VERSION = 1;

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

/** Terrain surface height (top solid block y) for a column. */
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
    this.deltas = new Map(); // "x,y,z" -> block id
    this.dirtyChunks = new Set(); // chunks whose mesh must be rebuilt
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
            // Ore pockets: small blobs from 3D noise, rarer and deeper for better ores.
            const n1 = valueNoise3(wx * 0.22, y * 0.3, wz * 0.22, seed + 31);
            const n2 = valueNoise3(wx * 0.25 + 9, y * 0.33, wz * 0.25 - 4, seed + 57);
            const n3 = valueNoise3(wx * 0.3 - 3, y * 0.36, wz * 0.3 + 8, seed + 91);
            if (y <= 12 && n3 > 0.8) id = DIAMOND_ORE;
            else if (y <= 22 && n2 > 0.79) id = GOLD_ORE;
            else if (y <= h - 4 && n1 > 0.76) id = COAL_ORE;
          }
          data[chunkIndex(lx, y, lz)] = id;
        }
        // Water fills up to sea level.
        for (let y = h + 1; y <= SEA_LEVEL; y++) data[chunkIndex(lx, y, lz)] = WATER;
      }
    }

    // Caves + occasional surface cave mouths / overhangs (3D noise worms).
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
          const threshold = nearSurface ? 0.0022 : 0.0045;
          if (d < threshold) data[idx] = AIR;
        }
      }
    }

    // Trees: consider trunks from neighbouring columns so canopies cross chunk borders correctly.
    for (let tz = z0 - 2; tz < z0 + CHUNK_Z + 2; tz++) {
      for (let tx = x0 - 2; tx < x0 + CHUNK_X + 2; tx++) {
        const tree = this.treeAt(tx, tz);
        if (!tree) continue;
        this.stampTree(data, x0, z0, tx, tz, tree);
      }
    }

    // Apply saved player edits that fall inside this chunk.
    if (this.deltas.size) {
      const prefix = null;
      for (const [k, id] of this.deltas) {
        const p = k.split(',');
        const x = +p[0], y = +p[1], z = +p[2];
        if (x >= x0 && x < x0 + CHUNK_X && z >= z0 && z < z0 + CHUNK_Z && y >= 0 && y < WORLD_H) {
          data[chunkIndex(x - x0, y, z - z0)] = id;
        }
      }
      void prefix;
    }

    this.generatedCount++;
    return { cx, cz, data };
  }

  /** Returns { base, height } if a tree grows at this column, else null. */
  treeAt(x, z) {
    const seed = this.seed;
    const r = hash2(x, z, seed + 777);
    if (r > 0.018) return null;
    const h = terrainHeight(x, z, seed);
    if (h <= SEA_LEVEL + 1 || h >= SNOW_LEVEL - 1) return null;
    // Keep trees apart: skip if a neighbour column with a lower hash also has a tree.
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
    // Do not grow a tree where the trunk base was carved into a cave mouth.
    const height = 4 + Math.floor(hash2(x, z, seed + 778) * 3);
    return { base: h, height };
  }

  stampTree(data, x0, z0, tx, tz, tree) {
    const put = (wx, y, wz, id, onlyAir) => {
      const lx = wx - x0, lz = wz - z0;
      if (lx < 0 || lx >= CHUNK_X || lz < 0 || lz >= CHUNK_Z || y < 0 || y >= WORLD_H) return;
      const idx = chunkIndex(lx, y, lz);
      if (onlyAir && data[idx] !== AIR) return;
      data[idx] = id;
    };
    const topY = tree.base + tree.height;
    // Canopy layers: two wide layers, then two smaller layers on top.
    for (let y = topY - 2; y <= topY + 1; y++) {
      const radius = y <= topY - 1 ? 2 : 1;
      for (let dz = -radius; dz <= radius; dz++) {
        for (let dx = -radius; dx <= radius; dx++) {
          if (radius === 2 && Math.abs(dx) === 2 && Math.abs(dz) === 2) {
            if (hash3(tx + dx, y, tz + dz, this.seed + 779) < 0.5) continue;
          }
          if (dx === 0 && dz === 0 && y <= topY) continue; // trunk passes through
          put(tx + dx, y, tz + dz, LEAVES, true);
        }
      }
    }
    put(tx, topY + 1, tz, LEAVES, true);
    for (let y = tree.base + 1; y <= topY; y++) put(tx, y, tz, LOG, false);
  }

  getBlock(x, y, z) {
    x = Math.floor(x); y = Math.floor(y); z = Math.floor(z);
    if (y < 0) return BEDROCK;
    if (y >= WORLD_H) return AIR;
    const cx = Math.floor(x / CHUNK_X), cz = Math.floor(z / CHUNK_Z);
    const c = this.getChunk(cx, cz);
    return c.data[chunkIndex(x - cx * CHUNK_X, y, z - cz * CHUNK_Z)];
  }

  /** Read without generating: returns null if the chunk is not loaded. */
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

  /**
   * Set a block. Records a delta when it differs from generated terrain.
   * Returns true if the block changed.
   */
  setBlock(x, y, z, id, record = true) {
    x = Math.floor(x); y = Math.floor(y); z = Math.floor(z);
    if (y < 1 || y >= WORLD_H) return false; // bedrock layer and sky are protected
    if (!isValidBlockId(id)) return false;
    const cx = Math.floor(x / CHUNK_X), cz = Math.floor(z / CHUNK_Z);
    const c = this.getChunk(cx, cz);
    const lx = x - cx * CHUNK_X, lz = z - cz * CHUNK_Z;
    const idx = chunkIndex(lx, y, lz);
    if (c.data[idx] === id) return false;
    if (c.data[idx] === BEDROCK) return false;
    c.data[idx] = id;
    if (record) this.deltas.set(x + ',' + y + ',' + z, id);
    this.markDirty(cx, cz);
    if (lx === 0) this.markDirty(cx - 1, cz);
    if (lx === CHUNK_X - 1) this.markDirty(cx + 1, cz);
    if (lz === 0) this.markDirty(cx, cz - 1);
    if (lz === CHUNK_Z - 1) this.markDirty(cx, cz + 1);
    return true;
  }

  markDirty(cx, cz) {
    if (this.hasChunk(cx, cz)) this.dirtyChunks.add(this.key(cx, cz));
  }

  /** Drop chunks farther than keepRadius from the player chunk to save memory. */
  unloadFar(pcx, pcz, keepRadius) {
    for (const [k, c] of this.chunks) {
      if (Math.abs(c.cx - pcx) > keepRadius || Math.abs(c.cz - pcz) > keepRadius) {
        this.chunks.delete(k);
        this.dirtyChunks.delete(k);
      }
    }
  }

  /** Highest solid block y in a column. */
  surfaceY(x, z) {
    for (let y = WORLD_H - 1; y >= 0; y--) {
      if (isSolid(this.getBlock(x, y, z))) return y;
    }
    return 0;
  }

  /** Find a safe spawn: dry, flat-ish grass near water and trees, with open sky above. */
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
    // Fallback: stand on top of whatever is at the origin.
    const y = this.surfaceY(0, 0);
    return { x: 0.5, y: y + 1, z: 0.5 };
  }

  spawnScore(x, z) {
    const y = this.surfaceY(x, z);
    const top = this.getBlock(x, y, z);
    if (top !== GRASS) return null;
    if (y <= SEA_LEVEL) return null;
    // Head room
    for (let yy = y + 1; yy <= y + 3; yy++) if (this.getBlock(x, yy, z) !== AIR) return null;
    let flat = true;
    let nearWater = false, nearTree = false;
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
          if (this.getBlock(x + dx, yy, z + dz) === LOG) { nearTree = true; break; }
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
   * Parse a save string. Returns { seed, deltas: Map, extra } or null if malformed.
   */
  static parseSave(text) {
    if (typeof text !== 'string' || !text.length) return null;
    let obj;
    try { obj = JSON.parse(text); } catch { return null; }
    if (!obj || typeof obj !== 'object' || Array.isArray(obj)) return null;
    if (obj.v !== SAVE_VERSION) return null;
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
    return { seed: obj.seed >>> 0, deltas, extra };
  }

  /** Load deltas from storage. Returns parsed save or null (fresh world). */
  loadFrom(storage, key = SAVE_KEY) {
    let text = null;
    try { text = storage.getItem(key); } catch { return null; }
    const parsed = World.parseSave(text);
    if (!parsed) return null;
    this.seed = parsed.seed;
    this.deltas = parsed.deltas;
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
