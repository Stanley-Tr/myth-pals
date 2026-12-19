import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

import { createAppServer } from '../src/server.js';
import { DEFAULT_SPECIES_LIST, createPetCatalog } from '../src/domain/pet-catalog.js';
import { enrichPetView } from '../src/domain/scoring.js';

async function startTestServer(dataDir, catalog) {
  const app = createAppServer({ dataDir, catalog });
  await new Promise((resolve) => app.server.listen(0, '127.0.0.1', resolve));
  const addr = app.server.address();
  const baseUrl = `http://127.0.0.1:${addr.port}`;
  return {
    baseUrl,
    close: () => new Promise((resolve) => app.server.close(resolve)),
  };
}

async function createPet(baseUrl, studentName, petName, speciesId) {
  const res = await fetch(`${baseUrl}/api/pets`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ studentName, petName, speciesId }),
  });
  assert.equal(res.status, 201);
  return (await res.json()).pet;
}

async function scorePets(baseUrl, selectedIds, delta) {
  const res = await fetch(`${baseUrl}/api/pets/score`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ selectedIds, delta }),
  });
  return { status: res.status, body: await res.json() };
}

test('T06–T14 & T22: batch +1/-1 scoring, level up/down transitions, 1->0 stay, and 10x concurrent +1', async () => {
  const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'myth-pals-t2-'));
  const srv = await startTestServer(tmpDir);

  try {
    const petA = await createPet(srv.baseUrl, '林小星', '雪团', 'white_tiger');
    const petB = await createPet(srv.baseUrl, '周小暖', '桃桃', 'nine_tailed_fox');
    const petC = await createPet(srv.baseUrl, '陈小辰', '金宝', 'golden_dragon');

    // T06: Select A, +1 -> A=1, B=0, C=0
    const r1 = await scorePets(srv.baseUrl, [petA.id], 1);
    assert.equal(r1.status, 200);
    assert.equal(r1.body.pets[0].xp, 1);
    assert.equal(r1.body.pets[1].xp, 0);
    assert.equal(r1.body.pets[2].xp, 0);

    // T14: A from 1 -> 0 stays at 0 XP, 0 level, 0 badges, no confirmation needed
    const rDrop0 = await scorePets(srv.baseUrl, [petA.id], -1);
    assert.equal(rDrop0.status, 200);
    assert.equal(rDrop0.body.status, 'applied');
    assert.equal(rDrop0.body.pets[0].xp, 0);
    assert.equal(rDrop0.body.pets[0].level, 0);
    assert.equal(rDrop0.body.pets[0].badges, 0);

    // T07: Select A and B (not C), +1 -> A=1, B=1, C=0
    const rAB = await scorePets(srv.baseUrl, [petA.id, petB.id], 1);
    assert.equal(rAB.status, 200);
    assert.equal(rAB.body.pets[0].xp, 1);
    assert.equal(rAB.body.pets[1].xp, 1);
    assert.equal(rAB.body.pets[2].xp, 0);

    // T22: 10 rapid concurrent +1 requests for A (currently 1 XP -> should become 11 XP)
    // First bring A to 9 XP with 8 concurrent +1 requests
    await Promise.all(
      Array.from({ length: 8 }, () => scorePets(srv.baseUrl, [petA.id], 1)),
    );
    let currentList = await (await fetch(`${srv.baseUrl}/api/pets`)).json();
    assert.equal(currentList.pets[0].xp, 9);
    assert.equal(currentList.pets[0].level, 0);
    assert.equal(currentList.pets[0].badges, 0);
    assert.equal(currentList.pets[0].stageNumber, 1);
    assert.equal(currentList.pets[0].stageAsset, '/assets/pets/tiger_01.png');

    // T09: 9 -> 10 XP triggers level 1, 5 badges, stage 2
    const r10 = await scorePets(srv.baseUrl, [petA.id], 1);
    assert.equal(r10.body.pets[0].xp, 10);
    assert.equal(r10.body.pets[0].level, 1);
    assert.equal(r10.body.pets[0].progress, 0);
    assert.equal(r10.body.pets[0].badges, 5);
    assert.equal(r10.body.pets[0].stageNumber, 2);
    assert.equal(r10.body.pets[0].stageAsset, '/assets/pets/tiger_02.png');

    // T22 continued: 10 concurrent +1 requests from 10 XP -> 20 XP (T10: level 2, 10 badges, stage 3)
    await Promise.all(
      Array.from({ length: 10 }, () => scorePets(srv.baseUrl, [petA.id], 1)),
    );
    currentList = await (await fetch(`${srv.baseUrl}/api/pets`)).json();
    assert.equal(currentList.pets[0].xp, 20);
    assert.equal(currentList.pets[0].level, 2);
    assert.equal(currentList.pets[0].badges, 10);
    assert.equal(currentList.pets[0].stageNumber, 3);
    assert.equal(currentList.pets[0].stageAsset, '/assets/pets/tiger_03.png');

    // T11: 20 -> 32 XP -> level 3, 15 badges, stage stays 3
    await Promise.all(
      Array.from({ length: 12 }, () => scorePets(srv.baseUrl, [petA.id], 1)),
    );
    currentList = await (await fetch(`${srv.baseUrl}/api/pets`)).json();
    assert.equal(currentList.pets[0].xp, 32);
    assert.equal(currentList.pets[0].level, 3);
    assert.equal(currentList.pets[0].progress, 2);
    assert.equal(currentList.pets[0].badges, 15);
    assert.equal(currentList.pets[0].stageNumber, 3);

    // Bring A back to 20, then T12: 20 -> 19 demotes to level 1, 5 badges, stage 2
    for (let i = 0; i < 12; i += 1) {
      await scorePets(srv.baseUrl, [petA.id], -1);
    }
    const r19 = await scorePets(srv.baseUrl, [petA.id], -1);
    assert.equal(r19.body.pets[0].xp, 19);
    assert.equal(r19.body.pets[0].level, 1);
    assert.equal(r19.body.pets[0].progress, 9);
    assert.equal(r19.body.pets[0].badges, 5);
    assert.equal(r19.body.pets[0].stageNumber, 2);
    assert.equal(r19.body.pets[0].stageAsset, '/assets/pets/tiger_02.png');

    // T13: 10 -> 9 demotes to level 0, 0 badges, stage 1
    for (let i = 0; i < 9; i += 1) {
      await scorePets(srv.baseUrl, [petA.id], -1);
    }
    const r9 = await scorePets(srv.baseUrl, [petA.id], -1);
    assert.equal(r9.body.pets[0].xp, 9);
    assert.equal(r9.body.pets[0].level, 0);
    assert.equal(r9.body.pets[0].badges, 0);
    assert.equal(r9.body.pets[0].stageNumber, 1);
    assert.equal(r9.body.pets[0].stageAsset, '/assets/pets/tiger_01.png');
  } finally {
    await srv.close();
    await fs.rm(tmpDir, { recursive: true, force: true });
  }
});

test('T25: adding minLevel 3 stage to PetCatalog upgrades existing level 3 pets without resetting XP', () => {
  const extendedSpecies = DEFAULT_SPECIES_LIST.map((sp) => {
    if (sp.id !== 'golden_dragon') return sp;
    return {
      ...sp,
      stages: [
        ...sp.stages,
        { stageNumber: 4, minLevel: 3, label: '少年金龙', assetFile: 'dragon_04.png' },
      ],
    };
  });

  const catalog = createPetCatalog(extendedSpecies);
  const view = enrichPetView(
    {
      id: 'pet-lvl3',
      studentName: '陈小辰',
      petName: '金宝',
      speciesId: 'golden_dragon',
      xp: 32,
    },
    catalog,
  );

  assert.equal(view.level, 3);
  assert.equal(view.badges, 15);
  assert.equal(view.stageNumber, 4);
  assert.equal(view.stageAsset, '/assets/pets/dragon_04.png');
});
