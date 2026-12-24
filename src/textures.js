// Procedural 16x16 pixel-art texture atlas, crack stages, and item/tool icons.
import {
  BLOCKS, TILE, isBlock, isItem,
  ITEM_STICK, ITEM_COAL, ITEM_IRON_INGOT, ITEM_GOLD_INGOT, ITEM_DIAMOND, ITEM_APPLE,
  WOOD_PICKAXE, STONE_PICKAXE, IRON_PICKAXE, DIAMOND_PICKAXE,
  WOOD_AXE, STONE_AXE, IRON_AXE, DIAMOND_AXE,
  WOOD_SHOVEL, STONE_SHOVEL, IRON_SHOVEL, DIAMOND_SHOVEL,
} from './blocks.js';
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
function shade([r, g, b], d, a = 255) { return [clamp(r + d), clamp(g + d), clamp(b + d), a]; }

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
  rect(x, y, w, h, c) {
    for (let yy = y; yy < y + h; yy++) for (let xx = x; xx < x + w; xx++) this.px(xx, yy, c);
  }
  clear() {
    this.ctx.clearRect(this.ox, this.oy, TILE_PX, TILE_PX);
  }
  noise(base, rand, spread, alpha = 255) {
    for (let y = 0; y < TILE_PX; y++) {
      for (let x = 0; x < TILE_PX; x++) {
        this.px(x, y, shade(base, (rand() - 0.5) * 2 * spread, alpha));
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

function planks(p, rand, base = [162, 124, 72]) {
  for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) {
    const row = Math.floor(y / 4);
    let d = (rand() - 0.5) * 14;
    if (y % 4 === 3) d = -40;
    const seamX = row % 2 === 0 ? 5 : 11;
    if (x === seamX && y % 4 !== 3) d = -36;
    if (y % 4 === 0) d += 10;
    p.px(x, y, shade(base, d));
  }
}

function logTop(p, rand, bark, inner) {
  for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) {
    const edge = x === 0 || y === 0 || x === 15 || y === 15;
    const dx = x - 7.5, dy = y - 7.5;
    const r = Math.sqrt(dx * dx + dy * dy);
    const ring = Math.floor(r) % 2 === 0 ? 12 : -10;
    p.px(x, y, edge ? shade(bark, (rand() - 0.5) * 10) : shade(inner, ring + (rand() - 0.5) * 10));
  }
}

function leaves(p, rand, c1, c2, c3) {
  p.clear();
  for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) {
    const r = rand();
    if (r < 0.13) continue;
    const base = r < 0.45 ? c1 : r < 0.8 ? c2 : c3;
    p.px(x, y, shade(base, (rand() - 0.5) * 14));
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
  dirt(T(TILE.DIRT), rand);
  // Grass side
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
    for (const [cx, cy, w, h] of [[1, 1, 6, 5], [9, 1, 6, 4], [1, 8, 4, 6], [7, 7, 4, 4], [12, 7, 3, 4], [7, 12, 8, 3], [1, 13, 4, 2]]) {
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
        let d = (rand() - 0.5) * 18;
        if (x === 0 || y === 0) d += 22;
        if (x === w - 1 || y === h - 1) d -= 22;
        p.px(cx + x, cy + y, shade([127, 127, 127], d));
      }
    }
  }
  // Oak log
  {
    const p = T(TILE.LOG_SIDE);
    for (let x = 0; x < 16; x++) {
      const stripe = (x % 4 === 0) ? -28 : (x % 4 === 2 ? 10 : 0);
      for (let y = 0; y < 16; y++) p.px(x, y, shade([107, 78, 46], stripe + (rand() - 0.5) * 14));
    }
  }
  logTop(T(TILE.LOG_TOP), rand, [92, 66, 38], [176, 138, 88]);
  planks(T(TILE.PLANKS), rand);
  leaves(T(TILE.LEAVES), rand, [48, 104, 32], [60, 124, 38], [38, 86, 26]);
  T(TILE.SAND).noise([219, 206, 150], rand, 12);
  // Water
  {
    const p = T(TILE.WATER);
    for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) {
      const wave = Math.sin((x + y * 0.7) * 0.9) * 10;
      p.px(x, y, shade([44, 102, 208], wave + (rand() - 0.5) * 8, 255));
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
    for (let i = 2; i < 7; i++) p.px(i, 8 - i, [235, 248, 255, 220]);
    for (let i = 3; i < 6; i++) p.px(i + 4, 12 - i, [235, 248, 255, 180]);
  }
  // Bricks
  {
    const p = T(TILE.BRICK);
    for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) {
      const row = Math.floor(y / 4);
      const mortar = y % 4 === 0 || ((x + (row % 2) * 4) % 8 === 0);
      p.px(x, y, mortar ? shade([176, 168, 160], (rand() - 0.5) * 10) : shade([150, 70, 56], (rand() - 0.5) * 18));
    }
  }
  const ore = (tile, color) => {
    const p = T(tile);
    stone(p, rand);
    const spots = [[3, 3], [4, 4], [3, 4], [10, 2], [11, 3], [10, 3], [6, 9], [7, 9], [6, 10], [7, 10], [12, 11], [12, 12], [11, 12], [2, 12]];
    for (const [x, y] of spots) p.px(x, y, shade(color, (rand() - 0.5) * 22));
    p.px(4, 3, shade(color, 36)); p.px(7, 9, shade(color, 36));
  };
  ore(TILE.COAL, [38, 38, 38]);
  ore(TILE.IRON_ORE, [216, 175, 144]);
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
      p.px(x, y, [255, 240, 160, 255]); p.px(x + 1, y, [250, 218, 116, 255]); p.px(x, y + 1, [250, 218, 116, 255]);
    }
  }
  // Torch side & top (used on slim 3D torch post)
  {
    const p = T(TILE.TORCH);
    for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) {
      if (y < 4) p.px(x, y, y < 2 ? [255, 246, 180, 255] : [255, 172, 48, 255]);
      else if (y === 4) p.px(x, y, [90, 62, 34, 255]);
      else p.px(x, y, shade([136, 98, 54], (x % 3 === 0 ? -16 : 8) + (rand() - 0.5) * 10));
    }
    const pt = T(TILE.TORCH_TOP);
    pt.noise([255, 224, 110], rand, 18);
    pt.rect(4, 4, 8, 8, [255, 250, 210, 255]);
  }
  T(TILE.SNOW_TOP).noise([238, 244, 250], rand, 8);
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
  // Birch log (white bark + dark horizontal dashes)
  {
    const p = T(TILE.BIRCH_SIDE);
    p.noise([224, 222, 214], rand, 10);
    for (const [x, y, w] of [[2, 2, 5], [10, 4, 4], [1, 8, 6], [9, 10, 5], [3, 13, 4], [11, 14, 3]]) {
      p.rect(x, y, w, 1, [54, 52, 48, 255]);
      p.rect(x + 1, y + 1, Math.max(1, w - 2), 1, [96, 94, 88, 255]);
    }
  }
  logTop(T(TILE.BIRCH_TOP), rand, [215, 212, 204], [198, 174, 128]);
  // Spruce log (dark rich bark)
  {
    const p = T(TILE.SPRUCE_SIDE);
    for (let x = 0; x < 16; x++) {
      const stripe = (x % 3 === 0) ? -20 : 6;
      for (let y = 0; y < 16; y++) p.px(x, y, shade([68, 46, 28], stripe + (rand() - 0.5) * 12));
    }
  }
  logTop(T(TILE.SPRUCE_TOP), rand, [58, 38, 22], [134, 98, 60]);
  leaves(T(TILE.BIRCH_LEAVES), rand, [88, 148, 56], [104, 166, 68], [72, 128, 46]);
  leaves(T(TILE.SPRUCE_LEAVES), rand, [34, 76, 42], [44, 92, 50], [26, 60, 34]);

  // Crafting Table (top 3x3 grid + side tools)
  {
    const p = T(TILE.CRAFT_TOP);
    planks(p, rand, [168, 118, 64]);
    p.rect(0, 0, 16, 1, [82, 54, 28, 255]); p.rect(0, 15, 16, 1, [82, 54, 28, 255]);
    p.rect(0, 0, 1, 16, [82, 54, 28, 255]); p.rect(15, 0, 1, 16, [82, 54, 28, 255]);
    p.rect(5, 1, 1, 14, [76, 50, 26, 255]); p.rect(10, 1, 1, 14, [76, 50, 26, 255]);
    p.rect(1, 5, 14, 1, [76, 50, 26, 255]); p.rect(1, 10, 14, 1, [76, 50, 26, 255]);
    const ps = T(TILE.CRAFT_SIDE);
    planks(ps, rand, [154, 108, 58]);
    ps.rect(0, 0, 16, 3, [120, 78, 38, 255]);
    // Hanging saw & hammer silhouette
    ps.rect(3, 5, 2, 7, [180, 186, 194, 255]); ps.rect(3, 4, 2, 2, [96, 62, 30, 255]);
    ps.rect(10, 5, 3, 3, [168, 174, 182, 255]); ps.rect(11, 8, 1, 5, [96, 62, 30, 255]);
  }
  // Furnace (front firebox with warm ember glow)
  {
    const pt = T(TILE.FURNACE_TOP); stone(pt, rand);
    pt.rect(0, 0, 16, 1, [86, 86, 86, 255]); pt.rect(0, 15, 16, 1, [86, 86, 86, 255]);
    const ps = T(TILE.FURNACE_SIDE); stone(ps, rand);
    ps.rect(0, 7, 16, 1, [86, 86, 86, 255]);
    const pf = T(TILE.FURNACE_FRONT); stone(pf, rand);
    pf.rect(3, 2, 10, 5, [34, 34, 34, 255]);
    pf.rect(4, 3, 8, 3, [18, 18, 18, 255]);
    pf.rect(3, 10, 10, 4, [38, 26, 18, 255]);
    pf.rect(4, 11, 8, 3, [240, 118, 28, 255]);
    pf.rect(5, 12, 6, 2, [255, 206, 70, 255]);
  }
  // Chest
  {
    const ct = T(TILE.CHEST_TOP); planks(ct, rand, [176, 126, 56]);
    ct.rect(0, 0, 16, 1, [86, 58, 24, 255]); ct.rect(0, 15, 16, 1, [86, 58, 24, 255]);
    ct.rect(0, 0, 1, 16, [86, 58, 24, 255]); ct.rect(15, 0, 1, 16, [86, 58, 24, 255]);
    const cs = T(TILE.CHEST_SIDE); planks(cs, rand, [166, 116, 50]);
    cs.rect(0, 5, 16, 1, [68, 44, 18, 255]);
    const cf = T(TILE.CHEST_FRONT); planks(cf, rand, [170, 120, 52]);
    cf.rect(0, 5, 16, 1, [64, 42, 16, 255]);
    cf.rect(6, 4, 4, 4, [218, 212, 198, 255]);
    cf.rect(7, 5, 2, 2, [120, 116, 110, 255]);
  }
  // Tall grass (cutout)
  {
    const p = T(TILE.TALL_GRASS);
    p.clear();
    const blades = [[2, 7], [4, 5], [6, 8], [8, 4], [10, 6], [12, 5], [14, 8]];
    for (const [bx, topY] of blades) {
      for (let y = topY; y < 16; y++) {
        const lean = y < topY + 3 ? (bx < 8 ? -1 : 1) : 0;
        p.px(bx + lean, y, shade([84, 146, 48], (16 - y) * 3));
      }
    }
  }
  // Red Poppy (cutout)
  {
    const p = T(TILE.POPPY);
    p.clear();
    p.rect(7, 9, 2, 7, [58, 134, 42, 255]);
    p.px(6, 12, [70, 152, 50, 255]); p.px(9, 13, [70, 152, 50, 255]);
    p.rect(5, 4, 6, 5, [216, 36, 30, 255]);
    p.rect(6, 3, 4, 1, [238, 54, 44, 255]);
    p.rect(7, 5, 2, 2, [44, 22, 20, 255]);
  }
  // Yellow Dandelion (cutout)
  {
    const p = T(TILE.DANDELION);
    p.clear();
    p.rect(7, 10, 2, 6, [66, 144, 44, 255]);
    p.px(6, 13, [78, 160, 52, 255]);
    p.rect(5, 5, 6, 5, [246, 214, 34, 255]);
    p.rect(6, 4, 4, 1, [255, 236, 78, 255]);
    p.rect(7, 6, 2, 2, [218, 166, 22, 255]);
  }
  // Sugar Cane (cutout)
  {
    const p = T(TILE.SUGAR_CANE);
    p.clear();
    for (const sx of [3, 7, 11]) {
      for (let y = 1; y < 16; y++) {
        const joint = y % 5 === 0;
        p.px(sx, y, joint ? [174, 218, 116, 255] : [116, 184, 72, 255]);
        p.px(sx + 1, y, joint ? [154, 202, 98, 255] : [96, 162, 58, 255]);
      }
    }
  }

  // 6 progressive mining crack overlays (CRACK_0..CRACK_5)
  const crackPaths = [
    [[7,7],[8,8],[9,7]],
    [[6,6],[7,7],[8,8],[9,7],[10,6],[7,9]],
    [[5,5],[6,6],[7,7],[8,8],[9,7],[10,6],[7,9],[6,11],[10,9],[11,10]],
    [[4,4],[5,5],[6,6],[7,7],[8,8],[9,7],[10,6],[11,5],[7,9],[6,11],[5,12],[10,9],[11,10],[12,12],[4,9],[3,10]],
    [[3,3],[4,4],[5,5],[6,6],[7,7],[8,8],[9,7],[10,6],[11,5],[12,4],[7,9],[6,11],[5,12],[4,13],[10,9],[11,10],[12,12],[13,13],[4,9],[3,10],[2,11],[8,4],[8,3],[9,2]],
    [[2,2],[3,3],[4,4],[5,5],[6,6],[7,7],[8,8],[9,7],[10,6],[11,5],[12,4],[13,3],[7,9],[6,11],[5,12],[4,13],[3,14],[10,9],[11,10],[12,12],[13,13],[14,14],[4,9],[3,10],[2,11],[1,12],[8,4],[8,3],[9,2],[10,1],[6,10],[9,11],[8,12],[8,14],[12,7],[13,8],[14,8]],
  ];
  for (let s = 0; s < 6; s++) {
    const p = T(TILE.CRACK_0 + s);
    p.clear();
    for (const [x, y] of crackPaths[s]) {
      p.px(x, y, [14, 14, 14, 210]);
      if (s >= 3) p.px(x + 1, y, [26, 26, 26, 150]);
    }
  }
  return canvas;
}

