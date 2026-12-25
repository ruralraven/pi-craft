// Block, item, and tool registry for Pi Craft v3.1. Pure data + helpers (Node-testable).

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
export const BIRCH_LOG = 19;
export const SPRUCE_LOG = 20;
export const BIRCH_LEAVES = 21;
export const SPRUCE_LEAVES = 22;
export const IRON_ORE = 23;
export const CRAFTING_TABLE = 24;
export const FURNACE = 25;
export const CHEST = 26;
export const TALL_GRASS = 27;
export const POPPY = 28;
export const DANDELION = 29;
export const SUGAR_CANE = 30;
// v3.0 blocks
export const MOSSY_COBBLE = 31;
export const PUMPKIN = 32;
export const CORNFLOWER = 33;
export const OXEYE_DAISY = 34;
export const RED_MUSHROOM = 35;
export const BROWN_MUSHROOM = 36;

// Non-block items (>= 100)
export const ITEM_STICK = 100;
export const ITEM_COAL = 101;
export const ITEM_IRON_INGOT = 102;
export const ITEM_GOLD_INGOT = 103;
export const ITEM_DIAMOND = 104;
export const ITEM_APPLE = 105;

// Tools (110..121)
export const WOOD_PICKAXE = 110;
export const STONE_PICKAXE = 111;
export const IRON_PICKAXE = 112;
export const DIAMOND_PICKAXE = 113;
export const WOOD_AXE = 114;
export const STONE_AXE = 115;
export const IRON_AXE = 116;
export const DIAMOND_AXE = 117;
export const WOOD_SHOVEL = 118;
export const STONE_SHOVEL = 119;
export const IRON_SHOVEL = 120;
export const DIAMOND_SHOVEL = 121;

export const CHUNK_X = 16;
export const CHUNK_Z = 16;
export const WORLD_H = 64;

// Texture tile indices inside the 8x8 procedural atlas (64 tiles, 32x32 px each = 256x256).
export const TILE = {
  GRASS_TOP: 0, GRASS_SIDE: 1, DIRT: 2, STONE: 3, COBBLE: 4, LOG_SIDE: 5, LOG_TOP: 6,
  PLANKS: 7, LEAVES: 8, SAND: 9, WATER: 10, GLASS: 11, BRICK: 12, COAL: 13, GOLD: 14,
  DIAMOND: 15, GLOWSTONE: 16, TORCH: 17, SNOW_TOP: 18, SNOW_SIDE: 19, BEDROCK: 20,
  BIRCH_SIDE: 21, BIRCH_TOP: 22, SPRUCE_SIDE: 23, SPRUCE_TOP: 24,
  BIRCH_LEAVES: 25, SPRUCE_LEAVES: 26, IRON_ORE: 27,
  CRAFT_TOP: 28, CRAFT_SIDE: 29, FURNACE_FRONT: 30, FURNACE_SIDE: 31, FURNACE_TOP: 32,
  CHEST_FRONT: 33, CHEST_SIDE: 34, CHEST_TOP: 35,
  TALL_GRASS: 36, POPPY: 37, DANDELION: 38, SUGAR_CANE: 39,
  TORCH_TOP: 40,
  MOSSY_COBBLE: 41, PUMPKIN_SIDE: 42, PUMPKIN_TOP: 43,
  CORNFLOWER: 44, OXEYE_DAISY: 45, RED_MUSHROOM: 46, BROWN_MUSHROOM: 47,
  CRACK_0: 48, CRACK_1: 49, CRACK_2: 50, CRACK_3: 51, CRACK_4: 52, CRACK_5: 53,
};

function def(id, name, tiles, opts = {}) {
  const top = tiles[0], side = tiles.length > 1 ? tiles[1] : tiles[0], bottom = tiles.length > 2 ? tiles[2] : side;
  return {
    id, name, top, side, bottom,
    solid: opts.solid !== false,
    opaque: !!opts.opaque,
    render: opts.render || 0,
    shape: opts.shape || 'cube',
    light: opts.light || 0,
    glow: (opts.light || 0) > 0,
    breakable: opts.breakable !== false,
    sound: opts.sound || 'stone',
    hardness: opts.hardness !== undefined ? opts.hardness : 1.5,
    tool: opts.tool || null,
    minTier: opts.minTier || 0,
    drop: opts.drop !== undefined ? opts.drop : id,
    interactive: opts.interactive || null,
    color: opts.color || [0.6, 0.6, 0.6],
  };
}

