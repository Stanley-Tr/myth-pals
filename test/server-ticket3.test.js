import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

import { createAppServer } from '../src/server.js';

async function startTestServer(dataDir) {
  const app = createAppServer({ dataDir });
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
  return (await res.json()).pet;
}

async function scorePets(baseUrl, selectedIds, delta, confirmErase = false) {
  const res = await fetch(`${baseUrl}/api/pets/score`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ selectedIds, delta, confirmErase }),
  });
  return { status: res.status, body: await res.json() };
}

test('T15–T18: zero-XP batch erase confirmation flow and atomic removal', async () => {
  const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'myth-pals-t3-'));
  let srv = await startTestServer(tmpDir);

  try {
    const petA = await createPet(srv.baseUrl, '林小星', '雪团', 'white_tiger'); // 0 XP
    const petB = await createPet(srv.baseUrl, '周小暖', '桃桃', 'nine_tailed_fox'); // will be 8 XP
    const petC = await createPet(srv.baseUrl, '陈小辰', '金宝', 'golden_dragon'); // 0 XP
    const petD = await createPet(srv.baseUrl, '赵小乐', '小虎', 'white_tiger'); // 0 XP (unselected)

    // Bring B to 8 XP
    for (let i = 0; i < 8; i += 1) {
      await scorePets(srv.baseUrl, [petB.id], 1);
    }

    // T15 & T17: Selecting A (0 XP) and B (8 XP), deducting 1 without confirmErase -> needs_confirm, nothing mutated
    const pendingRes = await scorePets(srv.baseUrl, [petA.id, petB.id], -1, false);
    assert.equal(pendingRes.status, 200);
    assert.equal(pendingRes.body.status, 'needs_confirm');
    assert.equal(pendingRes.body.zeroEraseTargets.length, 1);
    assert.equal(pendingRes.body.zeroEraseTargets[0].id, petA.id);
    assert.equal(pendingRes.body.pets[0].xp, 0);
    assert.equal(pendingRes.body.pets[1].xp, 8);

    // T18: Confirming erase removes A and C (multiple 0-XP targets), deducts 1 from B (8 -> 7), leaves D untouched
    const confirmRes = await scorePets(
      srv.baseUrl,
      [petA.id, petB.id, petC.id],
      -1,
      true,
    );
    assert.equal(confirmRes.status, 200);
    assert.equal(confirmRes.body.status, 'applied');
    assert.deepEqual(confirmRes.body.removedIds.sort(), [petA.id, petC.id].sort());
    assert.equal(confirmRes.body.pets.length, 2);
    assert.equal(confirmRes.body.pets[0].id, petB.id);
    assert.equal(confirmRes.body.pets[0].xp, 7);
    assert.equal(confirmRes.body.pets[1].id, petD.id);
    assert.equal(confirmRes.body.pets[1].xp, 0);

    // T16: Restart server and verify erased pets do not reappear
    await srv.close();
    srv = await startTestServer(tmpDir);
    const afterRestart = await (await fetch(`${srv.baseUrl}/api/pets`)).json();
    assert.equal(afterRestart.pets.length, 2);
    assert.equal(afterRestart.pets[0].id, petB.id);
    assert.equal(afterRestart.pets[0].xp, 7);
  } finally {
    await srv.close();
    await fs.rm(tmpDir, { recursive: true, force: true });
  }
});

test('T19 & T20: rename pet updates only names, validates blanks, preserves XP/species/order', async () => {
  const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'myth-pals-t3-rename-'));
  const srv = await startTestServer(tmpDir);

  try {
    const pet1 = await createPet(srv.baseUrl, '林小星', '雪团', 'white_tiger');
    const pet2 = await createPet(srv.baseUrl, '周小暖', '桃桃', 'nine_tailed_fox');

    // Give pet1 12 XP (level 1, 5 badges, stage 2)
    for (let i = 0; i < 12; i += 1) {
      await scorePets(srv.baseUrl, [pet1.id], 1);
    }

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
    assert.equal(okBody.pet.xp, 12);
    assert.equal(okBody.pet.level, 1);
    assert.equal(okBody.pet.badges, 5);
    assert.equal(okBody.pet.speciesId, 'white_tiger');
    assert.equal(okBody.pets[0].id, pet1.id);
    assert.equal(okBody.pets[1].id, pet2.id);
  } finally {
    await srv.close();
    await fs.rm(tmpDir, { recursive: true, force: true });
  }
});