/** Draw an isometric block icon from atlas pixels. */
export function drawBlockIcon(targetCtx, atlas, block, size) {
  const tileOrigin = (tile) => [(tile % ATLAS_TILES) * TILE_PX, Math.floor(tile / ATLAS_TILES) * TILE_PX];
  targetCtx.clearRect(0, 0, size, size);
  targetCtx.imageSmoothingEnabled = false;
  if (block.shape === 'cross' || block.shape === 'torch') {
    const [sx, sy] = tileOrigin(block.side);
    const pad = size * 0.1;
    targetCtx.drawImage(atlas, sx, sy, TILE_PX, TILE_PX, pad, pad, size - pad * 2, size - pad * 2);
    return;
  }
  const s = size / 32;
  const drawFace = (tile, transform, tint) => {
    const [sx, sy] = tileOrigin(tile);
    targetCtx.save();
    targetCtx.setTransform(transform[0] * s, transform[1] * s, transform[2] * s, transform[3] * s, transform[4] * s, transform[5] * s);
    targetCtx.drawImage(atlas, sx, sy, TILE_PX, TILE_PX, 0, 0, TILE_PX, TILE_PX);
    if (tint) {
      targetCtx.globalCompositeOperation = 'source-atop';
      targetCtx.fillStyle = tint;
      targetCtx.fillRect(0, 0, TILE_PX, TILE_PX);
      targetCtx.globalCompositeOperation = 'source-over';
    }
    targetCtx.restore();
  };
  drawFace(block.top, [0.875, 0.4375, -0.875, 0.4375, 16, 1], null);
  drawFace(block.side, [0.875, 0.4375, 0, 1.0, 2, 8], 'rgba(0,0,0,0.18)');
  drawFace(block.side, [0.875, -0.4375, 0, 1.0, 16, 15], 'rgba(0,0,0,0.34)');
}