export const BLOCKS = [];
BLOCKS[AIR] = def(AIR, 'Air', [0], { solid: false, breakable: false, drop: 0 });
BLOCKS[GRASS] = def(GRASS, 'Grass Block', [TILE.GRASS_TOP, TILE.GRASS_SIDE, TILE.DIRT], { opaque: true, sound: 'grass', hardness: 0.65, tool: 'shovel', drop: DIRT, color: [0.42, 0.66, 0.25] });
BLOCKS[DIRT] = def(DIRT, 'Dirt', [TILE.DIRT], { opaque: true, sound: 'grass', hardness: 0.55, tool: 'shovel', color: [0.52, 0.38, 0.26] });
BLOCKS[STONE] = def(STONE, 'Stone', [TILE.STONE], { opaque: true, sound: 'stone', hardness: 3.6, tool: 'pickaxe', minTier: 1, drop: COBBLE, color: [0.52, 0.52, 0.52] });
BLOCKS[COBBLE] = def(COBBLE, 'Cobblestone', [TILE.COBBLE], { opaque: true, sound: 'stone', hardness: 3.6, tool: 'pickaxe', minTier: 1, color: [0.48, 0.48, 0.48] });
BLOCKS[LOG] = def(LOG, 'Oak Log', [TILE.LOG_TOP, TILE.LOG_SIDE, TILE.LOG_TOP], { opaque: true, sound: 'wood', hardness: 2.0, tool: 'axe', color: [0.42, 0.3, 0.18] });
BLOCKS[PLANKS] = def(PLANKS, 'Oak Planks', [TILE.PLANKS], { opaque: true, sound: 'wood', hardness: 1.8, tool: 'axe', color: [0.63, 0.48, 0.28] });
BLOCKS[LEAVES] = def(LEAVES, 'Oak Leaves', [TILE.LEAVES], { render: 1, sound: 'grass', hardness: 0.25, drop: 0, color: [0.22, 0.48, 0.15] });
BLOCKS[SAND] = def(SAND, 'Sand', [TILE.SAND], { opaque: true, sound: 'sand', hardness: 0.55, tool: 'shovel', color: [0.86, 0.8, 0.58] });
BLOCKS[WATER] = def(WATER, 'Water', [TILE.WATER], { solid: false, render: 2, sound: 'water', breakable: false, drop: 0, color: [0.2, 0.4, 0.8] });
BLOCKS[GLASS] = def(GLASS, 'Glass', [TILE.GLASS], { render: 1, sound: 'glass', hardness: 0.35, color: [0.82, 0.92, 0.96] });
BLOCKS[BRICK] = def(BRICK, 'Bricks', [TILE.BRICK], { opaque: true, sound: 'stone', hardness: 3.6, tool: 'pickaxe', minTier: 1, color: [0.6, 0.28, 0.22] });
BLOCKS[COAL_ORE] = def(COAL_ORE, 'Coal Ore', [TILE.COAL], { opaque: true, sound: 'stone', hardness: 4.0, tool: 'pickaxe', minTier: 1, drop: ITEM_COAL, color: [0.3, 0.3, 0.3] });
BLOCKS[GOLD_ORE] = def(GOLD_ORE, 'Gold Ore', [TILE.GOLD], { opaque: true, sound: 'stone', hardness: 5.5, tool: 'pickaxe', minTier: 3, drop: GOLD_ORE, color: [0.9, 0.76, 0.25] });
BLOCKS[DIAMOND_ORE] = def(DIAMOND_ORE, 'Diamond Ore', [TILE.DIAMOND], { opaque: true, sound: 'stone', hardness: 6.0, tool: 'pickaxe', minTier: 3, drop: ITEM_DIAMOND, color: [0.36, 0.88, 0.88] });
BLOCKS[GLOWSTONE] = def(GLOWSTONE, 'Glowstone', [TILE.GLOWSTONE], { opaque: true, light: 15, sound: 'glass', hardness: 0.45, color: [0.96, 0.82, 0.42] });
BLOCKS[TORCH] = def(TORCH, 'Torch', [TILE.TORCH_TOP, TILE.TORCH, TILE.TORCH], { solid: false, render: 1, shape: 'torch', light: 14, sound: 'wood', hardness: 0.05, color: [1.0, 0.78, 0.3] });
BLOCKS[SNOW_GRASS] = def(SNOW_GRASS, 'Snowy Grass', [TILE.SNOW_TOP, TILE.SNOW_SIDE, TILE.DIRT], { opaque: true, sound: 'grass', hardness: 0.65, tool: 'shovel', drop: DIRT, color: [0.92, 0.95, 0.98] });
BLOCKS[BEDROCK] = def(BEDROCK, 'Bedrock', [TILE.BEDROCK], { opaque: true, breakable: false, hardness: Infinity, drop: 0, color: [0.25, 0.25, 0.25] });
BLOCKS[BIRCH_LOG] = def(BIRCH_LOG, 'Birch Log', [TILE.BIRCH_TOP, TILE.BIRCH_SIDE, TILE.BIRCH_TOP], { opaque: true, sound: 'wood', hardness: 2.0, tool: 'axe', color: [0.85, 0.84, 0.8] });
BLOCKS[SPRUCE_LOG] = def(SPRUCE_LOG, 'Spruce Log', [TILE.SPRUCE_TOP, TILE.SPRUCE_SIDE, TILE.SPRUCE_TOP], { opaque: true, sound: 'wood', hardness: 2.0, tool: 'axe', color: [0.3, 0.21, 0.13] });
BLOCKS[BIRCH_LEAVES] = def(BIRCH_LEAVES, 'Birch Leaves', [TILE.BIRCH_LEAVES], { render: 1, sound: 'grass', hardness: 0.25, drop: 0, color: [0.36, 0.58, 0.26] });
BLOCKS[SPRUCE_LEAVES] = def(SPRUCE_LEAVES, 'Spruce Leaves', [TILE.SPRUCE_LEAVES], { render: 1, sound: 'grass', hardness: 0.25, drop: 0, color: [0.16, 0.34, 0.18] });
BLOCKS[IRON_ORE] = def(IRON_ORE, 'Iron Ore', [TILE.IRON_ORE], { opaque: true, sound: 'stone', hardness: 4.8, tool: 'pickaxe', minTier: 2, drop: IRON_ORE, color: [0.76, 0.64, 0.54] });
BLOCKS[CRAFTING_TABLE] = def(CRAFTING_TABLE, 'Crafting Table', [TILE.CRAFT_TOP, TILE.CRAFT_SIDE, TILE.PLANKS], { opaque: true, sound: 'wood', hardness: 1.8, tool: 'axe', interactive: 'crafting', color: [0.64, 0.45, 0.26] });
BLOCKS[FURNACE] = def(FURNACE, 'Furnace', [TILE.FURNACE_TOP, TILE.FURNACE_FRONT, TILE.FURNACE_TOP], { opaque: true, light: 8, sound: 'stone', hardness: 3.6, tool: 'pickaxe', minTier: 1, interactive: 'furnace', color: [0.48, 0.48, 0.48] });
BLOCKS[CHEST] = def(CHEST, 'Chest', [TILE.CHEST_TOP, TILE.CHEST_FRONT, TILE.CHEST_TOP], { opaque: true, sound: 'wood', hardness: 1.8, tool: 'axe', color: [0.66, 0.46, 0.2] });
BLOCKS[TALL_GRASS] = def(TALL_GRASS, 'Tall Grass', [TILE.TALL_GRASS], { solid: false, render: 1, shape: 'cross', sound: 'grass', hardness: 0.05, drop: 0, color: [0.35, 0.62, 0.22] });
BLOCKS[POPPY] = def(POPPY, 'Red Poppy', [TILE.POPPY], { solid: false, render: 1, shape: 'cross', sound: 'grass', hardness: 0.05, drop: POPPY, color: [0.85, 0.18, 0.16] });
BLOCKS[DANDELION] = def(DANDELION, 'Dandelion', [TILE.DANDELION], { solid: false, render: 1, shape: 'cross', sound: 'grass', hardness: 0.05, drop: DANDELION, color: [0.95, 0.85, 0.16] });
BLOCKS[SUGAR_CANE] = def(SUGAR_CANE, 'Sugar Cane', [TILE.SUGAR_CANE], { solid: false, render: 1, shape: 'cross', sound: 'grass', hardness: 0.05, drop: SUGAR_CANE, color: [0.5, 0.78, 0.34] });
BLOCKS[MOSSY_COBBLE] = def(MOSSY_COBBLE, 'Mossy Cobble', [TILE.MOSSY_COBBLE], { opaque: true, sound: 'stone', hardness: 3.6, tool: 'pickaxe', minTier: 1, color: [0.4, 0.52, 0.36] });
BLOCKS[PUMPKIN] = def(PUMPKIN, 'Pumpkin', [TILE.PUMPKIN_TOP, TILE.PUMPKIN_SIDE, TILE.PUMPKIN_TOP], { opaque: true, sound: 'wood', hardness: 0.7, tool: 'axe', color: [0.88, 0.48, 0.12] });
BLOCKS[CORNFLOWER] = def(CORNFLOWER, 'Blue Cornflower', [TILE.CORNFLOWER], { solid: false, render: 1, shape: 'cross', sound: 'grass', hardness: 0.05, drop: CORNFLOWER, color: [0.22, 0.44, 0.92] });
BLOCKS[OXEYE_DAISY] = def(OXEYE_DAISY, 'Oxeye Daisy', [TILE.OXEYE_DAISY], { solid: false, render: 1, shape: 'cross', sound: 'grass', hardness: 0.05, drop: OXEYE_DAISY, color: [0.95, 0.95, 0.92] });
BLOCKS[RED_MUSHROOM] = def(RED_MUSHROOM, 'Red Mushroom', [TILE.RED_MUSHROOM], { solid: false, render: 1, shape: 'cross', sound: 'grass', hardness: 0.05, drop: RED_MUSHROOM, color: [0.85, 0.2, 0.18] });
BLOCKS[BROWN_MUSHROOM] = def(BROWN_MUSHROOM, 'Brown Mushroom', [TILE.BROWN_MUSHROOM], { solid: false, render: 1, shape: 'cross', sound: 'grass', hardness: 0.05, drop: BROWN_MUSHROOM, color: [0.58, 0.42, 0.28] });

