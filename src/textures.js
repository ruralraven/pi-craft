// Procedural 32x32 pixel-art texture atlas (256x256 total), cracks, and item/tool icons.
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
  clear() { this.ctx.clearRect(this.ox, this.oy, TILE_PX, TILE_PX); }
  noise(base, rand, spread, alpha = 255) {
    for (let y = 0; y < TILE_PX; y++) {
      for (let x = 0; x < TILE_PX; x++) {
        this.px(x, y, shade(base, (rand() - 0.5) * 2 * spread, alpha));
      }
    }
  }
}

function dirt(p, rand) {
  p.noise([134, 96, 66], rand, 18);
  // Soil clumps & tiny pebbles
  for (let i = 0; i < 38; i++) {
    const x = Math.floor(rand() * 31), y = Math.floor(rand() * 31);
    const dark = rand() < 0.55;
    p.px(x, y, dark ? [94, 64, 42, 255] : [156, 118, 84, 255]);
    p.px(x + 1, y, dark ? [104, 72, 48, 255] : [146, 108, 76, 255]);
    if (rand() < 0.35) p.px(x, y + 1, [118, 116, 112, 255]); // tiny grey pebble
  }
}

function stone(p, rand) {
  p.noise([128, 130, 132], rand, 13);
  // Subtle horizontal rock strata & speckles
  for (let i = 0; i < 24; i++) {
    const x = Math.floor(rand() * 28), y = Math.floor(rand() * 30);
    const w = 2 + Math.floor(rand() * 4);
    const c = rand() < 0.5 ? [102, 104, 108, 255] : [150, 152, 154, 255];
    p.rect(x, y, w, 1, c);
    p.rect(x + 1, y + 1, Math.max(1, w - 1), 1, [114, 116, 120, 255]);
  }
}

function cobbleBase(p, rand, mossy = false) {
  p.noise([78, 80, 82], rand, 8);
  const stones = [
    [1,1,10,8], [12,1,9,7], [22,1,9,9],
    [1,10,7,9], [9,9,11,8], [21,11,10,7],
    [1,20,11,10], [13,18,9,8], [23,19,8,11], [13,27,9,4],
  ];
  for (const [cx, cy, w, h] of stones) {
    const tone = 118 + Math.floor((rand() - 0.5) * 26);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      if ((x === 0 || x === w - 1) && (y === 0 || y === h - 1)) continue; // rounded corners
      let d = (rand() - 0.5) * 16;
      if (x <= 1 || y <= 1) d += 22;
      if (x >= w - 2 || y >= h - 2) d -= 24;
      p.px(cx + x, cy + y, shade([tone, tone, tone + 2], d));
    }
  }
  if (mossy) {
    for (let i = 0; i < 190; i++) {
      const x = Math.floor(rand() * 32), y = Math.floor(rand() * 32);
      const nearEdge = (x % 10 < 2) || (y % 9 < 2) || rand() < 0.35;
      if (!nearEdge) continue;
      const g = rand() < 0.5 ? [72, 126, 48] : [96, 152, 62];
      p.px(x, y, shade(g, (rand() - 0.5) * 20));
      if (rand() < 0.6) p.px(x + 1, y, shade(g, -10));
    }
  }
}

function planks(p, rand, base = [164, 124, 72]) {
  for (let y = 0; y < 32; y++) for (let x = 0; x < 32; x++) {
    const row = Math.floor(y / 8);
    const grain = Math.sin((x * 0.35 + row * 1.9)) * 7 + (rand() - 0.5) * 11;
    let d = grain;
    if (y % 8 === 7) d = -46;
    else if (y % 8 === 0) d += 14;
    const seamX = row % 2 === 0 ? 10 : 22;
    if (x === seamX && y % 8 !== 7) d = -42;
    p.px(x, y, shade(base, d));
  }
  // Tiny nail dots near board seams
  for (let row = 0; row < 4; row++) {
    const sx = row % 2 === 0 ? 10 : 22;
    const ny = row * 8 + 3;
    p.px((sx + 2) % 32, ny, [78, 56, 32, 255]);
    p.px((sx + 30) % 32, ny, [78, 56, 32, 255]);
  }
}

