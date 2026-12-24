// Face-culled chunk mesher with baked AO, BFS warm block-light, crossed plants, and 3D torches.
import { AIR, WATER, BLOCKS, CHUNK_X, CHUNK_Z, WORLD_H, faceVisible, isOpaque } from './blocks.js';

export const ATLAS_TILES = 8;
export const TILE_PX = 16;
export const ATLAS_PX = ATLAS_TILES * TILE_PX;
const INSET = 0.5 / ATLAS_PX;

export const FLOATS_PER_VERTEX = 9; // pos3, uv2, shade, ao, sky, blockLight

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
  vertex(x, y, z, u, v, shade, ao, sky, blockLight) {
    this.data.push(x, y, z, u, v, shade, ao, sky, blockLight);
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

function tileUV(tile) {
  const tileSize = 1 / ATLAS_TILES;
  const u0 = (tile % ATLAS_TILES) / ATLAS_TILES + INSET;
  const v0 = Math.floor(tile / ATLAS_TILES) / ATLAS_TILES + INSET;
  return [u0, v0, u0 + tileSize - 2 * INSET, v0 + tileSize - 2 * INSET];
}

function emitCross(buf, wx, y, wz, tile, sky, bl) {
  const [u0, v0, u1, v1] = tileUV(tile);
  const pad = 0.14;
  // Diagonal 1
  buf.vertex(wx + pad, y, wz + pad, u0, v1, 0.92, 1, sky, bl);
  buf.vertex(wx + 1 - pad, y, wz + 1 - pad, u1, v1, 0.92, 1, sky, bl);
  buf.vertex(wx + 1 - pad, y + 1, wz + 1 - pad, u1, v0, 0.92, 1, sky, bl);
  buf.vertex(wx + pad, y + 1, wz + pad, u0, v0, 0.92, 1, sky, bl);
  buf.quad(false);
  // Diagonal 2
  buf.vertex(wx + 1 - pad, y, wz + pad, u0, v1, 0.85, 1, sky, bl);
  buf.vertex(wx + pad, y, wz + 1 - pad, u1, v1, 0.85, 1, sky, bl);
  buf.vertex(wx + pad, y + 1, wz + 1 - pad, u1, v0, 0.85, 1, sky, bl);
  buf.vertex(wx + 1 - pad, y + 1, wz + pad, u0, v0, 0.85, 1, sky, bl);
  buf.quad(false);
}

function emitTorch(buf, wx, y, wz, block) {
  const x0 = wx + 0.43, x1 = wx + 0.57, z0 = wz + 0.43, z1 = wz + 0.57, y0 = y, y1 = y + 0.68;
  const [su0, sv0, su1, sv1] = tileUV(block.side);
  const [tu0, tv0, tu1, tv1] = tileUV(block.top);
  const bl = 1.0, sky = 1.0;
  const quad = (p0, p1, p2, p3, u0, v0, u1, v1, shade) => {
    buf.vertex(p0[0], p0[1], p0[2], u0, v1, shade, 1, sky, bl);
    buf.vertex(p1[0], p1[1], p1[2], u1, v1, shade, 1, sky, bl);
    buf.vertex(p2[0], p2[1], p2[2], u1, v0, shade, 1, sky, bl);
    buf.vertex(p3[0], p3[1], p3[2], u0, v0, shade, 1, sky, bl);
    buf.quad(false);
  };
  quad([x0,y0,z1],[x1,y0,z1],[x1,y1,z1],[x0,y1,z1], su0, sv0, su1, sv1, 0.95);
  quad([x1,y0,z0],[x0,y0,z0],[x0,y1,z0],[x1,y1,z0], su0, sv0, su1, sv1, 0.95);
  quad([x1,y0,z1],[x1,y0,z0],[x1,y1,z0],[x1,y1,z1], su0, sv0, su1, sv1, 0.88);
  quad([x0,y0,z0],[x0,y0,z1],[x0,y1,z1],[x0,y1,z0], su0, sv0, su1, sv1, 0.88);
  quad([x0,y1,z1],[x1,y1,z1],[x1,y1,z0],[x0,y1,z0], tu0, tv0, tu1, tv1, 1.0);
}

/**
 * Build meshes for chunk (cx, cz).
 * lightGrid: optional Uint8Array(18 * WORLD_H * 18) from world.computeChunkLight(cx, cz).
 */
export function buildChunkMesh(getBlock, cx, cz, lightGrid = null) {
  const opaque = new MeshBuffer();
  const cutout = new MeshBuffer();
  const water = new MeshBuffer();
  const x0 = cx * CHUNK_X, z0 = cz * CHUNK_Z;

  const PW = CHUNK_X + 2, PD = CHUNK_Z + 2;
  const pad = new Uint8Array(PW * (WORLD_H + 2) * PD);
  const pidx = (lx, y, lz) => ((y + 1) * PD + (lz + 1)) * PW + (lx + 1);
  for (let y = -1; y <= WORLD_H; y++) {
    for (let lz = -1; lz <= CHUNK_Z; lz++) {
      for (let lx = -1; lx <= CHUNK_X; lx++) {
        let id;
        if (y < 0) id = 18;
        else if (y >= WORLD_H) id = AIR;
        else id = getBlock(x0 + lx, y, z0 + lz);
        pad[pidx(lx, y, lz)] = id;
      }
    }
  }
  const at = (lx, y, lz) => pad[pidx(lx, y, lz)];

  const blAt = (lx, y, lz) => {
    if (!lightGrid || y < 0 || y >= WORLD_H) return 0;
    return lightGrid[(y * PD + (lz + 1)) * PW + (lx + 1)] / 15;
  };

  // Precompute top-opaque Y per padded column for super-fast O(1) sky light lookup!
  const topOpaque = new Int16Array(PW * PD);
  for (let lz = -1; lz <= CHUNK_Z; lz++) {
    for (let lx = -1; lx <= CHUNK_X; lx++) {
      let top = -1;
      for (let y = WORLD_H - 1; y >= 0; y--) {
        if (isOpaque(at(lx, y, lz))) { top = y; break; }
      }
      topOpaque[(lz + 1) * PW + (lx + 1)] = top;
    }
  }
  const skyAt = (lx, y, lz) => (y > topOpaque[(lz + 1) * PW + (lx + 1)] ? 1 : 0.36);

  for (let y = 0; y < WORLD_H; y++) {
    for (let lz = 0; lz < CHUNK_Z; lz++) {
      for (let lx = 0; lx < CHUNK_X; lx++) {
        const id = at(lx, y, lz);
        if (id === AIR) continue;
        const block = BLOCKS[id];
        if (!block) continue;

        if (block.shape === 'cross') {
          emitCross(cutout, x0 + lx, y, z0 + lz, block.side, skyAt(lx, y, lz), blAt(lx, y, lz));
          continue;
        }
        if (block.shape === 'torch') {
          emitTorch(cutout, x0 + lx, y, z0 + lz, block);
          continue;
        }

        const target = block.render === 0 ? opaque : block.render === 1 ? cutout : water;
        const selfGlow = block.light > 0 ? block.light / 15 : 0;

        for (let f = 0; f < 6; f++) {
          const face = FACES[f];
          const nx = lx + face.n[0], ny = y + face.n[1], nz = lz + face.n[2];
          const nb = ny >= WORLD_H ? AIR : ny < 0 ? 18 : at(nx, ny, nz);
          if (!faceVisible(id, nb)) continue;

          const tile = face.n[1] === 1 ? block.top : face.n[1] === -1 ? block.bottom : block.side;
          const tu = (tile % ATLAS_TILES) / ATLAS_TILES;
          const tv = Math.floor(tile / ATLAS_TILES) / ATLAS_TILES;
          const tileSize = 1 / ATLAS_TILES;

          const axis = face.n[0] !== 0 ? 0 : face.n[1] !== 0 ? 1 : 2;
          const t1 = axis === 0 ? 1 : 0;
          const t2 = axis === 2 ? 1 : 2;

          const aoVals = [0, 0, 0, 0];
          const isWater = block.render === 2;
          const drop = isWater && at(lx, y + 1, lz) !== WATER ? 0.14 : 0;
          const faceBL = Math.max(selfGlow, blAt(nx, ny, nz));
          const faceSky = selfGlow > 0.7 ? 1 : skyAt(nx, ny, nz);

          for (let c = 0; c < 4; c++) {
            const corner = face.corners[c];
            const cp = corner.p;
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
            target.vertex(x0 + lx + cp[0], vy, z0 + lz + cp[2], u, v, face.shade, AO_LEVELS[ao], faceSky, faceBL);
          }
          const flip = aoVals[0] + aoVals[2] < aoVals[1] + aoVals[3];
          target.quad(flip);
        }
      }
    }
  }

  return { opaque: opaque.finish(), cutout: cutout.finish(), water: water.finish() };
}

export function countFacesForBlock(getBlock, x, y, z) {
  let faces = 0;
  const id = getBlock(x, y, z);
  for (const face of FACES) {
    const nb = getBlock(x + face.n[0], y + face.n[1], z + face.n[2]);
    if (faceVisible(id, nb)) faces++;
  }
  return faces;
}
