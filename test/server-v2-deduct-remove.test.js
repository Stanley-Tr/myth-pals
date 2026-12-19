import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

import { createPetCatalog } from '../src/domain/pet-catalog.js';
import { createPetRepository } from '../src/storage/pet-repository.js';
import { addScorePets, createPet, deductScorePets, startTestServer } from './helpers.js';

test('Ticket #12: -1/-3/-5 deduct, reject -8, -1 floor & recovery, cross-level demotion, and DELETE /api/pets/:id', async () => {
  const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'myth-pals-t12-'));
  let srv = await startTestServer(tmpDir);

  try {
    const initBody = await (await fetch(`${srv.baseUrl}/api/pets`)).json();
    const initiativeId = initBody.standardItems.initiative[0].id;
    const challengeId = initBody.standardItems.challenge[0].id;
    const breakthroughId = initBody.standardItems.breakthrough[0].id;

    const petA = await createPet(srv.baseUrl, '林小星', '雪团', 'white_tiger');
    const petB = await createPet(srv.baseUrl, '周小暖', '桃桃', 'nine_tailed_fox');

    // Reject -8, 0, +1, -2 on deduct endpoint
    for (const badDelta of [-8, 0, 1, -2]) {
      const badRes = await deductScorePets(srv.baseUrl, [petA.id], badDelta);
      assert.equal(badRes.status, 400, `delta=${badDelta} should be rejected`);
    }

    // Deduct -5 from petA at 0 XP -> clamps to -1, pet remains
    const floorRes = await deductScorePets(srv.baseUrl, [petA.id], -5, '  忘记按约定整理  ');
    assert.equal(floorRes.status, 200);
    assert.equal(floorRes.body.pets.length, 2);
    assert.equal(floorRes.body.pets[0].xp, -1);
    assert.equal(floorRes.body.pets[0].level, 0);
    assert.equal(floorRes.body.pets[0].progress, null);
    assert.equal(floorRes.body.pets[0].badges, 0);
    assert.equal(floorRes.body.pets[0].stageNumber, 1);

    // Recovery: add +3 from -1 -> +2 XP
    const recoverRes = await addScorePets(srv.baseUrl, [petA.id], 'initiative', initiativeId);
    assert.equal(recoverRes.status, 200);
    assert.equal(recoverRes.body.pets[0].xp, 2);
    assert.equal(recoverRes.body.pets[0].level, 0);
    assert.equal(recoverRes.body.pets[0].progress, 2);
    assert.equal(recoverRes.body.pets[0].nextLevelSpan, 10);

    // Bring petB to 13 XP (level 1, 5 badges, stage 2) then deduct -5 -> 8 XP (level 0, 0 badges, stage 1)
    await addScorePets(srv.baseUrl, [petB.id], 'breakthrough', breakthroughId);
    await addScorePets(srv.baseUrl, [petB.id], 'challenge', challengeId);
    const demoteRes = await deductScorePets(srv.baseUrl, [petB.id], -5, '作业拖拉');
    assert.equal(demoteRes.status, 200);
    assert.equal(demoteRes.body.pets[1].xp, 8);
    assert.equal(demoteRes.body.pets[1].level, 0);
    assert.equal(demoteRes.body.pets[1].badges, 0);
    assert.equal(demoteRes.body.pets[1].stageNumber, 1);

    // DELETE unknown pet -> 404
    const delMissing = await fetch(`${srv.baseUrl}/api/pets/pet-missing`, { method: 'DELETE' });
    assert.equal(delMissing.status, 404);

    // DELETE petA -> removes petA, preserves petB
    const delRes = await fetch(`${srv.baseUrl}/api/pets/${petA.id}`, { method: 'DELETE' });
    assert.equal(delRes.status, 200);
    const delBody = await delRes.json();
    assert.equal(delBody.removedPetId, petA.id);
    assert.equal(delBody.pets.length, 1);
    assert.equal(delBody.pets[0].id, petB.id);

    // Restart and verify removal persisted
    await srv.close();
    srv = await startTestServer(tmpDir);
    const afterRestart = await (await fetch(`${srv.baseUrl}/api/pets`)).json();
    assert.equal(afterRestart.pets.length, 1);
    assert.equal(afterRestart.pets[0].id, petB.id);
  } finally {
    await srv.close();
    await fs.rm(tmpDir, { recursive: true, force: true });
  }
});

test('Ticket #12: DELETE /api/pets/:id write-failure rollback preserves disk snapshot', async () => {
  const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'myth-pals-t12-fail-'));
  const catalog = createPetCatalog();
  const realRepo = createPetRepository({ dataDir: tmpDir, catalog });

  let failWrites = false;
  const flakyRepo = {
    filePath: realRepo.filePath,
    readState: () => realRepo.readState(),
    async writeState(state) {
      if (failWrites) {
        throw new Error('模拟磁盘写入失败');
      }
      return realRepo.writeState(state);
    },
  };

  const srv = await startTestServer({ dataDir: tmpDir, catalog, repository: flakyRepo });
  try {
    const pet = await createPet(srv.baseUrl, '林小星', '雪团', 'white_tiger');
    const beforeSnapshot = await fs.readFile(realRepo.filePath, 'utf8');

    failWrites = true;
    const delRes = await fetch(`${srv.baseUrl}/api/pets/${pet.id}`, { method: 'DELETE' });
    assert.equal(delRes.status, 500);
    assert.equal(await fs.readFile(realRepo.filePath, 'utf8'), beforeSnapshot);

    const listBody = await (await fetch(`${srv.baseUrl}/api/pets`)).json();
    assert.equal(listBody.pets.length, 1);
  } finally {
    await srv.close();
    await fs.rm(tmpDir, { recursive: true, force: true });
  }
});
