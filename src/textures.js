// Procedural 16x16 pixel-art texture atlas drawn onto an offscreen canvas.
import { TILE } from './blocks.js';
import { ATLAS_TILES, TILE_PX, ATLAS_PX } from './mesher.js';

function rng(seed) {
  let s = seed >>> 0 || 1;
  return () => {
    s ^= s << 13; s >>>= 0;
    s ^= s >>> 17;
    s ^= s << 5; s >>>= 0;
    return s / 4294967296;
  };
}

function clamp(v) { return Math.max(0, Math.min(255, Math.round(v))); }

function shade([r, g, b], d, a = 255) {
  return [clamp(r + d), clamp(g + d), clamp(b + d), a];
}

class TilePainter {
  constructor(ctx, tile) {
    this.ctx = ctx;
    this.ox = (tile % ATLAS_TILES) * TILE_PX;
    this.oy = Math.floor(tile / ATLAS_TILES) * TILE_PX;
  }
  px(x, y, c) {
    if (x < 0 || y < 0 || x >= TILE_PX || y >= TILE_PX) return;
    this.ctx.fillStyle = 'rgba(' + c[0] + ',' + c[1] + ',' + c[2] + ',' + (c[3] === undefined ? 255 : c[3]) / 255 + ')';
    this.ctx.fillRect(this.ox + x, this.oy + y, 1, 1);
  }
  clear() {
    this.ctx.clearRect(this.ox, this.oy, TILE_PX, TILE_PX);
  }
  noise(base, rand, spread, alpha = 255) {
    for (let y = 0; y < TILE_PX; y++) {
      for (let x = 0; x < TILE_PX; x++) {
        const d = (rand() - 0.5) * 2 * spread;
        this.px(x, y, shade(base, d, alpha));
      }
    }
  }
}

function dirt(p, rand) {
  p.noise([134, 96, 67], rand, 18);
  for (let i = 0; i < 10; i++) {
    const x = Math.floor(rand() * 16), y = Math.floor(rand() * 16);
    p.px(x, y, shade([96, 66, 44], (rand() - 0.5) * 10));
    p.px(x + 1, y, shade([150, 112, 80], (rand() - 0.5) * 10));
  }
}

function stone(p, rand) {
  p.noise([128, 128, 128], rand, 14);
  for (let i = 0; i < 7; i++) {
    const x = Math.floor(rand() * 14), y = Math.floor(rand() * 14);
    p.px(x, y, [104, 104, 104, 255]);
    p.px(x + 1, y, [112, 112, 112, 255]);
    p.px(x, y + 1, [146, 146, 146, 255]);
  }
}

