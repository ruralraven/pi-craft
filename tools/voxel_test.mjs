// Node logic checks for Pi Craft v2.0.
import assert from 'node:assert/strict';
import {
  AIR, GRASS, DIRT, STONE, COBBLE, LOG, BIRCH_LOG, PLANKS, WATER, GLASS, LEAVES, BEDROCK,
  TORCH, GLOWSTONE, IRON_ORE, GOLD_ORE, DIAMOND_ORE, COAL_ORE, SAND,
  TALL_GRASS, POPPY, CRAFTING_TABLE, FURNACE,
  ITEM_STICK, ITEM_COAL, ITEM_IRON_INGOT, ITEM_GOLD_INGOT, ITEM_DIAMOND, ITEM_APPLE,
  WOOD_PICKAXE, STONE_PICKAXE, IRON_PICKAXE, DIAMOND_PICKAXE, WOOD_AXE, WOOD_SHOVEL,
  faceVisible, CHUNK_X, WORLD_H, getBreakTime, canHarvest, harvestHint, getBlockDrops,
} from '../src/blocks.js';
import { World, terrainHeight, SAVE_KEY } from '../src/world.js';
import { buildChunkMesh, countFacesForBlock, FACES } from '../src/mesher.js';
import {
  createPlayer, stepPlayer, raycastVoxel, blockIntersectsPlayer, boxCollides, playerIsFinite, computeFallDamage,
} from '../src/physics.js';
import {
  createInventory, addItem, countItem, RECIPES, SMELT_RECIPES,
  canCraft, quickCraft, matchGrid, canSmelt, smeltItem,
} from '../src/inventory.js';
import { EntityManager } from '../src/entities.js';

let passed = 0;
function ok(name, fn) {
  fn();
  passed++;
  console.log('PASS', name);
}

function memStorage(initial = {}) {
  const m = new Map(Object.entries(initial));
  return {
    getItem: (k) => (m.has(k) ? m.get(k) : null),
    setItem: (k, v) => { m.set(k, String(v)); },
    removeItem: (k) => { m.delete(k); },
  };
}

ok('deterministic seeded terrain', () => {
  const a = new World(4242), b = new World(4242), c = new World(99);
  let diff = 0;
  for (let z = -20; z < 20; z++) for (let x = -20; x < 20; x++) {
    assert.equal(terrainHeight(x, z, a.seed), terrainHeight(x, z, b.seed));
    for (let y = 0; y < WORLD_H; y += 3) {
      assert.equal(a.getBlock(x, y, z), b.getBlock(x, y, z));
      if (a.getBlock(x, y, z) !== c.getBlock(x, y, z)) diff++;
    }
    assert.equal(a.getBlock(x, 0, z), BEDROCK);
  }
  assert.ok(diff > 50);
});

ok('safe surface spawn', () => {
  for (const seed of [1337, 1, 42, 777, 20261224, 555555]) {
    const w = new World(seed);
    const s = w.findSpawn();
    const p = createPlayer(s);
    assert.ok(!boxCollides(w, p), 'spawn collides seed ' + seed);
    const below = w.getBlock(Math.floor(s.x), Math.floor(s.y) - 1, Math.floor(s.z));
    assert.notEqual(below, AIR);
    assert.notEqual(below, WATER);
    assert.ok(s.y > 23);
  }
});

function mapWorld(map) {
  return (x, y, z) => map.get(x + ',' + y + ',' + z) ?? AIR;
}

ok('face culling math', () => {
  const iso = new Map([['0,5,0', STONE]]);
  assert.equal(countFacesForBlock(mapWorld(iso), 0, 5, 0), 6);

  const interior = new Map();
  for (let x = -1; x <= 1; x++) for (let y = 4; y <= 6; y++) for (let z = -1; z <= 1; z++) interior.set(x + ',' + y + ',' + z, STONE);
  assert.equal(countFacesForBlock(mapWorld(interior), 0, 5, 0), 0);

  for (const nb of [GLASS, LEAVES, WATER, AIR, TALL_GRASS, POPPY, TORCH]) {
    const m = new Map(interior);
    m.set('1,5,0', nb);
    assert.equal(countFacesForBlock(mapWorld(m), 0, 5, 0), 1, 'neighbour ' + nb);
  }
  assert.equal(faceVisible(STONE, STONE), false);
  assert.equal(faceVisible(GLASS, GLASS), false);
  assert.equal(faceVisible(WATER, WATER), false);
  assert.equal(faceVisible(LEAVES, AIR), true);
  assert.equal(faceVisible(TALL_GRASS, AIR), false); // emitted via cross mesh, not cube faces
});