/** Paint a 16x16 pixel-art item or tool onto targetCtx scaled cleanly to size x size. */
function paintGrid(ctx, size, rows, palette) {
  ctx.clearRect(0, 0, size, size);
  ctx.imageSmoothingEnabled = false;
  const cell = size / 16;
  for (let y = 0; y < rows.length; y++) {
    const row = rows[y];
    for (let x = 0; x < row.length; x++) {
      const ch = row[x];
      const col = palette[ch];
      if (!col) continue;
      ctx.fillStyle = col;
      ctx.fillRect(Math.floor(x * cell), Math.floor(y * cell), Math.ceil(cell), Math.ceil(cell));
    }
  }
}

const PICKAXE_ART = [
  '................',
  '....BBBBBBBB....',
  '...BHHHHHHHHB...',
  '..BHHBBBBBBHHB..',
  '..BHB...S..BHB..',
  '...B...SH....B..',
  '......SH........',
  '.....SH.........',
  '....SH..........',
  '...SH...........',
  '..SH............',
  '.SH.............',
  '.S..............',
  '................',
  '................',
  '................',
];

const AXE_ART = [
  '................',
  '.....BBBBBB.....',
  '....BHHHHHHB....',
  '...BHHHHHHHB....',
  '...BHHHHBSHB....',
  '....BBBBSHB.....',
  '.......SH.......',
  '......SH........',
  '.....SH.........',
  '....SH..........',
  '...SH...........',
  '..SH............',
  '.SH.............',
  '.S..............',
  '................',
  '................',
];