export const BLOCK_COUNT = BLOCKS.length;

export const ITEMS = {
  [ITEM_STICK]: { id: ITEM_STICK, name: 'Stick', stack: 64, color: [0.58, 0.42, 0.22] },
  [ITEM_COAL]: { id: ITEM_COAL, name: 'Coal', stack: 64, fuel: true, color: [0.16, 0.16, 0.16] },
  [ITEM_IRON_INGOT]: { id: ITEM_IRON_INGOT, name: 'Iron Ingot', stack: 64, color: [0.82, 0.84, 0.86] },
  [ITEM_GOLD_INGOT]: { id: ITEM_GOLD_INGOT, name: 'Gold Ingot', stack: 64, color: [0.96, 0.82, 0.24] },
  [ITEM_DIAMOND]: { id: ITEM_DIAMOND, name: 'Diamond', stack: 64, color: [0.32, 0.9, 0.92] },
  [ITEM_APPLE]: { id: ITEM_APPLE, name: 'Apple', stack: 64, food: 4, color: [0.86, 0.18, 0.16] },
  [WOOD_PICKAXE]: { id: WOOD_PICKAXE, name: 'Wooden Pickaxe', stack: 1, tool: 'pickaxe', tier: 1, speed: 3.0, maxDurability: 59, color: [0.64, 0.48, 0.26] },
  [STONE_PICKAXE]: { id: STONE_PICKAXE, name: 'Stone Pickaxe', stack: 1, tool: 'pickaxe', tier: 2, speed: 5.0, maxDurability: 131, color: [0.58, 0.58, 0.58] },
  [IRON_PICKAXE]: { id: IRON_PICKAXE, name: 'Iron Pickaxe', stack: 1, tool: 'pickaxe', tier: 3, speed: 7.5, maxDurability: 250, color: [0.85, 0.87, 0.9] },
  [DIAMOND_PICKAXE]: { id: DIAMOND_PICKAXE, name: 'Diamond Pickaxe', stack: 1, tool: 'pickaxe', tier: 4, speed: 10.5, maxDurability: 1561, color: [0.32, 0.9, 0.92] },
  [WOOD_AXE]: { id: WOOD_AXE, name: 'Wooden Axe', stack: 1, tool: 'axe', tier: 1, speed: 2.6, maxDurability: 59, color: [0.64, 0.48, 0.26] },
  [STONE_AXE]: { id: STONE_AXE, name: 'Stone Axe', stack: 1, tool: 'axe', tier: 2, speed: 4.2, maxDurability: 131, color: [0.58, 0.58, 0.58] },
  [IRON_AXE]: { id: IRON_AXE, name: 'Iron Axe', stack: 1, tool: 'axe', tier: 3, speed: 6.2, maxDurability: 250, color: [0.85, 0.87, 0.9] },
  [DIAMOND_AXE]: { id: DIAMOND_AXE, name: 'Diamond Axe', stack: 1, tool: 'axe', tier: 4, speed: 8.5, maxDurability: 1561, color: [0.32, 0.9, 0.92] },
  [WOOD_SHOVEL]: { id: WOOD_SHOVEL, name: 'Wooden Shovel', stack: 1, tool: 'shovel', tier: 1, speed: 2.6, maxDurability: 59, color: [0.64, 0.48, 0.26] },
  [STONE_SHOVEL]: { id: STONE_SHOVEL, name: 'Stone Shovel', stack: 1, tool: 'shovel', tier: 2, speed: 4.2, maxDurability: 131, color: [0.58, 0.58, 0.58] },
  [IRON_SHOVEL]: { id: IRON_SHOVEL, name: 'Iron Shovel', stack: 1, tool: 'shovel', tier: 3, speed: 6.2, maxDurability: 250, color: [0.85, 0.87, 0.9] },
  [DIAMOND_SHOVEL]: { id: DIAMOND_SHOVEL, name: 'Diamond Shovel', stack: 1, tool: 'shovel', tier: 4, speed: 8.5, maxDurability: 1561, color: [0.32, 0.9, 0.92] },
};

