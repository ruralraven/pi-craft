// Inventory, stack management, 2x2 / 3x3 crafting, quick-craft, and furnace smelting. Pure JS.
import {
  LOG, BIRCH_LOG, SPRUCE_LOG, PLANKS, COBBLE, STONE, SAND, GLASS,
  CRAFTING_TABLE, FURNACE, CHEST, TORCH, GLOWSTONE, IRON_ORE, GOLD_ORE,
  ITEM_STICK, ITEM_COAL, ITEM_IRON_INGOT, ITEM_GOLD_INGOT, ITEM_DIAMOND,
  WOOD_PICKAXE, STONE_PICKAXE, IRON_PICKAXE, DIAMOND_PICKAXE,
  WOOD_AXE, STONE_AXE, IRON_AXE, DIAMOND_AXE,
  WOOD_SHOVEL, STONE_SHOVEL, IRON_SHOVEL, DIAMOND_SHOVEL,
  DEFAULT_CREATIVE_HOTBAR, isLog, isValidAnyId, maxStack, getToolMaxDurability, isTool,
} from './blocks.js';

export const INV_SIZE = 36; // 0..8 hotbar, 9..35 backpack
export const ANY_LOG = -1;  // virtual ingredient matching Oak, Birch, or Spruce logs

export function createInventory(mode = 'survival') {
  const slots = new Array(INV_SIZE).fill(null);
  if (mode === 'creative') {
    for (let i = 0; i < 9; i++) {
      slots[i] = { id: DEFAULT_CREATIVE_HOTBAR[i], count: 64 };
    }
  }
  return slots;
}

export function createToolSlot(id, durability) {
  const maxD = getToolMaxDurability(id);
  if (maxD > 0) {
    const d = Number.isInteger(durability) ? Math.max(1, Math.min(maxD, durability)) : maxD;
    return { id, count: 1, durability: d };
  }
  return { id, count: 1 };
}

export function damageToolSlot(inv, idx, amount = 1, mode = 'survival') {
  if (mode === 'creative' || idx < 0 || idx >= inv.length) {
    return { damaged: false, broke: false, remaining: 0, max: 0, id: 0 };
  }
  const s = inv[idx];
  if (!s || !isTool(s.id)) {
    return { damaged: false, broke: false, remaining: 0, max: 0, id: 0 };
  }
  const maxD = getToolMaxDurability(s.id);
  const cur = Number.isInteger(s.durability) ? s.durability : maxD;
  const next = cur - Math.max(1, Math.floor(amount));
  if (next <= 0) {
    inv[idx] = null;
    return { damaged: true, broke: true, remaining: 0, max: maxD, id: s.id };
  }
  s.durability = next;
  return { damaged: true, broke: false, remaining: next, max: maxD, id: s.id };
}

export function sanitizeInventory(raw, mode = 'survival') {
  const slots = new Array(INV_SIZE).fill(null);
  if (!Array.isArray(raw)) return createInventory(mode);
  for (let i = 0; i < INV_SIZE && i < raw.length; i++) {
    const s = raw[i];
    if (s && isValidAnyId(s.id) && Number.isInteger(s.count) && s.count > 0) {
      if (isTool(s.id)) {
        slots[i] = createToolSlot(s.id, s.durability);
      } else {
        slots[i] = { id: s.id, count: Math.min(maxStack(s.id), s.count) };
      }
    }
  }
  return slots;
}

export function matchesIngredient(slotId, needId) {
  if (needId === ANY_LOG) return isLog(slotId);
  return slotId === needId;
}

export function countItem(inv, id) {
  let total = 0;
  for (let i = 0; i < inv.length; i++) {
    const s = inv[i];
    if (s && matchesIngredient(s.id, id)) total += s.count;
  }
  return total;
}

/**
 * Add items to inventory. Fills existing partial stacks first, then empty hotbar slots, then backpack.
 * Returns leftover count (0 means all items fit).
 */
export function addItem(inv, id, count = 1) {
  if (!isValidAnyId(id) || !(count > 0)) return count;
  const lim = maxStack(id);
  let left = count;
  for (let i = 0; i < inv.length && left > 0; i++) {
    const s = inv[i];
    if (s && s.id === id && s.count < lim) {
      const add = Math.min(lim - s.count, left);
      s.count += add;
      left -= add;
    }
  }
  for (let i = 0; i < inv.length && left > 0; i++) {
    if (!inv[i]) {
      const add = Math.min(lim, left);
      inv[i] = isTool(id) ? createToolSlot(id) : { id, count: add };
      left -= add;
    }
  }
  return left;
}