const SHOVEL_ART = [
  '................',
  '..........BBBB..',
  '.........BHHHHB.',
  '.........BHHHHB.',
  '........BHHHHB..',
  '........BBBB....',
  '.......SH.......',
  '......SH........',
  '.....SH.........',
  '....SH..........',
  '...SH...........',
  '..SH............',
  '.SH.............',
  '.S..............',
  '................',
  '................',
];

const STICK_ART = [
  '................',
  '................',
  '............BB..',
  '...........BHB..',
  '..........BHB...',
  '.........BHB....',
  '........BHB.....',
  '.......BHB......',
  '......BHB.......',
  '.....BHB........',
  '....BHB.........',
  '...BHB..........',
  '..BHB...........',
  '..BB............',
  '................',
  '................',
];

const COAL_ART = [
  '................',
  '................',
  '.....BBBBBB.....',
  '....BHHHHHHB....',
  '...BHHDDDHHHB...',
  '...BHDDDDDDHB...',
  '..BHHDDDDDDHHB..',
  '..BHDDDDDDDDHB..',
  '..BHHDDDDDDHHB..',
  '...BHDDDDDDHB...',
  '...BHHDDDDHHB...',
  '....BHHHHHHB....',
  '.....BBBBBB.....',
  '................',
  '................',
  '................',
];