function logTop(p, rand, bark, inner) {
  for (let y = 0; y < 32; y++) for (let x = 0; x < 32; x++) {
    const edge = x < 2 || y < 2 || x > 29 || y > 29;
    const dx = x - 15.5, dy = y - 15.5;
    const r = Math.sqrt(dx * dx + dy * dy);
    const ring = Math.floor(r * 0.85) % 2 === 0 ? 14 : -11;
    p.px(x, y, edge ? shade(bark, (rand() - 0.5) * 14) : shade(inner, ring + (rand() - 0.5) * 10));
  }
}

function leaves(p, rand, c1, c2, c3) {
  p.clear();
  for (let y = 0; y < 32; y += 2) for (let x = 0; x < 32; x += 2) {
    const r = rand();
    if (r < 0.14) continue; // crisp dappled cutout holes
    const base = r < 0.42 ? c1 : r < 0.78 ? c2 : c3;
    p.px(x, y, shade(base, (rand() - 0.5) * 18));
    p.px(x + 1, y, shade(base, (rand() - 0.5) * 18 + 8));
    p.px(x, y + 1, shade(base, (rand() - 0.5) * 18 - 8));
    p.px(x + 1, y + 1, shade(base, (rand() - 0.5) * 18));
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

  // Grass top: multi-tone blades + tiny clover highlights
  {
    const p = T(TILE.GRASS_TOP);
    p.noise([104, 168, 62], rand, 15);
    for (let i = 0; i < 85; i++) {
      const x = Math.floor(rand() * 31), y = Math.floor(rand() * 31);
      const c = rand() < 0.45 ? [82, 144, 46, 255] : rand() < 0.85 ? [126, 192, 76, 255] : [148, 210, 92, 255];
      p.px(x, y, c);
      p.px(x, y + 1, shade(c, -12));
    }
  }
  dirt(T(TILE.DIRT), rand);
  // Grass side: organic blade overhang + dirt soil
  {
    const p = T(TILE.GRASS_SIDE);
    dirt(p, rand);
    for (let x = 0; x < 32; x++) {
      const depth = 5 + Math.floor(rand() * 5);
      for (let y = 0; y < depth; y++) {
        const g = y < 2 ? [116, 180, 70] : [94, 156, 54];
        p.px(x, y, shade(g, (rand() - 0.5) * 24));
      }
      if (rand() < 0.5) p.px(x, depth, [74, 128, 42, 255]);
    }
  }
  stone(T(TILE.STONE), rand);
  cobbleBase(T(TILE.COBBLE), rand, false);
  cobbleBase(T(TILE.MOSSY_COBBLE), rand, true);

  // Oak log: deep bark grooves & wood knots
  {
    const p = T(TILE.LOG_SIDE);
    for (let x = 0; x < 32; x++) {
      const ridge = (x % 6 === 0) ? -30 : (x % 6 === 1 ? -16 : (x % 6 === 3 ? 12 : 0));
      for (let y = 0; y < 32; y++) {
        const wave = Math.sin(y * 0.4 + x * 0.8) * 5;
        p.px(x, y, shade([106, 76, 46], ridge + wave + (rand() - 0.5) * 14));
      }
    }
    p.rect(10, 8, 3, 4, [66, 46, 26, 255]); p.px(11, 9, [48, 32, 18, 255]);
    p.rect(23, 20, 3, 4, [66, 46, 26, 255]); p.px(24, 21, [48, 32, 18, 255]);
  }
  logTop(T(TILE.LOG_TOP), rand, [92, 66, 38], [178, 140, 88]);
  planks(T(TILE.PLANKS), rand);
  leaves(T(TILE.LEAVES), rand, [46, 106, 32], [62, 130, 40], [36, 86, 24]);

  // Sand: warm wind ripples
  {
    const p = T(TILE.SAND);
    for (let y = 0; y < 32; y++) for (let x = 0; x < 32; x++) {
      const rip = Math.sin(y * 0.55 + Math.sin(x * 0.25) * 1.5) * 6;
      p.px(x, y, shade([220, 206, 150], rip + (rand() - 0.5) * 14));
    }
  }
  // Water: layered ripples
  {
    const p = T(TILE.WATER);
    for (let y = 0; y < 32; y++) for (let x = 0; x < 32; x++) {
      const wave = Math.sin((x + y * 0.7) * 0.45) * 12 + Math.cos((x * 0.6 - y) * 0.4) * 6;
      p.px(x, y, shade([44, 104, 212], wave + (rand() - 0.5) * 7, 255));
    }
  }
  // Glass: crisp beveled frame + diagonal shine glint
  {
    const p = T(TILE.GLASS);
    p.clear();
    for (let i = 0; i < 32; i++) {
      p.px(i, 0, [206, 234, 246, 255]); p.px(i, 1, [226, 244, 252, 220]);
      p.px(i, 31, [176, 212, 230, 255]); p.px(i, 30, [196, 226, 240, 220]);
      p.px(0, i, [206, 234, 246, 255]); p.px(1, i, [226, 244, 252, 220]);
      p.px(31, i, [176, 212, 230, 255]); p.px(30, i, [196, 226, 240, 220]);
    }
    for (let i = 4; i < 14; i++) { p.px(i, 16 - i, [242, 252, 255, 220]); p.px(i + 1, 16 - i, [232, 246, 255, 160]); }
    for (let i = 6; i < 12; i++) p.px(i + 12, 26 - i, [238, 250, 255, 180]);
  }
  // Bricks: staggered shaded red clay bricks + recessed mortar
  {
    const p = T(TILE.BRICK);
    for (let y = 0; y < 32; y++) for (let x = 0; x < 32; x++) {
      const row = Math.floor(y / 8);
      const mortar = y % 8 === 0 || ((x + (row % 2) * 8) % 16 === 0);
      if (mortar) p.px(x, y, shade([178, 172, 164], (rand() - 0.5) * 10));
      else {
        let d = (rand() - 0.5) * 18;
        if (y % 8 === 1) d += 18;
        if (y % 8 === 7) d -= 18;
        p.px(x, y, shade([152, 68, 54], d));
      }
    }
  }
  // Sparkling Ore Veins
  const ore = (tile, color, glint) => {
    const p = T(tile);
    stone(p, rand);
    const veins = [[5,5,4,3], [19,4,5,3], [11,15,5,4], [22,18,4,4], [5,23,5,3], [16,26,4,3]];
    for (const [vx, vy, vw, vh] of veins) {
      for (let y = 0; y < vh; y++) for (let x = 0; x < vw; x++) {
        if ((x === 0 || x === vw - 1) && (y === 0 || y === vh - 1)) continue;
        p.px(vx + x, vy + y, shade(color, (rand() - 0.5) * 28));
      }
      p.px(vx + 1, vy + 1, glint);
    }
  };
  ore(TILE.COAL, [34, 34, 36], [76, 76, 80, 255]);
  ore(TILE.IRON_ORE, [214, 172, 138], [248, 224, 198, 255]);
  ore(TILE.GOLD, [238, 196, 54], [255, 246, 168, 255]);
  ore(TILE.DIAMOND, [72, 226, 228], [220, 255, 255, 255]);

  // Glowstone
  {
    const p = T(TILE.GLOWSTONE);
    for (let y = 0; y < 32; y++) for (let x = 0; x < 32; x++) {
      const cell = (Math.floor(x / 6) + Math.floor(y / 6)) % 2;
      p.px(x, y, shade(cell ? [220, 166, 72] : [178, 120, 48], (rand() - 0.5) * 18));
    }
    for (const [x, y] of [[4,4],[18,5],[10,14],[24,15],[6,24],[19,25],[14,20]]) {
      p.rect(x, y, 4, 4, [252, 220, 118, 255]);
      p.rect(x + 1, y + 1, 2, 2, [255, 248, 196, 255]);
    }
  }
  // Torch side & top
  {
    const p = T(TILE.TORCH);
    for (let y = 0; y < 32; y++) for (let x = 0; x < 32; x++) {
      if (y < 8) p.px(x, y, y < 4 ? [255, 248, 192, 255] : [255, 168, 42, 255]);
      else if (y < 10) p.px(x, y, [78, 52, 28, 255]);
      else p.px(x, y, shade([138, 98, 54], (x % 5 === 0 ? -18 : 8) + (rand() - 0.5) * 10));
    }
    const pt = T(TILE.TORCH_TOP);
    pt.noise([255, 224, 110], rand, 18);
    pt.rect(8, 8, 16, 16, [255, 252, 218, 255]);
  }
  // Snow top & side
  T(TILE.SNOW_TOP).noise([238, 245, 252], rand, 7);
  {
    const p = T(TILE.SNOW_SIDE);
    dirt(p, rand);
    for (let x = 0; x < 32; x++) {
      const depth = 6 + Math.floor(rand() * 5);
      for (let y = 0; y < depth; y++) p.px(x, y, shade([238, 244, 252], (rand() - 0.5) * 10));
    }
  }
  // Bedrock
  {
    const p = T(TILE.BEDROCK);
    for (let y = 0; y < 32; y += 2) for (let x = 0; x < 32; x += 2) {
      const r = rand();
      const v = r < 0.28 ? 36 : r < 0.58 ? 68 : r < 0.85 ? 102 : 132;
      p.rect(x, y, 2, 2, [v, v, v, 255]);
    }
  }
  // Birch log (crisp white bark + dark lenticels + knots)
  {
    const p = T(TILE.BIRCH_SIDE);
    p.noise([228, 226, 218], rand, 9);
    for (const [x, y, w, h] of [[3,4,10,2],[18,7,9,2],[2,15,12,2],[16,19,10,2],[5,25,9,2],[21,28,7,2]]) {
      p.rect(x, y, w, h, [50, 48, 44, 255]);
      p.rect(x + 2, y + h, Math.max(1, w - 4), 1, [118, 114, 108, 255]);
    }
  }
  logTop(T(TILE.BIRCH_TOP), rand, [218, 214, 206], [198, 174, 128]);
  // Spruce log
  {
    const p = T(TILE.SPRUCE_SIDE);
    for (let x = 0; x < 32; x++) {
      const stripe = (x % 5 === 0) ? -22 : (x % 5 === 2 ? 8 : 0);
      for (let y = 0; y < 32; y++) p.px(x, y, shade([66, 44, 26], stripe + (rand() - 0.5) * 12));
    }
  }
  logTop(T(TILE.SPRUCE_TOP), rand, [56, 36, 20], [134, 98, 60]);
  leaves(T(TILE.BIRCH_LEAVES), rand, [88, 152, 56], [108, 172, 70], [72, 130, 46]);
  leaves(T(TILE.SPRUCE_LEAVES), rand, [32, 76, 42], [44, 94, 52], [24, 58, 34]);

  // Detailed Crafting Table (3x3 grid top + painted saw/hammer/pliers side)
  {
    const p = T(TILE.CRAFT_TOP);
    planks(p, rand, [170, 120, 66]);
    p.rect(0, 0, 32, 2, [78, 52, 26, 255]); p.rect(0, 30, 32, 2, [78, 52, 26, 255]);
    p.rect(0, 0, 2, 32, [78, 52, 26, 255]); p.rect(30, 0, 2, 32, [78, 52, 26, 255]);
    p.rect(10, 2, 2, 28, [72, 46, 22, 255]); p.rect(20, 2, 2, 28, [72, 46, 22, 255]);
    p.rect(2, 10, 28, 2, [72, 46, 22, 255]); p.rect(2, 20, 28, 2, [72, 46, 22, 255]);
    const ps = T(TILE.CRAFT_SIDE);
    planks(ps, rand, [154, 108, 58]);
    ps.rect(0, 0, 32, 6, [118, 76, 36, 255]);
    ps.rect(0, 6, 32, 1, [74, 48, 22, 255]);
    // Hanging saw & hammer
    ps.rect(6, 10, 4, 14, [186, 192, 200, 255]); ps.rect(6, 8, 4, 3, [94, 60, 28, 255]);
    for (let y = 11; y < 23; y += 2) ps.px(10, y, [132, 138, 146, 255]);
    ps.rect(19, 10, 7, 5, [170, 176, 186, 255]); ps.rect(22, 15, 2, 11, [94, 60, 28, 255]);
  }
  // Detailed Furnace (arched stone mouth + glowing warm embers)
  {
    const pt = T(TILE.FURNACE_TOP); stone(pt, rand);
    pt.rect(0, 0, 32, 2, [82, 82, 86, 255]); pt.rect(0, 30, 32, 2, [82, 82, 86, 255]);
    const ps = T(TILE.FURNACE_SIDE); stone(ps, rand);
    ps.rect(0, 14, 32, 2, [82, 82, 86, 255]);
    const pf = T(TILE.FURNACE_FRONT); stone(pf, rand);
    pf.rect(5, 4, 22, 10, [40, 40, 42, 255]);
    pf.rect(7, 6, 18, 6, [18, 18, 20, 255]);
    pf.rect(5, 19, 22, 9, [42, 28, 18, 255]);
    pf.rect(7, 21, 18, 7, [238, 106, 22, 255]);
    pf.rect(9, 23, 14, 5, [255, 198, 56, 255]);
    pf.rect(12, 25, 8, 3, [255, 242, 160, 255]);
  }
  // Detailed Chest (wood straps + iron clasp)
  {
    const ct = T(TILE.CHEST_TOP); planks(ct, rand, [178, 126, 54]);
    ct.rect(0, 0, 32, 2, [78, 52, 20, 255]); ct.rect(0, 30, 32, 2, [78, 52, 20, 255]);
    ct.rect(0, 0, 2, 32, [78, 52, 20, 255]); ct.rect(30, 0, 2, 32, [78, 52, 20, 255]);
    const cs = T(TILE.CHEST_SIDE); planks(cs, rand, [166, 116, 48]);
    cs.rect(0, 10, 32, 2, [64, 42, 16, 255]);
    const cf = T(TILE.CHEST_FRONT); planks(cf, rand, [172, 120, 50]);
    cf.rect(0, 10, 32, 2, [60, 38, 14, 255]);
    cf.rect(12, 8, 8, 8, [220, 216, 204, 255]);
    cf.rect(14, 10, 4, 4, [118, 114, 108, 255]);
  }
  // Pumpkin (orange vertical ribs + green stem top)
  {
    const ps = T(TILE.PUMPKIN_SIDE);
    for (let x = 0; x < 32; x++) {
      const rib = Math.abs((x % 8) - 3.5);
      const d = rib > 2.5 ? -34 : (rib < 1 ? 16 : 0);
      for (let y = 0; y < 32; y++) {
        const edge = (y < 2 || y > 29) ? -18 : 0;
        ps.px(x, y, shade([224, 122, 24], d + edge + (rand() - 0.5) * 12));
      }
    }
    const pt = T(TILE.PUMPKIN_TOP);
    for (let y = 0; y < 32; y++) for (let x = 0; x < 32; x++) {
      const ang = Math.atan2(y - 15.5, x - 15.5);
      const rib = Math.cos(ang * 8) * 14;
      pt.px(x, y, shade([218, 118, 22], rib + (rand() - 0.5) * 10));
    }
    pt.rect(13, 13, 6, 6, [84, 118, 42, 255]);
    pt.rect(14, 14, 4, 4, [108, 146, 56, 255]);
  }

  // Tall Grass (32x32 cutout)
  {
    const p = T(TILE.TALL_GRASS); p.clear();
    const blades = [[4,14],[8,10],[12,15],[16,7],[20,11],[24,9],[28,15]];
    for (const [bx, topY] of blades) {
      for (let y = topY; y < 32; y++) {
        const lean = y < topY + 6 ? (bx < 16 ? -2 : 2) : (y < topY + 12 ? (bx < 16 ? -1 : 1) : 0);
        const col = shade([84, 150, 48], (32 - y) * 1.8);
        p.px(bx + lean, y, col);
        p.px(bx + lean + 1, y, shade(col, -12));
      }
    }
  }
  // Red Poppy
  {
    const p = T(TILE.POPPY); p.clear();
    p.rect(15, 17, 2, 15, [54, 132, 40, 255]);
    p.rect(12, 23, 3, 2, [68, 150, 50, 255]); p.rect(17, 25, 3, 2, [68, 150, 50, 255]);
    p.rect(10, 8, 12, 9, [218, 34, 28, 255]);
    p.rect(12, 6, 8, 2, [242, 58, 46, 255]);
    p.rect(14, 11, 4, 3, [44, 20, 18, 255]);
  }
  // Yellow Dandelion
  {
    const p = T(TILE.DANDELION); p.clear();
    p.rect(15, 19, 2, 13, [64, 144, 42, 255]);
    p.rect(12, 25, 3, 2, [78, 162, 52, 255]);
    p.rect(10, 10, 12, 9, [246, 214, 32, 255]);
    p.rect(12, 8, 8, 2, [255, 240, 96, 255]);
    p.rect(14, 12, 4, 4, [214, 160, 18, 255]);
  }
  // Blue Cornflower
  {
    const p = T(TILE.CORNFLOWER); p.clear();
    p.rect(15, 17, 2, 15, [54, 132, 46, 255]);
    p.rect(12, 22, 3, 2, [68, 148, 56, 255]);
    p.rect(10, 8, 12, 9, [48, 104, 232, 255]);
    p.rect(12, 6, 8, 2, [96, 152, 255, 255]);
    p.rect(9, 10, 2, 4, [76, 132, 248, 255]); p.rect(21, 10, 2, 4, [76, 132, 248, 255]);
    p.rect(14, 11, 4, 3, [26, 48, 124, 255]);
  }
  // White Oxeye Daisy
  {
    const p = T(TILE.OXEYE_DAISY); p.clear();
    p.rect(15, 18, 2, 14, [60, 140, 44, 255]);
    p.rect(17, 24, 3, 2, [74, 158, 54, 255]);
    p.rect(9, 9, 14, 9, [244, 246, 248, 255]);
    p.rect(12, 6, 8, 3, [255, 255, 255, 255]);
    p.rect(12, 18, 8, 2, [224, 228, 232, 255]);
    p.rect(13, 11, 6, 5, [246, 206, 36, 255]);
  }
  // Red Mushroom (spotted cap)
  {
    const p = T(TILE.RED_MUSHROOM); p.clear();
    p.rect(13, 20, 6, 12, [232, 220, 198, 255]);
    p.rect(14, 20, 2, 12, [246, 236, 218, 255]);
    p.rect(8, 12, 16, 9, [214, 36, 30, 255]);
    p.rect(10, 9, 12, 3, [228, 48, 40, 255]);
    p.rect(11, 13, 3, 3, [250, 248, 242, 255]);
    p.rect(18, 11, 3, 3, [250, 248, 242, 255]);
    p.rect(16, 16, 2, 2, [250, 248, 242, 255]);
  }
  // Brown Mushroom
  {
    const p = T(TILE.BROWN_MUSHROOM); p.clear();
    p.rect(14, 21, 4, 11, [224, 210, 186, 255]);
    p.rect(8, 15, 16, 6, [146, 104, 68, 255]);
    p.rect(10, 13, 12, 2, [166, 122, 82, 255]);
    p.rect(12, 16, 3, 2, [178, 134, 92, 255]);
  }
  // Sugar Cane
  {
    const p = T(TILE.SUGAR_CANE); p.clear();
    for (const sx of [6, 14, 22]) {
      for (let y = 2; y < 32; y++) {
        const joint = y % 9 === 0;
        p.rect(sx, y, 2, 1, joint ? [178, 222, 118, 255] : [114, 184, 70, 255]);
        p.rect(sx + 2, y, 2, 1, joint ? [154, 202, 98, 255] : [94, 162, 56, 255]);
      }
    }
  }

  // 6 progressive 32x32 mining crack overlays
  const crackPaths = [
    [[14,14],[16,16],[18,14]],
    [[12,12],[14,14],[16,16],[18,14],[20,12],[14,18]],
    [[10,10],[12,12],[14,14],[16,16],[18,14],[20,12],[14,18],[12,22],[20,18],[22,20]],
    [[8,8],[10,10],[12,12],[14,14],[16,16],[18,14],[20,12],[22,10],[14,18],[12,22],[10,24],[20,18],[22,20],[24,24],[8,18],[6,20]],
    [[6,6],[8,8],[10,10],[12,12],[14,14],[16,16],[18,14],[20,12],[22,10],[24,8],[14,18],[12,22],[10,24],[8,26],[20,18],[22,20],[24,24],[26,26],[8,18],[6,20],[4,22],[16,8],[16,6],[18,4]],
    [[4,4],[6,6],[8,8],[10,10],[12,12],[14,14],[16,16],[18,14],[20,12],[22,10],[24,8],[26,6],[14,18],[12,22],[10,24],[8,26],[6,28],[20,18],[22,20],[24,24],[26,26],[28,28],[8,18],[6,20],[4,22],[2,24],[16,8],[16,6],[18,4],[20,2],[12,20],[18,22],[16,24],[16,28],[24,14],[26,16],[28,16]],
  ];
  for (let s = 0; s < 6; s++) {
    const p = T(TILE.CRACK_0 + s);
    p.clear();
    for (const [x, y] of crackPaths[s]) {
      p.rect(x, y, 2, 2, [12, 12, 12, 220]);
      if (s >= 3) p.rect(x + 2, y, 1, 2, [28, 28, 28, 150]);
    }
  }
  return canvas;
}

/** Draw an isometric block icon from 32x32 atlas tiles. */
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
    targetCtx.drawImage(atlas, sx, sy, TILE_PX, TILE_PX, 0, 0, 16, 16);
    if (tint) {
      targetCtx.globalCompositeOperation = 'source-atop';
      targetCtx.fillStyle = tint;
      targetCtx.fillRect(0, 0, 16, 16);
      targetCtx.globalCompositeOperation = 'source-over';
    }
    targetCtx.restore();
  };
  drawFace(block.top, [0.875, 0.4375, -0.875, 0.4375, 16, 1], null);
  drawFace(block.side, [0.875, 0.4375, 0, 1.0, 2, 8], 'rgba(0,0,0,0.18)');
  drawFace(block.side, [0.875, -0.4375, 0, 1.0, 16, 15], 'rgba(0,0,0,0.34)');
}

