// Node logic checks for Pi Craft.
import assert from 'node:assert/strict';
import {
  AIR, GRASS, DIRT, STONE, WATER, GLASS, LEAVES, BEDROCK, faceVisible, CHUNK_X, WORLD_H,
} from '../src/blocks.js';
import { World, terrainHeight, SAVE_KEY } from '../src/world.js';
import { buildChunkMesh, countFacesForBlock, FACES } from '../src/mesher.js';
import {
  createPlayer, stepPlayer, raycastVoxel, blockIntersectsPlayer, boxCollides, playerIsFinite,
} from '../src/physics.js';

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
  assert.ok(diff > 50, 'different seeds should differ, diff=' + diff);
});

ok('safe surface spawn', () => {
  for (const seed of [1337, 1, 42, 777, 20261224, 555555]) {
    const w = new World(seed);
    const s = w.findSpawn();
    const p = createPlayer(s);
    assert.ok(!boxCollides(w, p), 'spawn collides seed ' + seed);
    const feet = w.getBlock(Math.floor(s.x), Math.floor(s.y), Math.floor(s.z));
    const head = w.getBlock(Math.floor(s.x), Math.floor(s.y + 1), Math.floor(s.z));
    const below = w.getBlock(Math.floor(s.x), Math.floor(s.y) - 1, Math.floor(s.z));
    assert.equal(feet, AIR, 'feet in block seed ' + seed + ' got ' + feet);
    assert.equal(head, AIR);
    assert.notEqual(below, AIR);
    assert.notEqual(below, WATER);
    assert.ok(s.y > 20, 'spawn above sea');
    console.log('  seed', seed, 'spawn', s.x, s.y, s.z, 'below', below);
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

  // Solid next to glass / leaves / water still shows its face.
  for (const nb of [GLASS, LEAVES, WATER, AIR]) {
    const m = new Map(interior);
    m.set('1,5,0', nb);
    assert.equal(countFacesForBlock(mapWorld(m), 0, 5, 0), 1, 'neighbour ' + nb);
  }
  assert.equal(faceVisible(STONE, STONE), false);
  assert.equal(faceVisible(GLASS, GLASS), false);
  assert.equal(faceVisible(WATER, WATER), false);
  assert.equal(faceVisible(LEAVES, AIR), true);
  assert.equal(faceVisible(WATER, GLASS), true);
  assert.equal(faceVisible(GLASS, WATER), true);
  assert.equal(faceVisible(WATER, STONE), false);
  assert.equal(faceVisible(AIR, AIR), false);
});

ok('mesh arrays finite and winding outward', () => {
  const w = new World(1337);
  for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) w.getChunk(dx, dz);
  const mesh = buildChunkMesh((x, y, z) => w.getBlock(x, y, z), 0, 0);
  let faces = 0;
  for (const part of ['opaque', 'cutout', 'water']) {
    const m = mesh[part];
    for (const v of m.vertices) assert.ok(Number.isFinite(v), part + ' has non-finite');
    for (const i of m.indices) assert.ok(i < m.vertexCount);
    faces += m.faces;
  }
  assert.ok(mesh.opaque.faces > 100, 'terrain should have faces');
  console.log('  chunk faces opaque/cutout/water', mesh.opaque.faces, mesh.cutout.faces, mesh.water.faces);

  // Check each defined face's first triangle normal points along the face normal.
  for (const f of FACES) {
    const [a, b, c] = [f.corners[0].p, f.corners[1].p, f.corners[2].p];
    const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
    const v = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
    const n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
    const dot = n[0] * f.n[0] + n[1] * f.n[1] + n[2] * f.n[2];
    assert.ok(dot > 0, 'face winding ' + f.n);
  }

  // Isolated block mesh emits 6 faces.
  const single = buildChunkMesh((x, y, z) => (x === 3 && y === 10 && z === 3 ? STONE : AIR), 0, 0);
  assert.equal(single.opaque.faces, 6);
});

ok('DDA raycast hit and face normal', () => {
  const blocks = new Map();
  blocks.set('5,10,5', STONE);
  const world = { getBlock: (x, y, z) => blocks.get(x + ',' + y + ',' + z) ?? AIR };
  // From -X looking +X
  let hit = raycastVoxel(world, 2.5, 10.5, 5.5, 1, 0, 0, 6);
  assert.ok(hit);
  assert.deepEqual([hit.x, hit.y, hit.z, hit.nx, hit.ny, hit.nz], [5, 10, 5, -1, 0, 0]);
  // From +Z looking -Z
  hit = raycastVoxel(world, 5.5, 10.5, 9.5, 0, 0, -1, 6);
  assert.deepEqual([hit.nx, hit.ny, hit.nz], [0, 0, 1]);
  // From above looking down
  hit = raycastVoxel(world, 5.5, 14.2, 5.5, 0, -1, 0, 6);
  assert.deepEqual([hit.x, hit.y, hit.z, hit.nx, hit.ny, hit.nz], [5, 10, 5, 0, 1, 0]);
  // Too far
  hit = raycastVoxel(world, -2, 10.5, 5.5, 1, 0, 0, 6);
  assert.equal(hit, null);
  // Miss
  hit = raycastVoxel(world, 2.5, 12.5, 5.5, 1, 0, 0, 6);
  assert.equal(hit, null);
});