export const CREATIVE_CATALOG = [
  GRASS, DIRT, STONE, COBBLE, MOSSY_COBBLE, LOG, BIRCH_LOG, SPRUCE_LOG, PLANKS,
  LEAVES, BIRCH_LEAVES, SPRUCE_LEAVES, SAND, GLASS, BRICK, PUMPKIN,
  CRAFTING_TABLE, FURNACE, CHEST, TORCH, GLOWSTONE,
  COAL_ORE, IRON_ORE, GOLD_ORE, DIAMOND_ORE, SNOW_GRASS,
  POPPY, DANDELION, CORNFLOWER, OXEYE_DAISY, RED_MUSHROOM, BROWN_MUSHROOM, SUGAR_CANE,
  WATER, BEDROCK, ITEM_APPLE, DIAMOND_PICKAXE, DIAMOND_AXE, DIAMOND_SHOVEL,
];

export const DEFAULT_CREATIVE_HOTBAR = [GRASS, DIRT, STONE, COBBLE, LOG, PLANKS, GLASS, TORCH, GLOWSTONE];

export function isValidBlockId(id) { return Number.isInteger(id) && id >= 0 && id < BLOCK_COUNT; }
export function isBlock(id) { return Number.isInteger(id) && id > 0 && id < BLOCK_COUNT; }
export function isItem(id) { return Object.prototype.hasOwnProperty.call(ITEMS, id); }
export function isValidAnyId(id) { return isBlock(id) || isItem(id); }
export function isOpaque(id) { return id > 0 && id < BLOCK_COUNT && BLOCKS[id].opaque; }
export function isSolid(id) { return id > 0 && id < BLOCK_COUNT && BLOCKS[id].solid; }
export function isTargetable(id) { return id > 0 && id < BLOCK_COUNT && id !== WATER; }
export function blockLightLevel(id) { return id > 0 && id < BLOCK_COUNT ? BLOCKS[id].light : 0; }
export function isLog(id) { return id === LOG || id === BIRCH_LOG || id === SPRUCE_LOG; }
export function isLeaves(id) { return id === LEAVES || id === BIRCH_LEAVES || id === SPRUCE_LEAVES; }
export function itemName(id) { return isBlock(id) ? BLOCKS[id].name : isItem(id) ? ITEMS[id].name : 'Empty'; }
export function blockName(id) { return itemName(id); }
export function maxStack(id) { return isItem(id) ? (ITEMS[id].stack || 64) : 64; }
export function itemColor(id) { return isBlock(id) ? BLOCKS[id].color : isItem(id) ? ITEMS[id].color : [0.7, 0.7, 0.7]; }
export function getToolInfo(id) { return isItem(id) && ITEMS[id].tool ? ITEMS[id] : null; }
export function getToolMaxDurability(id) { return isItem(id) && ITEMS[id].maxDurability ? ITEMS[id].maxDurability : 0; }
export function isTool(id) { return getToolMaxDurability(id) > 0; }