ok('mesh arrays finite and winding outward', () => {
  const w = new World(1337);
  for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) w.getChunk(dx, dz);
  const mesh = buildChunkMesh((x, y, z) => w.getBlock(x, y, z), 0, 0, w.computeChunkLight(0, 0));
  for (const part of ['opaque', 'cutout', 'water']) {
    const m = mesh[part];
    for (const v of m.vertices) assert.ok(Number.isFinite(v), part + ' non-finite');
    for (const i of m.indices) assert.ok(i < m.vertexCount);
  }
  assert.ok(mesh.opaque.faces > 100);
  for (const f of FACES) {
    const [a, b, c] = [f.corners[0].p, f.corners[1].p, f.corners[2].p];
    const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
    const v = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
    const n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
    assert.ok(n[0] * f.n[0] + n[1] * f.n[1] + n[2] * f.n[2] > 0);
  }
});

ok('DDA raycast hit, face normal, and targetable plants', () => {
  const blocks = new Map([['5,10,5', STONE], ['3,10,5', POPPY]]);
  const world = { getBlock: (x, y, z) => blocks.get(x + ',' + y + ',' + z) ?? AIR };
  let hit = raycastVoxel(world, 1.5, 10.5, 5.5, 1, 0, 0, 6);
  assert.ok(hit);
  assert.equal(hit.id, POPPY);
  assert.deepEqual([hit.x, hit.y, hit.z, hit.nx, hit.ny, hit.nz], [3, 10, 5, -1, 0, 0]);
  blocks.delete('3,10,5');
  hit = raycastVoxel(world, 2.5, 10.5, 5.5, 1, 0, 0, 6);
  assert.deepEqual([hit.x, hit.y, hit.z, hit.nx, hit.ny, hit.nz], [5, 10, 5, -1, 0, 0]);
  hit = raycastVoxel(world, 5.5, 14.2, 5.5, 0, -1, 0, 6);
  assert.deepEqual([hit.x, hit.y, hit.z, hit.nx, hit.ny, hit.nz], [5, 10, 5, 0, 1, 0]);
  assert.equal(raycastVoxel(world, -2, 10.5, 5.5, 1, 0, 0, 6), null);
});

ok('AABB collision, crossed plant non-collision, and fall damage', () => {
  const w = new World(1337);
  const s = w.findSpawn();
  const p = createPlayer(s);
  // Put a poppy and tall grass right where the player stands — should NOT collide!
  w.setBlock(Math.floor(s.x), Math.floor(s.y), Math.floor(s.z), POPPY, false);
  w.setBlock(Math.floor(s.x), Math.floor(s.y) + 1, Math.floor(s.z), TALL_GRASS, false);
  assert.equal(boxCollides(w, p), false, 'crossed plants must be non-solid');

  for (let i = 0; i < 60; i++) stepPlayer(w, p, {}, 1 / 60);
  assert.ok(playerIsFinite(p) && p.onGround);

  // Fall damage curve
  assert.equal(computeFallDamage(2.5), 0);
  assert.equal(computeFallDamage(3.5), 0);
  assert.equal(computeFallDamage(5.2), 2);
  assert.equal(computeFallDamage(10.0), 7);

  // Cannot place solid block inside self
  const bx = Math.floor(p.x), by = Math.floor(p.y), bz = Math.floor(p.z);
  assert.equal(blockIntersectsPlayer(p, bx, by, bz), true);
  assert.equal(blockIntersectsPlayer(p, bx + 3, by, bz), false);
});

ok('empty Survival start and Creative start', () => {
  const surv = createInventory('survival');
  assert.equal(surv.length, 36);
  assert.ok(surv.every((s) => s === null), 'Survival must start completely empty-handed');
  const crea = createInventory('creative');
  assert.ok(crea[0] && crea[0].count === 64);
});

