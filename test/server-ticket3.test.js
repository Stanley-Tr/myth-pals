import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

import { addScorePets, createPet, deductScorePets, startTestServer } from './helpers.js';

test('V0.2-A -1 floor protection: deducting at 0 or -1 clamps at -1 without deleting pets and persists across restart', async () => {
  const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'myth-pals-t3-'));
  let srv = await startTestServer(tmpDir);

  try {
    const petA = await createPet(srv.baseUrl, '林小星', '雪团', 'white_tiger'); // 0 XP
    const petB = await createPet(srv.baseUrl, '周小暖', '桃桃', 'nine_tailed_fox'); // will be 8 XP

    const initBody = await (await fetch(`${srv.baseUrl}/api/pets`)).json();
    await addScorePets(srv.baseUrl, [petB.id], 'breakthrough', initBody.standardItems.breakthrough[0].id);

    // Deduct -3 from both A (0 -> -1) and B (8 -> 5); neither is deleted
    const r1 = await deductScorePets(srv.baseUrl, [petA.id, petB.id], -3, '未按时整理');
    assert.equal(r1.status, 200);
    assert.equal(r1.body.pets.length, 2);
    assert.equal(r1.body.pets[0].xp, -1);
    assert.equal(r1.body.pets[0].level, 0);
    assert.equal(r1.body.pets[0].progress, null);
    assert.equal(r1.body.pets[0].nextLevelSpan, 10);
    assert.equal(r1.body.pets[0].badges, 0);
    assert.equal(r1.body.pets[1].xp, 5);

    // Restart server and verify -1 XP pet persists cleanly
    await srv.close();
    srv = await startTestServer(tmpDir);
    const afterRestart = await (await fetch(`${srv.baseUrl}/api/pets`)).json();
    assert.equal(afterRestart.pets.length, 2);
    assert.equal(afterRestart.pets[0].xp, -1);
    assert.equal(afterRestart.pets[1].xp, 5);
  } finally {
    await srv.close();
    await fs.rm(tmpDir, { recursive: true, force: true });
  }
});

test('T19 & T20: rename pet updates only names, validates blanks, preserves XP/species/order/logs', async () => {
  const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'myth-pals-t3-rename-'));
  const srv = await startTestServer(tmpDir);

  try {
    const pet1 = await createPet(srv.baseUrl, '林小星', '雪团', 'white_tiger');
    const pet2 = await createPet(srv.baseUrl, '周小暖', '桃桃', 'nine_tailed_fox');

    const initBody = await (await fetch(`${srv.baseUrl}/api/pets`)).json();
    const challengeId = initBody.standardItems.challenge[0].id;
    const breakthroughId = initBody.standardItems.breakthrough[0].id;
    // Give pet1 13 XP (level 1, progress 3/15, 5 badges, stage 2)
    await addScorePets(srv.baseUrl, [pet1.id], 'breakthrough', breakthroughId);
    await addScorePets(srv.baseUrl, [pet1.id], 'challenge', challengeId);

    // Blank validation on rename
    const badRename = await fetch(`${srv.baseUrl}/api/pets/${pet1.id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ studentName: '   ', petName: '新名字' }),
    });
    assert.equal(badRename.status, 400);
    const badBody = await badRename.json();
    assert.equal(Boolean(badBody.errors?.studentName), true);

    // Valid rename with surrounding whitespace
    const okRename = await fetch(`${srv.baseUrl}/api/pets/${pet1.id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ studentName: '  林大星 ', petName: ' 白风  ' }),
    });
    assert.equal(okRename.status, 200);
    const okBody = await okRename.json();
    assert.equal(okBody.pet.studentName, '林大星');
    assert.equal(okBody.pet.petName, '白风');
    assert.equal(okBody.pet.xp, 13);
    assert.equal(okBody.pet.level, 1);
    assert.equal(okBody.pet.progress, 3);
    assert.equal(okBody.pet.nextLevelSpan, 15);
    assert.equal(okBody.pet.badges, 5);
    assert.equal(okBody.pet.speciesId, 'white_tiger');
    assert.equal(okBody.pets[0].id, pet1.id);
    assert.equal(okBody.pets[1].id, pet2.id);

    const rawJson = JSON.parse(await fs.readFile(path.join(tmpDir, 'pets.json'), 'utf8'));
    assert.equal(rawJson.growthLogs.length, 2);
  } finally {
    await srv.close();
    await fs.rm(tmpDir, { recursive: true, force: true });
  }
});
