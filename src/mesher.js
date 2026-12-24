// Face-culled chunk mesher with baked ambient occlusion and directional face shading.
import { AIR, WATER, BLOCKS, CHUNK_X, CHUNK_Z, WORLD_H, faceVisible, isOpaque } from './blocks.js';

export const ATLAS_TILES = 8; // tiles per row/column
export const TILE_PX = 16;
export const ATLAS_PX = ATLAS_TILES * TILE_PX;
// Half-texel inset keeps NEAREST sampling (and future mipmaps) from bleeding neighbour tiles.
const INSET = 0.5 / ATLAS_PX;

export const FLOATS_PER_VERTEX = 9; // pos3, uv2, shade, ao, sky, glow

// Face definitions. Corners are ordered counter-clockwise when viewed from outside.
// Each corner: [x, y, z] offsets and [u, v] in tile space (v = 0 at top of tile).
export const FACES = [
  { n: [1, 0, 0], shade: 0.66, corners: [
    { p: [1, 0, 1], uv: [0, 1] }, { p: [1, 0, 0], uv: [1, 1] }, { p: [1, 1, 0], uv: [1, 0] }, { p: [1, 1, 1], uv: [0, 0] }] },
  { n: [-1, 0, 0], shade: 0.66, corners: [
    { p: [0, 0, 0], uv: [0, 1] }, { p: [0, 0, 1], uv: [1, 1] }, { p: [0, 1, 1], uv: [1, 0] }, { p: [0, 1, 0], uv: [0, 0] }] },
  { n: [0, 1, 0], shade: 1.0, corners: [
    { p: [0, 1, 1], uv: [0, 1] }, { p: [1, 1, 1], uv: [1, 1] }, { p: [1, 1, 0], uv: [1, 0] }, { p: [0, 1, 0], uv: [0, 0] }] },
  { n: [0, -1, 0], shade: 0.5, corners: [
    { p: [0, 0, 0], uv: [0, 1] }, { p: [1, 0, 0], uv: [1, 1] }, { p: [1, 0, 1], uv: [1, 0] }, { p: [0, 0, 1], uv: [0, 0] }] },
  { n: [0, 0, 1], shade: 0.82, corners: [
    { p: [0, 0, 1], uv: [0, 1] }, { p: [1, 0, 1], uv: [1, 1] }, { p: [1, 1, 1], uv: [1, 0] }, { p: [0, 1, 1], uv: [0, 0] }] },
  { n: [0, 0, -1], shade: 0.82, corners: [
    { p: [1, 0, 0], uv: [0, 1] }, { p: [0, 0, 0], uv: [1, 1] }, { p: [0, 1, 0], uv: [1, 0] }, { p: [1, 1, 0], uv: [0, 0] }] },
];

const AO_LEVELS = [0.48, 0.66, 0.83, 1.0];

function vertexAO(side1, side2, corner) {
  if (side1 && side2) return 0;
  return 3 - (side1 + side2 + corner);
}

class MeshBuffer {
  constructor() {
    this.data = [];
    this.indices = [];
    this.vertices = 0;
  }
  vertex(x, y, z, u, v, shade, ao, sky, glow) {
    this.data.push(x, y, z, u, v, shade, ao, sky, glow);
    this.vertices++;
  }
  quad(flip) {
    const b = this.vertices - 4;
    if (flip) this.indices.push(b + 1, b + 2, b + 3, b + 3, b, b + 1);
    else this.indices.push(b, b + 1, b + 2, b + 2, b + 3, b);
  }
  finish() {
    const big = this.vertices > 65535;
    return {
      vertices: new Float32Array(this.data),
      indices: big ? new Uint32Array(this.indices) : new Uint16Array(this.indices),
      indexCount: this.indices.length,
      vertexCount: this.vertices,
      faces: this.indices.length / 6,
    };
  }
}

/**
 * Build meshes for chunk (cx, cz).
 * getBlock(x, y, z) must return block ids for neighbour chunks too.
 * Returns { opaque, cutout, water } mesh objects.
 */