ok('tool-tier mining speed, harvest rules, and friendly hints', () => {
  // Creative instant break
  assert.equal(getBreakTime(STONE, 0, 'creative'), 0);
  // Bare hand breaks wood/dirt/leaves/flowers
  assert.ok(getBreakTime(LOG, 0, 'survival') > 1.5 && getBreakTime(LOG, 0, 'survival') <= 2.5);
  assert.ok(getBreakTime(DIRT, 0, 'survival') < 1.0);
  assert.equal(getBreakTime(POPPY, 0, 'survival'), 0.05);
  // Matching tool speeds up mining
  assert.ok(getBreakTime(STONE, WOOD_PICKAXE, 'survival') < getBreakTime(STONE, 0, 'survival'));
  assert.ok(getBreakTime(STONE, DIAMOND_PICKAXE, 'survival') < getBreakTime(STONE, STONE_PICKAXE, 'survival'));
  assert.ok(getBreakTime(LOG, WOOD_AXE, 'survival') < getBreakTime(LOG, 0, 'survival'));
  assert.ok(getBreakTime(DIRT, WOOD_SHOVEL, 'survival') < getBreakTime(DIRT, 0, 'survival'));
  // Harvest tier rules
  assert.equal(canHarvest(LOG, 0), true);
  assert.equal(canHarvest(STONE, 0), false);
  assert.equal(canHarvest(STONE, WOOD_PICKAXE), true);
  assert.equal(canHarvest(IRON_ORE, WOOD_PICKAXE), false);
  assert.equal(canHarvest(IRON_ORE, STONE_PICKAXE), true);
  assert.equal(canHarvest(DIAMOND_ORE, STONE_PICKAXE), false);
  assert.equal(canHarvest(DIAMOND_ORE, IRON_PICKAXE), true);
  assert.ok(harvestHint(STONE).includes('Wooden Pickaxe'));
  assert.ok(harvestHint(IRON_ORE).includes('Stone Pickaxe'));
  assert.ok(harvestHint(DIAMOND_ORE).includes('Iron Pickaxe'));
  // Drops
  assert.deepEqual(getBlockDrops(STONE, 0), []);
  assert.deepEqual(getBlockDrops(STONE, WOOD_PICKAXE), [{ id: COBBLE, count: 1 }]);
  assert.deepEqual(getBlockDrops(COAL_ORE, WOOD_PICKAXE), [{ id: ITEM_COAL, count: 1 }]);
  assert.deepEqual(getBlockDrops(DIAMOND_ORE, IRON_PICKAXE), [{ id: ITEM_DIAMOND, count: 1 }]);
  assert.deepEqual(getBlockDrops(LEAVES, 0, () => 0.05), [{ id: ITEM_APPLE, count: 1 }]);
});

ok('spinning item drop magnetic pickup into Survival inventory', () => {
  const w = new World(1337);
  const s = w.findSpawn();
  const p = createPlayer(s);
  const inv = createInventory('survival');
  const em = new EntityManager();
  em.spawnDrop(s.x + 1.1, s.y, s.z, LOG, 1, () => 0.5);
  assert.equal(em.drops.length, 1);
  let totalPicked = 0;
  for (let i = 0; i < 90; i++) {
    const picked = em.updateDrops(w, p, inv, 1 / 30);
    for (const pk of picked) totalPicked += pk.count;
  }
  assert.equal(totalPicked, 1);
  assert.equal(em.drops.length, 0);
  assert.equal(countItem(inv, LOG), 1);
});