const INGOT_ART = [
  '................',
  '................',
  '................',
  '......BBBBBB....',
  '....BBHHHHHHB...',
  '...BHHHHHHHHB...',
  '..BHHHHDDHHHB...',
  '..BHHHDDDDHHB...',
  '..BHHDDDDDDHB...',
  '..BDDDDDDDDHB...',
  '...BBBBBBBBB....',
  '................',
  '................',
  '................',
  '................',
  '................',
];

const DIAMOND_ART = [
  '................',
  '................',
  '......BBBB......',
  '....BBHHHHBB....',
  '...BHHWWWWWHB...',
  '..BHHWWBBBBHHB..',
  '..BHHWBBBBBBHB..',
  '..BHHBBBBBBBHB..',
  '...BHHBBBBHHB...',
  '....BBHHHHBB....',
  '......BBBB......',
  '................',
  '................',
  '................',
  '................',
  '................',
];

const APPLE_ART = [
  '................',
  '........GG......',
  '.......G..S.....',
  '........S.......',
  '.....BBBBBB.....',
  '...BBRRRRRRBB...',
  '..BRRWWWRRRRRB..',
  '..BRRWWRRRRRRB..',
  '..BRRRRRRRRRRB..',
  '..BRRRRRRRRRRB..',
  '..BRRRRRRRDDRB..',
  '...BRRRRRDDRB...',
  '....BBRRRDBB....',
  '......BBBB......',
  '................',
  '................',
];

