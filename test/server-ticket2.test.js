import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

import { DEFAULT_SPECIES_LIST, createPetCatalog } from '../src/domain/pet-catalog.js';
import { enrichPetView } from '../src/domain/scoring.js';
import { addScorePets, createPet, deductScorePets, startTestServer } from './helpers.js';

test('V0.2-A batch add/deduct scoring, 0-10 thresholds, max-level lock, and 10x concurrent +8', async () => {
  const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'myth-pals-t2-'));
  const srv = await startTestServer(tmpDir);

  try {
    const initRes = await (await fetch(`${srv.baseUrl}/api/pets`)).json();
    const achieveId = initRes.standardItems.achieve[0].id;
    const initiativeId = initRes.standardItems.initiative[0].id;
    const challengeId = initRes.standardItems.challenge[0].id;
    const breakthroughId = initRes.standardItems.breakthrough[0].id;

    const petA = await createPet(srv.baseUrl, '林小星', '雪团', 'white_tiger');
    const petB = await createPet(srv.baseUrl, '周小暖', '桃桃', 'nine_tailed_fox');
    const petC = await createPet(srv.baseUrl, '陈小辰', '金宝', 'golden_dragon');

    // 0 + 8 -> 8 XP, level 0, 8/10
    const r8 = await addScorePets(srv.baseUrl, [petA.id], 'breakthrough', breakthroughId, '独立完成整理');
    assert.equal(r8.status, 200);
    assert.equal(r8.body.pets[0].xp, 8);
    assert.equal(r8.body.pets[0].level, 0);
    assert.equal(r8.body.pets[0].progress, 8);
    assert.equal(r8.body.pets[0].nextLevelSpan, 10);
    assert.deepEqual(r8.body.leveledUpByPetId[petA.id], []);

    // 8 + 5 -> 13 XP, level 1, 3/15, leveledUpSteps: [1], stage 2
    const r13 = await addScorePets(srv.baseUrl, [petA.id], 'challenge', challengeId);
    assert.equal(r13.status, 200);
    assert.equal(r13.body.pets[0].xp, 13);
    assert.equal(r13.body.pets[0].level, 1);
    assert.equal(r13.body.pets[0].progress, 3);
    assert.equal(r13.body.pets[0].nextLevelSpan, 15);
    assert.equal(r13.body.pets[0].badges, 5);
    assert.equal(r13.body.pets[0].stageNumber, 2);
    assert.equal(r13.body.pets[0].stageAsset, '/assets/pets/tiger_02.png');
    assert.deepEqual(r13.body.leveledUpByPetId[petA.id], [1]);

    // 13 - 5 -> 8 XP, demotes back to level 0, 0 badges, stage 1
    const rDemote = await deductScorePets(srv.baseUrl, [petA.id], -5, '纠错扣分');
    assert.equal(rDemote.status, 200);
    assert.equal(rDemote.body.pets[0].xp, 8);
    assert.equal(rDemote.body.pets[0].level, 0);
    assert.equal(rDemote.body.pets[0].badges, 0);
    assert.equal(rDemote.body.pets[0].stageNumber, 1);

    // Batch add +3 to A and B (C untouched): A=11 (lvl 1), B=3 (lvl 0), C=0
    const rAB = await addScorePets(srv.baseUrl, [petA.id, petB.id], 'initiative', initiativeId);
    assert.equal(rAB.status, 200);
    assert.equal(rAB.body.pets[0].xp, 11);
    assert.equal(rAB.body.pets[1].xp, 3);
    assert.equal(rAB.body.pets[2].xp, 0);

    // 10 rapid concurrent +8 requests for A (11 + 80 = 91 XP, level 4 since T(4)=70, T(5)=100)
    await Promise.all(
      Array.from({ length: 10 }, () => addScorePets(srv.baseUrl, [petA.id], 'breakthrough', breakthroughId)),
    );
    let currentList = await (await fetch(`${srv.baseUrl}/api/pets`)).json();
    assert.equal(currentList.pets[0].xp, 91);
    assert.equal(currentList.pets[0].level, 4);
    assert.equal(currentList.pets[0].progress, 21);
    assert.equal(currentList.pets[0].nextLevelSpan, 30);
    assert.equal(currentList.pets[0].badges, 20);
    assert.equal(currentList.pets[0].stageNumber, 3);

    // Push A past 325 XP to reach max level 10
    // From 91 XP: 29 * 8 = 232 -> 323 XP, then +1 -> 324, then +1 -> 325
    for (let i = 0; i < 29; i += 1) {
      const res = await addScorePets(srv.baseUrl, [petA.id], 'breakthrough', breakthroughId);
      assert.equal(res.status, 200);
    }
    const r324 = await addScorePets(srv.baseUrl, [petA.id], 'achieve', achieveId);
    assert.equal(r324.body.pets[0].xp, 324);
    assert.equal(r324.body.pets[0].level, 9);
    assert.equal(r324.body.pets[0].progress, 54);
    assert.equal(r324.body.pets[0].nextLevelSpan, 55);
    assert.equal(r324.body.pets[0].isMaxLevel, false);

    const r325 = await addScorePets(srv.baseUrl, [petA.id], 'achieve', achieveId);
    assert.equal(r325.status, 200);
    assert.equal(r325.body.pets[0].xp, 325);
    assert.equal(r325.body.pets[0].level, 10);
    assert.equal(r325.body.pets[0].progress, null);
    assert.equal(r325.body.pets[0].nextLevelSpan, null);
    assert.equal(r325.body.pets[0].isMaxLevel, true);
    assert.equal(r325.body.pets[0].badges, 50);
    assert.equal(Boolean(r325.body.pets[0].maxedAt), true);
    assert.deepEqual(r325.body.leveledUpByPetId[petA.id], [10]);

    // Server refuses further add or deduct on maxed pet A
    const rejectAdd = await addScorePets(srv.baseUrl, [petA.id], 'achieve', achieveId);
    assert.equal(rejectAdd.status, 400);
    const rejectDeduct = await deductScorePets(srv.baseUrl, [petA.id], -1);
    assert.equal(rejectDeduct.status, 400);

    // Check growthLogs were persisted on disk (45 for petA + 1 for petB = 46)
    const diskState = JSON.parse(await fs.readFile(path.join(tmpDir, 'pets.json'), 'utf8'));
    assert.equal(diskState.growthLogs.length, 46);
    assert.equal(diskState.growthLogs.filter((l) => l.petId === petA.id).length, 45);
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
      xp: 48,
      createdAt: '2026-12-19T00:00:00.000Z',
      maxedAt: null,
    },
    catalog,
  );

  assert.equal(view.level, 3);
  assert.equal(view.progress, 3);
  assert.equal(view.nextLevelSpan, 25);
  assert.equal(view.badges, 15);
  assert.equal(view.stageNumber, 4);
  assert.equal(view.stageAsset, '/assets/pets/dragon_04.png');
});