export function createAtlasCanvas() {
  const canvas = document.createElement('canvas');
  canvas.width = ATLAS_PX;
  canvas.height = ATLAS_PX;
  const ctx = canvas.getContext('2d');
  ctx.imageSmoothingEnabled = false;
  const rand = rng(20261224);
  const T = (t) => new TilePainter(ctx, t);

  // Grass top
  {
    const p = T(TILE.GRASS_TOP);
    p.noise([106, 170, 64], rand, 16);
    for (let i = 0; i < 26; i++) {
      const x = Math.floor(rand() * 16), y = Math.floor(rand() * 16);
      p.px(x, y, rand() < 0.5 ? [88, 148, 50, 255] : [126, 190, 78, 255]);
    }
  }
  // Dirt
  dirt(T(TILE.DIRT), rand);
  // Grass side: dirt with a grassy fringe
  {
    const p = T(TILE.GRASS_SIDE);
    dirt(p, rand);
    for (let x = 0; x < 16; x++) {
      const depth = 2 + Math.floor(rand() * 3);
      for (let y = 0; y < depth; y++) p.px(x, y, shade([100, 164, 60], (rand() - 0.5) * 26));
      if (rand() < 0.5) p.px(x, depth, shade([92, 150, 54], (rand() - 0.5) * 20));
    }
  }
  stone(T(TILE.STONE), rand);
  // Cobblestone
  {
    const p = T(TILE.COBBLE);
    p.noise([90, 90, 90], rand, 8);
    const cells = [[0, 0, 7, 6], [8, 0, 7, 5], [0, 7, 5, 8], [6, 6, 5, 5], [12, 6, 3, 6], [6, 12, 9, 3], [0, 12, 5, 3]];
    // mortar background already dark; draw rounded stones
    for (const [cx, cy, w, h] of [[1, 1, 6, 5], [9, 1, 6, 4], [1, 8, 4, 6], [7, 7, 4, 4], [12, 7, 3, 4], [7, 12, 8, 3], [1, 13, 4, 2]]) {
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
        let d = (rand() - 0.5) * 18;
        if (x === 0 || y === 0) d += 22;
        if (x === w - 1 || y === h - 1) d -= 22;
        p.px(cx + x, cy + y, shade([127, 127, 127], d));
      }
    }
    void cells;
  }
  // Log side
  {
    const p = T(TILE.LOG_SIDE);
    for (let x = 0; x < 16; x++) {
      const stripe = (x % 4 === 0) ? -28 : (x % 4 === 2 ? 10 : 0);
      for (let y = 0; y < 16; y++) p.px(x, y, shade([107, 78, 46], stripe + (rand() - 0.5) * 14));
    }
    p.px(6, 4, [70, 50, 30, 255]); p.px(6, 5, [70, 50, 30, 255]);
    p.px(13, 10, [70, 50, 30, 255]); p.px(13, 11, [70, 50, 30, 255]);
  }
  // Log top rings
  {
    const p = T(TILE.LOG_TOP);
    for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) {
      const edge = x === 0 || y === 0 || x === 15 || y === 15;
      const dx = x - 7.5, dy = y - 7.5;
      const r = Math.sqrt(dx * dx + dy * dy);
      const ring = Math.floor(r) % 2 === 0 ? 12 : -10;
      p.px(x, y, edge ? shade([92, 66, 38], (rand() - 0.5) * 10) : shade([176, 138, 88], ring + (rand() - 0.5) * 10));
    }
  }
  // Planks
  {
    const p = T(TILE.PLANKS);
    for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) {
      const row = Math.floor(y / 4);
      let d = (rand() - 0.5) * 14;
      if (y % 4 === 3) d = -40;
      const seamX = row % 2 === 0 ? 5 : 11;
      if (x === seamX && y % 4 !== 3) d = -36;
      if (y % 4 === 0) d += 10;
      p.px(x, y, shade([162, 124, 72], d));
    }
  }
  // Leaves (cutout holes)
  {
    const p = T(TILE.LEAVES);
    p.clear();
    for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) {
      const r = rand();
      if (r < 0.12) continue; // hole
      const base = r < 0.45 ? [48, 104, 32] : r < 0.8 ? [60, 124, 38] : [38, 86, 26];
      p.px(x, y, shade(base, (rand() - 0.5) * 14));
    }
  }
  // Sand
  {
    const p = T(TILE.SAND);
    p.noise([219, 206, 150], rand, 12);
  }
  // Water
  {
    const p = T(TILE.WATER);
    for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) {
      const wave = Math.sin((x + y * 0.7) * 0.9) * 8;
      p.px(x, y, shade([48, 96, 200], wave + (rand() - 0.5) * 8, 255));
    }
  }
  // Glass
  {
    const p = T(TILE.GLASS);
    p.clear();
    for (let i = 0; i < 16; i++) {
      p.px(i, 0, [210, 235, 245, 255]); p.px(i, 15, [190, 220, 235, 255]);
      p.px(0, i, [210, 235, 245, 255]); p.px(15, i, [190, 220, 235, 255]);
    }
    p.px(1, 1, [230, 245, 250, 200]);
    for (let i = 2; i < 7; i++) p.px(i, 8 - i, [235, 248, 255, 210]);
    for (let i = 3; i < 6; i++) p.px(i + 4, 12 - i, [235, 248, 255, 170]);
  }
  // Bricks
  {
    const p = T(TILE.BRICK);
    for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) {
      const row = Math.floor(y / 4);
      const mortar = y % 4 === 0 || ((x + (row % 2) * 4) % 8 === 0);
      if (mortar) p.px(x, y, shade([176, 168, 160], (rand() - 0.5) * 10));
      else p.px(x, y, shade([150, 70, 56], (rand() - 0.5) * 18));
    }
  }
  const ore = (tile, color) => {
    const p = T(tile);
    stone(p, rand);
    const spots = [[3, 3], [4, 4], [3, 4], [10, 2], [11, 3], [10, 3], [6, 9], [7, 9], [6, 10], [7, 10], [12, 11], [12, 12], [11, 12], [2, 12]];
    for (const [x, y] of spots) p.px(x, y, shade(color, (rand() - 0.5) * 24));
    p.px(4, 3, shade(color, 40)); p.px(7, 9, shade(color, 40));
  };
  ore(TILE.COAL, [40, 40, 40]);
  ore(TILE.GOLD, [236, 196, 64]);
  ore(TILE.DIAMOND, [92, 226, 226]);
  // Glowstone
  {
    const p = T(TILE.GLOWSTONE);
    for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) {
      const cell = (Math.floor(x / 4) + Math.floor(y / 4)) % 2;
      p.px(x, y, shade(cell ? [214, 160, 70] : [180, 124, 52], (rand() - 0.5) * 16));
    }
    for (const [x, y] of [[2, 2], [9, 3], [5, 7], [12, 8], [3, 12], [10, 13], [7, 11]]) {
      p.px(x, y, [255, 236, 150, 255]); p.px(x + 1, y, [250, 214, 110, 255]); p.px(x, y + 1, [250, 214, 110, 255]);
    }
  }
  // Torch block: warm wooden frame with bright flame core
  {
    const p = T(TILE.TORCH);
    for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) {
      const border = x < 2 || y < 2 || x > 13 || y > 13;
      p.px(x, y, border ? shade([120, 86, 48], (rand() - 0.5) * 14) : shade([255, 170, 50], (rand() - 0.5) * 20));
    }
    for (let y = 5; y < 11; y++) for (let x = 5; x < 11; x++) p.px(x, y, [255, 226, 120, 255]);
    for (let y = 6; y < 10; y++) for (let x = 6; x < 10; x++) p.px(x, y, [255, 250, 210, 255]);
  }
  // Snow top
  {
    const p = T(TILE.SNOW_TOP);
    p.noise([238, 244, 250], rand, 8);
  }
  // Snow side
  {
    const p = T(TILE.SNOW_SIDE);
    dirt(p, rand);
    for (let x = 0; x < 16; x++) {
      const depth = 3 + Math.floor(rand() * 3);
      for (let y = 0; y < depth; y++) p.px(x, y, shade([236, 242, 250], (rand() - 0.5) * 10));
    }
  }
  // Bedrock
  {
    const p = T(TILE.BEDROCK);
    for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) {
      const r = rand();
      const v = r < 0.3 ? 40 : r < 0.6 ? 70 : r < 0.85 ? 100 : 130;
      p.px(x, y, [v, v, v, 255]);
    }
  }
  return canvas;
}