export function canFitItem(inv, id, count = 1) {
  const lim = maxStack(id);
  let room = 0;
  for (let i = 0; i < inv.length; i++) {
    const s = inv[i];
    if (!s) room += lim;
    else if (s.id === id) room += lim - s.count;
    if (room >= count) return true;
  }
  return false;
}

export function consumeItems(inv, ingredients) {
  for (const ing of ingredients) {
    if (countItem(inv, ing.id) < ing.count) return false;
  }
  for (const ing of ingredients) {
    let need = ing.count;
    for (let i = 0; i < inv.length && need > 0; i++) {
      const s = inv[i];
      if (s && matchesIngredient(s.id, ing.id)) {
        const take = Math.min(s.count, need);
        s.count -= take;
        need -= take;
        if (s.count <= 0) inv[i] = null;
      }
    }
  }
  return true;
}

export function consumeSlot(inv, idx, count = 1) {
  const s = inv[idx];
  if (!s || s.count < count) return false;
  s.count -= count;
  if (s.count <= 0) inv[idx] = null;
  return true;
}

export function swapSlots(inv, a, b) {
  if (a === b || a < 0 || b < 0 || a >= inv.length || b >= inv.length) return;
  const sa = inv[a], sb = inv[b];
  if (sa && sb && sa.id === sb.id) {
    const lim = maxStack(sa.id);
    const move = Math.min(lim - sb.count, sa.count);
    if (move > 0) {
      sb.count += move;
      sa.count -= move;
      if (sa.count <= 0) inv[a] = null;
      return;
    }
  }
  inv[a] = sb;
  inv[b] = sa;
}

// Helper to build tool recipes cleanly
function toolSet(mat, prefix, pick, axe, shovel) {
  return [
    {
      id: prefix + '_pickaxe', name: prefix + ' Pickaxe', gridSize: 3,
      pattern: [[mat, mat, mat], [0, ITEM_STICK, 0], [0, ITEM_STICK, 0]],
      ingredients: [{ id: mat, count: 3 }, { id: ITEM_STICK, count: 2 }],
      out: { id: pick, count: 1 },
    },
    {
      id: prefix + '_axe', name: prefix + ' Axe', gridSize: 3,
      pattern: [[mat, mat], [mat, ITEM_STICK], [0, ITEM_STICK]],
      ingredients: [{ id: mat, count: 3 }, { id: ITEM_STICK, count: 2 }],
      out: { id: axe, count: 1 },
    },
    {
      id: prefix + '_shovel', name: prefix + ' Shovel', gridSize: 3,
      pattern: [[mat], [ITEM_STICK], [ITEM_STICK]],
      ingredients: [{ id: mat, count: 1 }, { id: ITEM_STICK, count: 2 }],
      out: { id: shovel, count: 1 },
    },
  ];
}

export const RECIPES = [
  {
    id: 'planks', name: 'Oak Planks', gridSize: 2,
    pattern: [[ANY_LOG]],
    ingredients: [{ id: ANY_LOG, count: 1 }],
    out: { id: PLANKS, count: 4 },
  },
  {
    id: 'sticks', name: 'Sticks', gridSize: 2,
    pattern: [[PLANKS], [PLANKS]],
    ingredients: [{ id: PLANKS, count: 2 }],
    out: { id: ITEM_STICK, count: 4 },
  },
  {
    id: 'crafting_table', name: 'Crafting Table', gridSize: 2,
    pattern: [[PLANKS, PLANKS], [PLANKS, PLANKS]],
    ingredients: [{ id: PLANKS, count: 4 }],
    out: { id: CRAFTING_TABLE, count: 1 },
  },
  {
    id: 'torches', name: 'Torches', gridSize: 2,
    pattern: [[ITEM_COAL], [ITEM_STICK]],
    ingredients: [{ id: ITEM_COAL, count: 1 }, { id: ITEM_STICK, count: 1 }],
    out: { id: TORCH, count: 4 },
  },
  ...toolSet(PLANKS, 'Wooden', WOOD_PICKAXE, WOOD_AXE, WOOD_SHOVEL),
  ...toolSet(COBBLE, 'Stone', STONE_PICKAXE, STONE_AXE, STONE_SHOVEL),
  ...toolSet(ITEM_IRON_INGOT, 'Iron', IRON_PICKAXE, IRON_AXE, IRON_SHOVEL),
  ...toolSet(ITEM_DIAMOND, 'Diamond', DIAMOND_PICKAXE, DIAMOND_AXE, DIAMOND_SHOVEL),
  {
    id: 'furnace', name: 'Furnace', gridSize: 3,
    pattern: [[COBBLE, COBBLE, COBBLE], [COBBLE, 0, COBBLE], [COBBLE, COBBLE, COBBLE]],
    ingredients: [{ id: COBBLE, count: 8 }],
    out: { id: FURNACE, count: 1 },
  },
  {
    id: 'chest', name: 'Chest', gridSize: 3,
    pattern: [[PLANKS, PLANKS, PLANKS], [PLANKS, 0, PLANKS], [PLANKS, PLANKS, PLANKS]],
    ingredients: [{ id: PLANKS, count: 8 }],
    out: { id: CHEST, count: 1 },
  },
  {
    id: 'glowstone', name: 'Glowstone', gridSize: 2,
    pattern: [[TORCH, GLASS], [GLASS, TORCH]],
    ingredients: [{ id: TORCH, count: 2 }, { id: GLASS, count: 2 }],
    out: { id: GLOWSTONE, count: 2 },
  },
];

