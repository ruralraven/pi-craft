// Block registry for Pi Craft. Pure data + helpers (safe to import from Node tests).

export const AIR = 0;
export const GRASS = 1;
export const DIRT = 2;
export const STONE = 3;
export const COBBLE = 4;
export const LOG = 5;
export const PLANKS = 6;
export const LEAVES = 7;
export const SAND = 8;
export const WATER = 9;
export const GLASS = 10;
export const BRICK = 11;
export const COAL_ORE = 12;
export const GOLD_ORE = 13;
export const DIAMOND_ORE = 14;
export const GLOWSTONE = 15;
export const TORCH = 16;
export const SNOW_GRASS = 17;
export const BEDROCK = 18;

export const CHUNK_X = 16;
export const CHUNK_Z = 16;
export const WORLD_H = 64;

// Texture tile indices inside the procedural atlas (8 tiles per row).
export const TILE = {
  GRASS_TOP: 0, GRASS_SIDE: 1, DIRT: 2, STONE: 3, COBBLE: 4, LOG_SIDE: 5, LOG_TOP: 6,
  PLANKS: 7, LEAVES: 8, SAND: 9, WATER: 10, GLASS: 11, BRICK: 12, COAL: 13, GOLD: 14,
  DIAMOND: 15, GLOWSTONE: 16, TORCH: 17, SNOW_TOP: 18, SNOW_SIDE: 19, BEDROCK: 20,
};

// render: 0 = opaque, 1 = cutout (alpha test), 2 = translucent (blended)
// sound: material group for footsteps / break / place sounds
function def(id, name, tiles, opts = {}) {
  const top = tiles[0], side = tiles.length > 1 ? tiles[1] : tiles[0], bottom = tiles.length > 2 ? tiles[2] : side;
  return {
    id, name, top, side, bottom,
    solid: opts.solid !== false,
    opaque: !!opts.opaque,
    render: opts.render || 0,
    glow: !!opts.glow,
    breakable: opts.breakable !== false,
    sound: opts.sound || 'stone',
    icon: opts.icon !== undefined ? opts.icon : side,
  };
}

export const BLOCKS = [];
BLOCKS[AIR] = def(AIR, 'Air', [0], { solid: false, breakable: false });
BLOCKS[GRASS] = def(GRASS, 'Grass Block', [TILE.GRASS_TOP, TILE.GRASS_SIDE, TILE.DIRT], { opaque: true, sound: 'grass', icon: TILE.GRASS_SIDE });
BLOCKS[DIRT] = def(DIRT, 'Dirt', [TILE.DIRT], { opaque: true, sound: 'grass' });
BLOCKS[STONE] = def(STONE, 'Stone', [TILE.STONE], { opaque: true });
BLOCKS[COBBLE] = def(COBBLE, 'Cobblestone', [TILE.COBBLE], { opaque: true });
BLOCKS[LOG] = def(LOG, 'Oak Log', [TILE.LOG_TOP, TILE.LOG_SIDE, TILE.LOG_TOP], { opaque: true, sound: 'wood' });
BLOCKS[PLANKS] = def(PLANKS, 'Oak Planks', [TILE.PLANKS], { opaque: true, sound: 'wood' });
BLOCKS[LEAVES] = def(LEAVES, 'Oak Leaves', [TILE.LEAVES], { render: 1, sound: 'grass' });
BLOCKS[SAND] = def(SAND, 'Sand', [TILE.SAND], { opaque: true, sound: 'sand' });
BLOCKS[WATER] = def(WATER, 'Water', [TILE.WATER], { solid: false, render: 2, sound: 'water' });
BLOCKS[GLASS] = def(GLASS, 'Glass', [TILE.GLASS], { render: 1, sound: 'glass' });
BLOCKS[BRICK] = def(BRICK, 'Bricks', [TILE.BRICK], { opaque: true });
BLOCKS[COAL_ORE] = def(COAL_ORE, 'Coal Ore', [TILE.COAL], { opaque: true });
BLOCKS[GOLD_ORE] = def(GOLD_ORE, 'Gold Ore', [TILE.GOLD], { opaque: true });
BLOCKS[DIAMOND_ORE] = def(DIAMOND_ORE, 'Diamond Ore', [TILE.DIAMOND], { opaque: true });
BLOCKS[GLOWSTONE] = def(GLOWSTONE, 'Glowstone', [TILE.GLOWSTONE], { opaque: true, glow: true, sound: 'glass' });
BLOCKS[TORCH] = def(TORCH, 'Torch Block', [TILE.TORCH], { opaque: true, glow: true, sound: 'wood' });
BLOCKS[SNOW_GRASS] = def(SNOW_GRASS, 'Snowy Grass', [TILE.SNOW_TOP, TILE.SNOW_SIDE, TILE.DIRT], { opaque: true, sound: 'grass', icon: TILE.SNOW_SIDE });
BLOCKS[BEDROCK] = def(BEDROCK, 'Bedrock', [TILE.BEDROCK], { opaque: true, breakable: false });

export const BLOCK_COUNT = BLOCKS.length;

// Blocks the player can pick in the All Blocks menu (everything except air).
export const PLACEABLE = BLOCKS.filter((b) => b.id !== AIR).map((b) => b.id);

export const DEFAULT_HOTBAR = [GRASS, DIRT, STONE, COBBLE, LOG, PLANKS, LEAVES, GLASS, GLOWSTONE];

export function isValidBlockId(id) {
  return Number.isInteger(id) && id >= 0 && id < BLOCK_COUNT;
}

export function isOpaque(id) {
  return id > 0 && id < BLOCK_COUNT && BLOCKS[id].opaque;
}

export function isSolid(id) {
  return id > 0 && id < BLOCK_COUNT && BLOCKS[id].solid;
}

export function blockName(id) {
  return isValidBlockId(id) ? BLOCKS[id].name : 'Unknown';
}

/**
 * Should the face of block "self" that touches neighbour "nb" be drawn?
 * - Air never draws.
 * - Opaque blocks draw a face unless the neighbour is opaque.
 * - Cutout blocks (leaves, glass) draw against air, against translucent blocks, and against a
 *   different cutout block; faces shared with the same cutout block or an opaque block are skipped.
 * - Water draws against air and cutout blocks only (never against opaque blocks or other water).
 */
export function faceVisible(self, nb) {
  if (self === AIR || self >= BLOCK_COUNT) return false;
  if (nb === AIR) return true;
  const s = BLOCKS[self];
  const n = BLOCKS[nb] || BLOCKS[AIR];
  if (s.render === 0) return !n.opaque;
  if (n.opaque) return false;
  if (s.render === 1) {
    if (n.render === 2) return true;
    return nb !== self;
  }
  // water
  return n.render === 1;
}