/** Draw a small isometric-ish block icon for the hotbar / picker from atlas pixels. */
export function drawBlockIcon(targetCtx, atlas, block, size) {
  const src = atlas;
  const tileOrigin = (tile) => [(tile % ATLAS_TILES) * TILE_PX, Math.floor(tile / ATLAS_TILES) * TILE_PX];
  const w = size, h = size;
  targetCtx.clearRect(0, 0, w, h);
  targetCtx.imageSmoothingEnabled = false;
  const s = w / 32; // icon drawn in a 32-unit space

  const drawFace = (tile, transform, tint) => {
    const [sx, sy] = tileOrigin(tile);
    targetCtx.save();
    targetCtx.setTransform(transform[0] * s, transform[1] * s, transform[2] * s, transform[3] * s, transform[4] * s, transform[5] * s);
    targetCtx.drawImage(src, sx, sy, TILE_PX, TILE_PX, 0, 0, TILE_PX, TILE_PX);
    if (tint) {
      targetCtx.globalCompositeOperation = 'source-atop';
      targetCtx.fillStyle = tint;
      targetCtx.fillRect(0, 0, TILE_PX, TILE_PX);
      targetCtx.globalCompositeOperation = 'source-over';
    }
    targetCtx.restore();
  };

  // Isometric cube: top diamond, left and right faces.
  // Unit mapping from tile (u,v) to icon space.
  // Top: origin at (16, 1), u -> (0.875, 0.4375), v -> (-0.875, 0.4375)
  const top = [0.875, 0.4375, -0.875, 0.4375, 16, 1];
  // Left: origin at (2, 8), u -> (0.875, 0.4375), v -> (0, 1)
  const left = [0.875, 0.4375, 0, 1.0, 2, 8];
  // Right: origin at (16, 15), u -> (0.875, -0.4375), v -> (0, 1)
  const right = [0.875, -0.4375, 0, 1.0, 16, 15];

  drawFace(block.top, top, null);
  drawFace(block.side, left, 'rgba(0,0,0,0.18)');
  drawFace(block.bottom === block.side ? block.side : block.side, right, 'rgba(0,0,0,0.34)');
}