const TIER_PAL = {
  wood: { H: '#b88a4c', B: '#5e421e', S: '#7c5528' },
  stone: { H: '#9a9a9a', B: '#4e4e4e', S: '#7c5528' },
  iron: { H: '#e0e4ea', B: '#6c727a', S: '#7c5528' },
  diamond: { H: '#4ce8e8', B: '#1d7e88', S: '#7c5528' },
};

export function drawItemIcon(ctx, id, size) {
  const pal = (t) => ({ H: t.H, B: t.B, S: t.S });
  if (id === ITEM_STICK) return paintGrid(ctx, size, STICK_ART, { B: '#5a3b18', H: '#a87c44' });
  if (id === ITEM_COAL) return paintGrid(ctx, size, COAL_ART, { B: '#141414', H: '#464646', D: '#282828' });
  if (id === ITEM_IRON_INGOT) return paintGrid(ctx, size, INGOT_ART, { B: '#585c64', H: '#eef2f7', D: '#b4bcc6' });
  if (id === ITEM_GOLD_INGOT) return paintGrid(ctx, size, INGOT_ART, { B: '#825c10', H: '#fff078', D: '#e6b428' });
  if (id === ITEM_DIAMOND) return paintGrid(ctx, size, DIAMOND_ART, { B: '#1b8890', H: '#5ef2f2', W: '#d6ffff' });
  if (id === ITEM_APPLE) return paintGrid(ctx, size, APPLE_ART, { B: '#5a0c0c', R: '#e02420', D: '#a41614', W: '#ff9692', G: '#4ea832', S: '#6a4420' });
  if (id === WOOD_PICKAXE) return paintGrid(ctx, size, PICKAXE_ART, pal(TIER_PAL.wood));
  if (id === STONE_PICKAXE) return paintGrid(ctx, size, PICKAXE_ART, pal(TIER_PAL.stone));
  if (id === IRON_PICKAXE) return paintGrid(ctx, size, PICKAXE_ART, pal(TIER_PAL.iron));
  if (id === DIAMOND_PICKAXE) return paintGrid(ctx, size, PICKAXE_ART, pal(TIER_PAL.diamond));
  if (id === WOOD_AXE) return paintGrid(ctx, size, AXE_ART, pal(TIER_PAL.wood));
  if (id === STONE_AXE) return paintGrid(ctx, size, AXE_ART, pal(TIER_PAL.stone));
  if (id === IRON_AXE) return paintGrid(ctx, size, AXE_ART, pal(TIER_PAL.iron));
  if (id === DIAMOND_AXE) return paintGrid(ctx, size, AXE_ART, pal(TIER_PAL.diamond));
  if (id === WOOD_SHOVEL) return paintGrid(ctx, size, SHOVEL_ART, pal(TIER_PAL.wood));
  if (id === STONE_SHOVEL) return paintGrid(ctx, size, SHOVEL_ART, pal(TIER_PAL.stone));
  if (id === IRON_SHOVEL) return paintGrid(ctx, size, SHOVEL_ART, pal(TIER_PAL.iron));
  if (id === DIAMOND_SHOVEL) return paintGrid(ctx, size, SHOVEL_ART, pal(TIER_PAL.diamond));
  ctx.clearRect(0, 0, size, size);
}

/** Draw any block, item, or tool icon onto targetCtx. */
export function drawAnyIcon(targetCtx, atlas, id, size) {
  if (isBlock(id)) return drawBlockIcon(targetCtx, atlas, BLOCKS[id], size);
  if (isItem(id)) return drawItemIcon(targetCtx, id, size);
  targetCtx.clearRect(0, 0, size, size);
}