export function getBreakTime(blockId, heldItemId, mode = 'survival') {
  if (!isBlock(blockId)) return Infinity;
  const b = BLOCKS[blockId];
  if (!b.breakable) return mode === 'creative' ? 0 : Infinity;
  if (mode === 'creative') return 0;
  if (b.hardness <= 0.1) return 0.05;
  const tool = getToolInfo(heldItemId);
  if (tool && b.tool && tool.tool === b.tool) return Math.max(0.15, b.hardness / tool.speed);
  return b.hardness;
}

export function canHarvest(blockId, heldItemId) {
  if (!isBlock(blockId)) return false;
  const b = BLOCKS[blockId];
  if (!b.minTier) return true;
  const tool = getToolInfo(heldItemId);
  return !!(tool && tool.tool === b.tool && tool.tier >= b.minTier);
}

const TIER_NAMES = ['', 'Wooden', 'Stone', 'Iron', 'Diamond'];
export function harvestHint(blockId) {
  if (!isBlock(blockId)) return '';
  const b = BLOCKS[blockId];
  if (!b.minTier || !b.tool) return '';
  const tName = TIER_NAMES[b.minTier] || 'better';
  const toolLabel = b.tool.charAt(0).toUpperCase() + b.tool.slice(1);
  return 'Need a ' + tName + ' ' + toolLabel + ' to mine ' + b.name;
}

export function getBlockDrops(blockId, heldItemId, rng = Math.random) {
  if (!isBlock(blockId)) return [];
  if (!canHarvest(blockId, heldItemId)) return [];
  if (isLeaves(blockId)) return rng() < 0.18 ? [{ id: ITEM_APPLE, count: 1 }] : [];
  const d = BLOCKS[blockId].drop;
  return d ? [{ id: d, count: 1 }] : [];
}

export function faceVisible(self, nb) {
  if (self === AIR || self >= BLOCK_COUNT) return false;
  const s = BLOCKS[self];
  if (s.shape !== 'cube') return false;
  if (nb === AIR) return true;
  const n = BLOCKS[nb] || BLOCKS[AIR];
  if (n.shape !== 'cube') return true;
  if (s.render === 0) return !n.opaque;
  if (n.opaque) return false;
  if (s.render === 1) {
    if (n.render === 2) return true;
    return nb !== self;
  }
  return n.render === 1;
}