ok('AABB collision and placement inside player', () => {
  const w = new World(1337);
  const s = w.findSpawn();
  const p = createPlayer(s);
  // Fall / settle
  for (let i = 0; i < 120; i++) stepPlayer(w, p, { forward: 0, strafe: 0 }, 1 / 60);
  assert.ok(playerIsFinite(p));
  assert.ok(!boxCollides(w, p), 'settled inside block');
  assert.ok(p.onGround, 'should be grounded');
  const groundY = p.y;
  // Walk forward for a while; never end inside solid.
  for (let i = 0; i < 600; i++) {
    stepPlayer(w, p, { forward: 1, strafe: 0, sprint: true }, 1 / 60);
    assert.ok(playerIsFinite(p));
    assert.ok(!boxCollides(w, p), 'walked into block at step ' + i + ' pos ' + p.x + ',' + p.y + ',' + p.z);
  }
  // Jump
  p.flying = false;
  const before = p.y;
  stepPlayer(w, p, { forward: 0, strafe: 0, jump: true }, 1 / 60);
  for (let i = 0; i < 10; i++) stepPlayer(w, p, { forward: 0, strafe: 0 }, 1 / 60);
  assert.ok(p.y > before + 0.3, 'jump should rise');
  void groundY;

  // Wall: build a wall in front and walk into it.
  const q = createPlayer(s);
  for (let i = 0; i < 60; i++) stepPlayer(w, q, {}, 1 / 60);
  const wx = Math.floor(q.x), wz = Math.floor(q.z) - 2;
  for (let y = Math.floor(q.y); y <= Math.floor(q.y) + 3; y++) for (let dx = -2; dx <= 2; dx++) w.setBlock(wx + dx, y, wz, STONE, false);
  q.yaw = 0; // looks toward -Z
  for (let i = 0; i < 180; i++) stepPlayer(w, q, { forward: 1, strafe: 0 }, 1 / 60);
  assert.ok(!boxCollides(w, q));
  assert.ok(q.z - 0.3 >= wz + 1 - 1e-3, 'should stop before wall, z=' + q.z + ' wall=' + wz);

  // Cannot place inside self
  const bx = Math.floor(q.x), by = Math.floor(q.y), bz = Math.floor(q.z);
  assert.equal(blockIntersectsPlayer(q, bx, by, bz), true);
  assert.equal(blockIntersectsPlayer(q, bx, by + 1, bz), true);
  assert.equal(blockIntersectsPlayer(q, bx + 3, by, bz), false);
});

ok('delta save/load round-trip and malformed fallback', () => {
  const storage = memStorage();
  const w = new World(2024);
  const s = w.findSpawn();
  const x = Math.floor(s.x) + 2, z = Math.floor(s.z) + 2;
  const y = w.surfaceY(x, z);
  assert.ok(w.setBlock(x, y, z, AIR));
  assert.ok(w.setBlock(x, y + 1, z, GLASS));
  assert.ok(w.setBlock(-3, 30, -7, 15));
  assert.ok(w.saveTo(storage, { player: { x: 1, y: 2, z: 3 } }));
  const w2 = new World(1);
  const parsed = w2.loadFrom(storage);
  assert.ok(parsed);
  assert.equal(w2.seed, 2024);
  assert.equal(w2.getBlock(x, y, z), AIR);
  assert.equal(w2.getBlock(x, y + 1, z), GLASS);
  assert.equal(w2.getBlock(-3, 30, -7), 15);
  assert.equal(w2.deltas.size, w.deltas.size);
  assert.deepEqual(parsed.extra.player, { x: 1, y: 2, z: 3 });

  for (const bad of ['', 'nope', '{}', '[]', '{"v":1}', '{"v":2,"seed":1,"deltas":[]}', '{"v":1,"seed":1,"deltas":[1,2]}', '{"v":1,"seed":1,"deltas":[1,0,1,2]}', '{"v":1,"seed":"x","deltas":[]}', '{"v":1,"seed":1,"deltas":[1,5,1,999]}', null]) {
    assert.equal(World.parseSave(bad), null, 'should reject ' + bad);
  }
  const badStore = memStorage({ [SAVE_KEY]: '{broken' });
  const w3 = new World(5);
  assert.equal(w3.loadFrom(badStore), null);
  assert.equal(w3.seed, 5);
});

ok('chunk index bounds', () => {
  assert.equal(CHUNK_X, 16);
  assert.equal(WORLD_H, 64);
});

console.log('All ' + passed + ' voxel tests passed.');

