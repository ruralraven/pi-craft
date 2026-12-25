// Node logic checks for Pi Craft v3.1.
import assert from 'node:assert/strict';
import {
  AIR, GRASS, DIRT, STONE, COBBLE, LOG, BIRCH_LOG, PLANKS, WATER, GLASS, LEAVES, BEDROCK,
  TORCH, GLOWSTONE, IRON_ORE, GOLD_ORE, DIAMOND_ORE, COAL_ORE, SAND,
  TALL_GRASS, POPPY, CRAFTING_TABLE, FURNACE,
  ITEM_STICK, ITEM_COAL, ITEM_IRON_INGOT, ITEM_GOLD_INGOT, ITEM_DIAMOND, ITEM_APPLE,
  BLOCKS, WOOD_PICKAXE, STONE_PICKAXE, IRON_PICKAXE, DIAMOND_PICKAXE,
  MOSSY_COBBLE, PUMPKIN, CORNFLOWER, OXEYE_DAISY, RED_MUSHROOM, BROWN_MUSHROOM, WOOD_AXE, STONE_AXE, IRON_AXE, DIAMOND_AXE, WOOD_SHOVEL, STONE_SHOVEL, IRON_SHOVEL, DIAMOND_SHOVEL,
  faceVisible, CHUNK_X, WORLD_H, getBreakTime, canHarvest, harvestHint, getBlockDrops, getToolMaxDurability, isTool,
} from '../src/blocks.js';
import { World, terrainHeight, SAVE_KEY } from '../src/world.js';
import { buildChunkMesh, countFacesForBlock, FACES } from '../src/mesher.js';
import {
  createPlayer, stepPlayer, raycastVoxel, blockIntersectsPlayer, boxCollides, playerIsFinite, computeFallDamage, cameraForward, cameraRight, applyMouseLook, contactShadowY,
  DIFFICULTIES, normalizeDifficulty, xpToNext, addXp, compassFacing } from '../src/physics.js';
import {
  createInventory, sanitizeInventory, createToolSlot, damageToolSlot, addItem, countItem, RECIPES, SMELT_RECIPES,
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


ok('applyMouseLook moves camera strictly UP / DOWN / RIGHT / LEFT + spike clamp + invertY', () => {
  const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];

  for (const startYaw of [0, 0.7, -1.2, 2.5, Math.PI]) {
    // UP: dy < 0 -> forward.y strictly increases
    const pUp = { yaw: startYaw, pitch: 0.0 };
    const f0 = cameraForward(pUp.yaw, pUp.pitch);
    applyMouseLook(pUp, 0, -40, 0.0024, false);
    const fUp = cameraForward(pUp.yaw, pUp.pitch);
    assert.ok(fUp[1] > f0[1] + 0.05, 'mouse UP must look UP (forward.y increases)');

    // DOWN: dy > 0 -> forward.y strictly decreases
    const pDn = { yaw: startYaw, pitch: 0.0 };
    applyMouseLook(pDn, 0, 40, 0.0024, false);
    const fDn = cameraForward(pDn.yaw, pDn.pitch);
    assert.ok(fDn[1] < f0[1] - 0.05, 'mouse DOWN must look DOWN (forward.y decreases)');

    // RIGHT: dx > 0 -> dot(newForward - oldForward, oldRight) > 0
    const pR = { yaw: startYaw, pitch: 0.1 };
    const oldF = cameraForward(pR.yaw, pR.pitch);
    const oldR = cameraRight(pR.yaw);
    applyMouseLook(pR, 50, 0, 0.0024, false);
    const newFR = cameraForward(pR.yaw, pR.pitch);
    assert.ok(dot(sub(newFR, oldF), oldR) > 0.05, 'mouse RIGHT must turn along +right');

    // LEFT: dx < 0 -> dot(newForward - oldForward, oldRight) < 0
    const pL = { yaw: startYaw, pitch: 0.1 };
    applyMouseLook(pL, -50, 0, 0.0024, false);
    const newFL = cameraForward(pL.yaw, pL.pitch);
    assert.ok(dot(sub(newFL, oldF), oldR) < -0.05, 'mouse LEFT must turn along -right');
  }

  // Spike clamping & invertY
  const pClamp = { yaw: 0, pitch: 0 };
  applyMouseLook(pClamp, 9999, -9999, 0.0024, false);
  assert.ok(Math.abs(pClamp.yaw) <= 160 * 0.0024 + 1e-6, 'dx spikes clamped to +-160');
  assert.ok(Math.abs(pClamp.pitch) <= 160 * 0.0024 + 1e-6, 'dy spikes clamped to +-160');

  const pInv = { yaw: 0, pitch: 0 };
  applyMouseLook(pInv, 0, -40, 0.0024, true);
  assert.ok(pInv.pitch < 0, 'invertY=true flips vertical look');
});