function paintGrid(ctx, size, rows, palette) {
  ctx.clearRect(0, 0, size, size);
  ctx.imageSmoothingEnabled = false;
  const cell = size / 16;
  for (let y = 0; y < rows.length; y++) {
    const row = rows[y];
    for (let x = 0; x < row.length; x++) {
      const col = palette[row[x]];
      if (!col) continue;
      ctx.fillStyle = col;
      ctx.fillRect(Math.floor(x * cell), Math.floor(y * cell), Math.ceil(cell), Math.ceil(cell));
    }
  }
}

const PICKAXE_ART = [
  '................','....BBBBBBBB....','...BHHHHHHHHB...','..BHHBBBBBBHHB..',
  '..BHB...S..BHB..','...B...SH....B..','......SH........','.....SH.........',
  '....SH..........','...SH...........','..SH............','.SH.............',
  '.S..............','................','................','................',
];
const AXE_ART = [
  '................','.....BBBBBB.....','....BHHHHHHB....','...BHHHHHHHB....',
  '...BHHHHBSHB....','....BBBBSHB.....','.......SH.......','......SH........',
  '.....SH.........','....SH..........','...SH...........','..SH............',
  '.SH.............','.S..............','................','................',
];
const SHOVEL_ART = [
  '................','..........BBBB..','.........BHHHHB.','.........BHHHHB.',
  '........BHHHHB..','........BBBB....','.......SH.......','......SH........',
  '.....SH.........','....SH..........','...SH...........','..SH............',
  '.SH.............','.S..............','................','................',
];
const STICK_ART = [
  '................','................','............BB..','...........BHB..',
  '..........BHB...','.........BHB....','........BHB.....','.......BHB......',
  '......BHB.......','.....BHB........','....BHB.........','...BHB..........',
  '..BHB...........','..BB............','................','................',
];
const COAL_ART = [
  '................','................','.....BBBBBB.....','....BHHHHHHB....',
  '...BHHDDDHHHB...','...BHDDDDDDHB...','..BHHDDDDDDHHB..','..BHDDDDDDDDHB..',
  '..BHHDDDDDDHHB..','...BHDDDDDDHB...','...BHHDDDDHHB...','....BHHHHHHB....',
  '.....BBBBBB.....','................','................','................',
];
const INGOT_ART = [
  '................','................','................','......BBBBBB....',
  '....BBHHHHHHB...','...BHHHHHHHHB...','..BHHHHDDHHHB...','..BHHHDDDDHHB...',
  '..BHHDDDDDDHB...','..BDDDDDDDDHB...','...BBBBBBBBB....','................',
  '................','................','................','................',
];
const DIAMOND_ART = [
  '................','................','......BBBB......','....BBHHHHBB....',
  '...BHHWWWWWHB...','..BHHWWBBBBHHB..','..BHHWBBBBBBHB..','..BHHBBBBBBBHB..',
  '...BHHBBBBHHB...','....BBHHHHBB....','......BBBB......','................',
  '................','................','................','................',
];
const APPLE_ART = [
  '................','........GG......','.......G..S.....','........S.......',
  '.....BBBBBB.....','...BBRRRRRRBB...','..BRRWWWRRRRRB..','..BRRWWRRRRRRB..',
  '..BRRRRRRRRRRB..','..BRRRRRRRRRRB..','..BRRRRRRRDDRB..','...BRRRRRDDRB...',
  '....BBRRRDBB....','......BBBB......','................','................',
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

export function drawAnyIcon(targetCtx, atlas, id, size) {
  if (isBlock(id)) return drawBlockIcon(targetCtx, atlas, BLOCKS[id], size);
  if (isItem(id)) return drawItemIcon(targetCtx, id, size);
  targetCtx.clearRect(0, 0, size, size);
}