export function buildChunkMesh(getBlock, cx, cz) {
  const opaque = new MeshBuffer();
  const cutout = new MeshBuffer();
  const water = new MeshBuffer();
  const x0 = cx * CHUNK_X, z0 = cz * CHUNK_Z;

  // Cache a padded volume (chunk + 1 block border on x/z, full height) for fast neighbour lookups.
  const PW = CHUNK_X + 2, PD = CHUNK_Z + 2;
  const pad = new Uint8Array(PW * (WORLD_H + 2) * PD);
  const pidx = (lx, y, lz) => ((y + 1) * PD + (lz + 1)) * PW + (lx + 1);
  for (let y = -1; y <= WORLD_H; y++) {
    for (let lz = -1; lz <= CHUNK_Z; lz++) {
      for (let lx = -1; lx <= CHUNK_X; lx++) {
        let id;
        if (y < 0) id = 18; // bedrock below world
        else if (y >= WORLD_H) id = AIR;
        else id = getBlock(x0 + lx, y, z0 + lz);
        pad[pidx(lx, y, lz)] = id;
      }
    }
  }
  const at = (lx, y, lz) => pad[pidx(lx, y, lz)];

  const skyCache = new Int8Array(PW * PD * (WORLD_H + 2)).fill(-1);
  // Sky light: 1 if nothing opaque above this cell (within the padded column), else 0.35.
  const skyAt = (lx, y, lz) => {
    if (y >= WORLD_H) return 1;
    const ci = ((y + 1) * PD + (lz + 1)) * PW + (lx + 1);
    if (skyCache[ci] >= 0) return skyCache[ci];
    let sky = 1;
    for (let yy = y + 1; yy < WORLD_H; yy++) {
      if (isOpaque(at(lx, yy, lz))) { sky = 0; break; }
    }
    const val = sky ? 1 : 0.38;
    skyCache[ci] = val;
    return val;
  };

  for (let y = 0; y < WORLD_H; y++) {
    for (let lz = 0; lz < CHUNK_Z; lz++) {
      for (let lx = 0; lx < CHUNK_X; lx++) {
        const id = at(lx, y, lz);
        if (id === AIR) continue;
        const block = BLOCKS[id];
        if (!block) continue;
        const target = block.render === 0 ? opaque : block.render === 1 ? cutout : water;
        const glow = block.glow ? 1 : 0;

        for (let f = 0; f < 6; f++) {
          const face = FACES[f];
          const nx = lx + face.n[0], ny = y + face.n[1], nz = lz + face.n[2];
          const nb = ny >= WORLD_H ? AIR : ny < 0 ? 18 : at(nx, ny, nz);
          if (!faceVisible(id, nb)) continue;

          const tile = face.n[1] === 1 ? block.top : face.n[1] === -1 ? block.bottom : block.side;
          const tu = (tile % ATLAS_TILES) / ATLAS_TILES;
          const tv = Math.floor(tile / ATLAS_TILES) / ATLAS_TILES;
          const tileSize = 1 / ATLAS_TILES;

          // Tangent axes for AO sampling.
          const axis = face.n[0] !== 0 ? 0 : face.n[1] !== 0 ? 1 : 2;
          const t1 = axis === 0 ? 1 : 0; // first tangent axis index
          const t2 = axis === 2 ? 1 : 2;

          const aoVals = [0, 0, 0, 0];
          const isWater = block.render === 2;
          const waterTop = isWater && face.n[1] === 1 && at(lx, y + 1, lz) !== id;
          const drop = isWater && at(lx, y + 1, lz) !== WATER ? 0.14 : 0;

          for (let c = 0; c < 4; c++) {
            const corner = face.corners[c];
            const cp = corner.p;
            // Direction from the face centre toward this corner along each tangent.
            const s1 = cp[t1] === 1 ? 1 : -1;
            const s2 = cp[t2] === 1 ? 1 : -1;
            const base = [nx, ny, nz];
            const p1 = base.slice(); p1[t1] += s1;
            const p2 = base.slice(); p2[t2] += s2;
            const pc = base.slice(); pc[t1] += s1; pc[t2] += s2;
            const occ = (p) => {
              if (p[1] < 0) return 1;
              if (p[1] >= WORLD_H) return 0;
              return isOpaque(at(p[0], p[1], p[2])) ? 1 : 0;
            };
            const ao = vertexAO(occ(p1), occ(p2), occ(pc));
            aoVals[c] = ao;

            const u = tu + INSET + corner.uv[0] * (tileSize - 2 * INSET);
            const v = tv + INSET + corner.uv[1] * (tileSize - 2 * INSET);
            let vy = y + cp[1];
            if (drop && cp[1] === 1) vy -= drop;
            void waterTop;
            const sky = glow ? 1 : skyAt(nx, ny, nz);
            target.vertex(x0 + lx + cp[0], vy, z0 + lz + cp[2], u, v, face.shade, AO_LEVELS[ao], sky, glow);
          }
          const flip = aoVals[0] + aoVals[2] < aoVals[1] + aoVals[3];
          target.quad(flip);
        }
      }
    }
  }

  return { opaque: opaque.finish(), cutout: cutout.finish(), water: water.finish() };
}

/** Count emitted faces for a single block position by meshing and inspecting... helper for tests. */
export function countFacesForBlock(getBlock, x, y, z) {
  let faces = 0;
  const id = getBlock(x, y, z);
  for (const face of FACES) {
    const nb = getBlock(x + face.n[0], y + face.n[1], z + face.n[2]);
    if (faceVisible(id, nb)) faces++;
  }
  return faces;
}