export function canCraft(inv, recipe, isTable = false) {
  if (!recipe) return false;
  if (recipe.gridSize > (isTable ? 3 : 2)) return false;
  for (const ing of recipe.ingredients) {
    if (countItem(inv, ing.id) < ing.count) return false;
  }
  return canFitItem(inv, recipe.out.id, recipe.out.count);
}

export function quickCraft(inv, recipe, isTable = false) {
  if (!canCraft(inv, recipe, isTable)) return false;
  if (!consumeItems(inv, recipe.ingredients)) return false;
  addItem(inv, recipe.out.id, recipe.out.count);
  return true;
}

/**
 * Match a manual 2x2 or 3x3 crafting grid (flat array of length size*size, values = itemId or 0).
 * Returns the matched recipe or null.
 */
export function matchGrid(grid, size) {
  let minR = size, maxR = -1, minC = size, maxC = -1;
  for (let r = 0; r < size; r++) {
    for (let c = 0; c < size; c++) {
      if (grid[r * size + c]) {
        if (r < minR) minR = r;
        if (r > maxR) maxR = r;
        if (c < minC) minC = c;
        if (c > maxC) maxC = c;
      }
    }
  }
  if (maxR < 0) return null;
  const h = maxR - minR + 1, w = maxC - minC + 1;
  for (const rec of RECIPES) {
    const p = rec.pattern;
    if (p.length !== h || p[0].length !== w) continue;
    let ok = true;
    for (let r = 0; r < h && ok; r++) {
      for (let c = 0; c < w && ok; c++) {
        const cell = grid[(minR + r) * size + (minC + c)] || 0;
        const need = p[r][c];
        if (need === 0) { if (cell !== 0) ok = false; }
        else if (!matchesIngredient(cell, need)) ok = false;
      }
    }
    if (ok) return rec;
  }
  return null;
}

// Furnace smelting recipes
export const SMELT_RECIPES = [
  { id: 'smelt_iron', name: 'Iron Ingot', input: IRON_ORE, out: { id: ITEM_IRON_INGOT, count: 1 } },
  { id: 'smelt_gold', name: 'Gold Ingot', input: GOLD_ORE, out: { id: ITEM_GOLD_INGOT, count: 1 } },
  { id: 'smelt_glass', name: 'Glass', input: SAND, out: { id: GLASS, count: 1 } },
  { id: 'smelt_stone', name: 'Stone', input: COBBLE, out: { id: STONE, count: 1 } },
];

export const FUEL_IDS = [ITEM_COAL, PLANKS, LOG, BIRCH_LOG, SPRUCE_LOG];

export function findFuelId(inv) {
  for (const fid of FUEL_IDS) {
    if (countItem(inv, fid) > 0) return fid;
  }
  return 0;
}

export function canSmelt(inv, smeltRecipe) {
  if (!smeltRecipe) return false;
  if (countItem(inv, smeltRecipe.input) < 1) return false;
  if (!findFuelId(inv)) return false;
  return canFitItem(inv, smeltRecipe.out.id, smeltRecipe.out.count);
}

export function smeltItem(inv, smeltRecipe) {
  if (!canSmelt(inv, smeltRecipe)) return false;
  const fuelId = findFuelId(inv);
  if (!consumeItems(inv, [{ id: smeltRecipe.input, count: 1 }, { id: fuelId, count: 1 }])) return false;
  addItem(inv, smeltRecipe.out.id, smeltRecipe.out.count);
  return true;
}