ok('crafting recipes, manual grid, exact ingredient consumption, and furnace smelting', () => {
  const inv = createInventory('survival');
  const planksRec = RECIPES.find((r) => r.id === 'planks');
  const sticksRec = RECIPES.find((r) => r.id === 'sticks');
  const tableRec = RECIPES.find((r) => r.id === 'crafting_table');
  const woodPickRec = RECIPES.find((r) => r.id === 'Wooden_pickaxe');
  const furnaceRec = RECIPES.find((r) => r.id === 'furnace');

  // Cannot craft without ingredients
  assert.equal(canCraft(inv, planksRec, false), false);
  assert.equal(quickCraft(inv, planksRec, false), false);

  // Gather 2 Birch Logs -> craft 8 Planks -> 4 Sticks + 1 Crafting Table -> Wooden Pickaxe
  addItem(inv, BIRCH_LOG, 2);
  assert.equal(quickCraft(inv, planksRec, false), true);
  assert.equal(quickCraft(inv, planksRec, false), true);
  assert.equal(countItem(inv, BIRCH_LOG), 0);
  assert.equal(countItem(inv, PLANKS), 8);

  assert.equal(quickCraft(inv, tableRec, false), true);
  assert.equal(countItem(inv, CRAFTING_TABLE), 1);
  assert.equal(countItem(inv, PLANKS), 4);

  assert.equal(quickCraft(inv, sticksRec, false), true);
  assert.equal(countItem(inv, ITEM_STICK), 4);
  assert.equal(countItem(inv, PLANKS), 2);

  // Wooden Pickaxe needs 3 planks + 2 sticks AND a 3x3 table
  assert.equal(canCraft(inv, woodPickRec, false), false); // 2x2 rejected
  assert.equal(canCraft(inv, woodPickRec, true), false);  // only 2 planks
  addItem(inv, PLANKS, 1);
  assert.equal(quickCraft(inv, woodPickRec, true), true);
  assert.equal(countItem(inv, WOOD_PICKAXE), 1);
  assert.equal(countItem(inv, PLANKS), 0);
  assert.equal(countItem(inv, ITEM_STICK), 2);

  // Manual 3x3 grid matching
  const grid = [COBBLE, COBBLE, COBBLE, COBBLE, 0, COBBLE, COBBLE, COBBLE, COBBLE];
  assert.equal(matchGrid(grid, 3)?.id, furnaceRec.id);

  // Furnace smelting: Iron Ore + Coal -> Iron Ingot, Sand + Planks -> Glass
  const smeltIron = SMELT_RECIPES.find((r) => r.id === 'smelt_iron');
  assert.equal(canSmelt(inv, smeltIron), false);
  addItem(inv, IRON_ORE, 2);
  addItem(inv, ITEM_COAL, 1);
  assert.equal(smeltItem(inv, smeltIron), true);
  assert.equal(countItem(inv, ITEM_IRON_INGOT), 1);
  assert.equal(countItem(inv, IRON_ORE), 1);
  assert.equal(countItem(inv, ITEM_COAL), 0);
  assert.equal(canSmelt(inv, smeltIron), false); // out of fuel
});

ok('BFS warm block-light propagation for Torch and Glowstone', () => {
  const w = new World(1337);
  for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) w.getChunk(dx, dz);
  assert.equal(w.computeChunkLight(0, 0), null, 'fast-path null when no light sources');
  const sy = w.surfaceY(4, 4);
  w.setBlock(4, sy + 1, 4, TORCH);
  const grid = w.computeChunkLight(0, 0);
  assert.ok(grid instanceof Uint8Array);
  const PW = 18, PD = 18;
  const at = (lx, y, lz) => grid[(y * PD + (lz + 1)) * PW + (lx + 1)];
  assert.equal(at(4, sy + 1, 4), 14);
  assert.equal(at(5, sy + 1, 4), 13);
  assert.equal(at(6, sy + 1, 4), 12);
  assert.ok(at(4, sy + 4, 4) === 11);
});

ok('v1 legacy save migration, v2 round-trip, and malformed fallback', () => {
  // Legacy v1 save migrates cleanly
  const v1Store = memStorage({
    [SAVE_KEY]: JSON.stringify({
      v: 1, seed: 2024, deltas: [2, 30, 2, GLOWSTONE],
      player: { x: 2.5, y: 31, z: 2.5, yaw: 0.5, pitch: -0.1, flying: false },
      time: 0.4,
    }),
  });
  const w1 = new World(1);
  const p1 = w1.loadFrom(v1Store);
  assert.ok(p1);
  assert.equal(p1.version, 1);
  assert.equal(w1.seed, 2024);
  assert.equal(w1.getBlock(2, 30, 2), GLOWSTONE);
  assert.equal(w1.lightSources.get('2,30,2'), 15);

  // v2 round-trip
  const store = memStorage();
  const inv = createInventory('survival');
  addItem(inv, LOG, 5);
  assert.ok(w1.saveTo(store, { mode: 'survival', inv, player: { x: 1, y: 25, z: 3, health: 18, hunger: 16 } }));
  const w2 = new World(9);
  const p2 = w2.loadFrom(store);
  assert.ok(p2 && p2.version === 2);
  assert.equal(p2.extra.mode, 'survival');
  assert.equal(p2.extra.inv[0].id, LOG);
  assert.equal(p2.extra.inv[0].count, 5);

  for (const bad of ['', 'nope', '{}', '{"v":9,"seed":1,"deltas":[]}', '{"v":2,"seed":1,"deltas":[1,0,1,2]}', null]) {
    assert.equal(World.parseSave(bad), null);
  }
});

console.log('All ' + passed + ' voxel tests passed.');