ok('v3 blocks/flora exist, harvest cleanly, generate in world, and contactShadowY finds ground', () => {
  for (const id of [MOSSY_COBBLE, PUMPKIN, CORNFLOWER, OXEYE_DAISY, RED_MUSHROOM, BROWN_MUSHROOM]) {
    assert.ok(BLOCKS[id] && BLOCKS[id].breakable, 'v3 block defined & breakable: ' + id);
    assert.ok(getBlockDrops(id, id === MOSSY_COBBLE ? WOOD_PICKAXE : 0).length >= 1, 'v3 block drops item: ' + id);
  }
  const w = new World(1337);
  let foundNewFlora = 0;
  for (let cz = -2; cz <= 2; cz++) {
    for (let cx = -2; cx <= 2; cx++) {
      const ch = w.getChunk(cx, cz);
      for (let i = 0; i < ch.data.length; i++) {
        const b = ch.data[i];
        if (b >= MOSSY_COBBLE && b <= BROWN_MUSHROOM) foundNewFlora++;
      }
    }
  }
  assert.ok(foundNewFlora > 20, 'world generates new v3 flora/boulders/pumpkins (' + foundNewFlora + ')');

  const sp = w.findSpawn();
  const sy = contactShadowY(w, sp.x, sp.y + 2, sp.z);
  assert.ok(sy !== null && Math.abs(sy - sp.y) <= 1.5, 'contactShadowY finds ground near spawn: ' + sy + ' vs ' + sp.y);
});


ok('v3.1 tool durability: max values 59/131/250/1561, decrement, break at 0, Creative immunity, legacy fill-in', () => {
  assert.equal(getToolMaxDurability(WOOD_PICKAXE), 59);
  assert.equal(getToolMaxDurability(WOOD_AXE), 59);
  assert.equal(getToolMaxDurability(WOOD_SHOVEL), 59);
  assert.equal(getToolMaxDurability(STONE_PICKAXE), 131);
  assert.equal(getToolMaxDurability(STONE_AXE), 131);
  assert.equal(getToolMaxDurability(STONE_SHOVEL), 131);
  assert.equal(getToolMaxDurability(IRON_PICKAXE), 250);
  assert.equal(getToolMaxDurability(IRON_AXE), 250);
  assert.equal(getToolMaxDurability(IRON_SHOVEL), 250);
  assert.equal(getToolMaxDurability(DIAMOND_PICKAXE), 1561);
  assert.equal(getToolMaxDurability(DIAMOND_AXE), 1561);
  assert.equal(getToolMaxDurability(DIAMOND_SHOVEL), 1561);
  assert.equal(isTool(WOOD_PICKAXE), true);
  assert.equal(isTool(LOG), false);

  const inv = createInventory('survival');
  addItem(inv, WOOD_PICKAXE, 1);
  assert.equal(inv[0].durability, 59);

  // Creative never decreases durability
  const creRes = damageToolSlot(inv, 0, 1, 'creative');
  assert.equal(creRes.damaged, false);
  assert.equal(inv[0].durability, 59);

  // Survival decrements and breaks cleanly at 0
  const r1 = damageToolSlot(inv, 0, 1, 'survival');
  assert.equal(r1.damaged, true);
  assert.equal(r1.broke, false);
  assert.equal(r1.remaining, 58);
  assert.equal(inv[0].durability, 58);

  const rBreak = damageToolSlot(inv, 0, 58, 'survival');
  assert.equal(rBreak.damaged, true);
  assert.equal(rBreak.broke, true);
  assert.equal(rBreak.remaining, 0);
  assert.equal(inv[0], null);

  // Legacy v1/v2/v3.0 save without durability fills in full max durability
  const legacyRaw = [{ id: IRON_PICKAXE, count: 1 }, { id: STONE_AXE, count: 1, durability: 42 }, { id: LOG, count: 5 }];
  const san = sanitizeInventory(legacyRaw, 'survival');
  assert.equal(san[0].durability, 250);
  assert.equal(san[1].durability, 42);
  assert.equal(san[2].count, 5);
  assert.equal(san[2].durability, undefined);
});

ok('v3.1 all 4 Difficulties: Peaceful/Easy/Normal/Hard multipliers, caps, night spawns, despawn & bonk', () => {
  assert.equal(DIFFICULTIES.peaceful.hungerMult, 0.0);
  assert.equal(DIFFICULTIES.peaceful.damageMult, 0.5);
  assert.equal(DIFFICULTIES.peaceful.maxNightBalanced, 0);
  assert.equal(DIFFICULTIES.easy.hungerMult, 0.6);
  assert.equal(DIFFICULTIES.easy.damageMult, 0.6);
  assert.equal(DIFFICULTIES.easy.maxNightBalanced, 3);
  assert.equal(DIFFICULTIES.easy.maxNightLite, 2);
  assert.equal(DIFFICULTIES.normal.hungerMult, 1.0);
  assert.equal(DIFFICULTIES.normal.damageMult, 1.0);
  assert.equal(DIFFICULTIES.normal.maxNightBalanced, 5);
  assert.equal(DIFFICULTIES.normal.maxNightLite, 3);
  assert.equal(DIFFICULTIES.hard.hungerMult, 1.4);
  assert.equal(DIFFICULTIES.hard.damageMult, 1.5);
  assert.equal(DIFFICULTIES.hard.maxNightBalanced, 7);
  assert.equal(DIFFICULTIES.hard.maxNightLite, 4);
  assert.equal(normalizeDifficulty('bogus'), 'normal');
  assert.equal(normalizeDifficulty('hard'), 'hard');

  const w = new World(1337);
  for (let cz = -2; cz <= 2; cz++) for (let cx = -2; cx <= 2; cx++) w.getChunk(cx, cz);
  const sp = w.findSpawn();
  const p = createPlayer(sp);
  const em = new EntityManager();

  // Deterministic RNG
  let s = 42;
  const rng = () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };

  // Peaceful spawns 0 night mobs even at night (daylight = 0.24)
  em.ensureNightMobs(w, p, DIFFICULTIES.peaceful, false, 0.24, rng);
  assert.equal(em.nightMobs.length, 0);

  // Easy spawns up to 3 on Balanced, 2 on Pi Lite
  em.ensureNightMobs(w, p, DIFFICULTIES.easy, false, 0.24, rng);
  assert.ok(em.nightMobs.length > 0 && em.nightMobs.length <= 3);
  em.ensureNightMobs(w, p, DIFFICULTIES.easy, true, 0.24, rng);
  assert.ok(em.nightMobs.length <= 2);

  // Normal spawns up to 5 on Balanced
  em.ensureNightMobs(w, p, DIFFICULTIES.normal, false, 0.24, rng);
  assert.ok(em.nightMobs.length >= 3 && em.nightMobs.length <= 5);

  // Switching to Peaceful immediately despawns all night mobs and returns them for sparkles
  const cleared = em.ensureNightMobs(w, p, DIFFICULTIES.peaceful, false, 0.24, rng);
  assert.ok(cleared.length >= 3);
  assert.equal(em.nightMobs.length, 0);

  // Bonk a Green Slime with Iron Axe -> pops in 2 hits, drops loot + XP
  const slime = em.spawnNightMob(p.x + 2, p.y, p.z, 'slime', rng);
  const b1 = em.bonkNightMob(slime, p, IRON_AXE, rng);
  assert.equal(b1.popped, false);
  const b2 = em.bonkNightMob(slime, p, IRON_AXE, rng);
  assert.equal(b2.popped, true);
  assert.ok(b2.drops.length >= 1);
  assert.equal(b2.xp, 3);
  assert.equal(em.nightMobs.length, 0);

  // Sunrise dissolves remaining night mobs
  em.spawnNightMob(p.x + 3, p.y, p.z, 'purple_cube', rng);
  const sunCleared = em.ensureNightMobs(w, p, DIFFICULTIES.hard, false, 0.85, rng);
  assert.equal(sunCleared.length, 1);
  assert.equal(em.nightMobs.length, 0);
});

ok('v3.1 XP accumulation, level-up curve (7 + level*4), and save persistence', () => {
  assert.equal(xpToNext(0), 7);
  assert.equal(xpToNext(1), 11);
  assert.equal(xpToNext(2), 15);

  const st = { xp: 0, level: 0 };
  const r1 = addXp(st, 5);
  assert.equal(r1.leveledUp, 0);
  assert.equal(st.level, 0);
  assert.equal(st.xp, 5);

  const r2 = addXp(st, 15); // 20 total -> -7 (Lv 1, 13 left) -> -11 (Lv 2, 2 left)
  assert.equal(r2.leveledUp, 2);
  assert.equal(st.level, 2);
  assert.equal(st.xp, 2);

  // Persistence round-trip via World.saveTo / loadFrom
  const store = memStorage();
  const w1 = new World(1337);
  assert.ok(w1.saveTo(store, { mode: 'survival', difficulty: 'hard', player: { x: 1, y: 25, z: 3, xp: st.xp, level: st.level } }));
  const w2 = new World(1);
  const parsed = w2.loadFrom(store);
  assert.equal(parsed.extra.difficulty, 'hard');
  assert.equal(parsed.extra.player.level, 2);
  assert.equal(parsed.extra.player.xp, 2);
});

ok('v3.1 compassFacing (N/E/S/W) matches cameraForward and mouse look turns', () => {
  assert.equal(compassFacing(0), 'N');
  assert.equal(compassFacing(-Math.PI / 2), 'E');
  assert.equal(compassFacing(Math.PI), 'S');
  assert.equal(compassFacing(-Math.PI), 'S');
  assert.equal(compassFacing(Math.PI / 2), 'W');

  // Turning right from N with applyMouseLook should move toward E
  const p = { yaw: 0, pitch: 0 };
  for (let i = 0; i < 10; i++) applyMouseLook(p, 65, 0, 0.0024, false); // ~1.56 rad right
  assert.equal(compassFacing(p.yaw), 'E');
});

console.log('All ' + passed + ' voxel tests passed.');
