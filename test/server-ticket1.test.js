import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

import { startTestServer } from './helpers.js';

test('T01, T02, T03, T04, T21: empty state, create pets, independent duplicates, validation, and restart persistence', async () => {
  const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'myth-pals-t1-'));
  let srv = await startTestServer(tmpDir);

  try {
    // T01: Initial GET /api/pets when data/pets.json does not exist returns empty pets + default standardItems & tiers
    const emptyRes = await fetch(`${srv.baseUrl}/api/pets`);
    assert.equal(emptyRes.status, 200);
    const emptyBody = await emptyRes.json();
    assert.equal(emptyBody.schemaVersion, 2);
    assert.deepEqual(emptyBody.pets, []);
    assert.equal(emptyBody.tiers.length, 4);
    assert.equal(emptyBody.standardItems.achieve.length >= 3, true);
    assert.equal(emptyBody.standardItems.initiative.length >= 3, true);
    assert.equal(emptyBody.standardItems.challenge.length >= 3, true);
    assert.equal(emptyBody.standardItems.breakthrough.length >= 3, true);

    // T04: Reject blank / whitespace-only names with 400 and field errors
    const badRes = await fetch(`${srv.baseUrl}/api/pets`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        studentName: '   ',
        petName: '',
        speciesId: 'white_tiger',
      }),
    });
    assert.equal(badRes.status, 400);
    const badBody = await badRes.json();
    assert.equal(Boolean(badBody.errors?.studentName), true);
    assert.equal(Boolean(badBody.errors?.petName), true);

    // T02: Create three fictional students with three different species
    const createInputs = [
      { studentName: '林小星', petName: '雪团', speciesId: 'white_tiger' },
      { studentName: '周小暖', petName: '桃桃', speciesId: 'nine_tailed_fox' },
      { studentName: '陈小辰', petName: '金宝', speciesId: 'golden_dragon' },
    ];
    for (const input of createInputs) {
      const res = await fetch(`${srv.baseUrl}/api/pets`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(input),
      });
      assert.equal(res.status, 201);
      const created = await res.json();
      assert.equal(created.pet.xp, 0);
      assert.equal(created.pet.level, 0);
      assert.equal(created.pet.progress, 0);
      assert.equal(created.pet.nextLevelSpan, 10);
      assert.equal(created.pet.isMaxLevel, false);
      assert.equal(created.pet.badges, 0);
      assert.equal(created.pet.stageNumber, 1);
      assert.equal(created.pet.maxedAt, null);
    }

    // T03: Fourth student chooses white_tiger with duplicate name -> independent record
    const dupRes = await fetch(`${srv.baseUrl}/api/pets`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        studentName: '林小星',
        petName: '雪团',
        speciesId: 'white_tiger',
      }),
    });
    assert.equal(dupRes.status, 201);
    const dupBody = await dupRes.json();

    const listRes = await fetch(`${srv.baseUrl}/api/pets`);
    const listBody = await listRes.json();
    assert.equal(listBody.pets.length, 4);
    assert.notEqual(listBody.pets[0].id, dupBody.pet.id);
    assert.equal(listBody.pets[0].stageAsset, '/assets/pets/tiger_01.png');
    assert.equal(listBody.pets[1].stageAsset, '/assets/pets/fox_01.png');
    assert.equal(listBody.pets[2].stageAsset, '/assets/pets/dragon_01.png');

    // Verify disk JSON adheres strictly to schemaVersion: 2 three-part contract
    const rawJson = JSON.parse(await fs.readFile(path.join(tmpDir, 'pets.json'), 'utf8'));
    assert.equal(rawJson.schemaVersion, 2);
    assert.equal(rawJson.pets.length, 4);
    assert.equal(Array.isArray(rawJson.standardItems), true);
    assert.equal(rawJson.standardItems.length >= 12, true);
    assert.deepEqual(rawJson.growthLogs, []);
    assert.deepEqual(Object.keys(rawJson.pets[0]).sort(), [
      'createdAt',
      'id',
      'maxedAt',
      'petName',
      'speciesId',
      'studentName',
      'xp',
    ]);

    // T21: Restart server and verify records are restored from disk in creation order
    await srv.close();
    srv = await startTestServer(tmpDir);

    const restoredRes = await fetch(`${srv.baseUrl}/api/pets`);
    assert.equal(restoredRes.status, 200);
    const restoredBody = await restoredRes.json();
    assert.equal(restoredBody.pets.length, 4);
    assert.equal(restoredBody.pets[0].studentName, '林小星');
    assert.equal(restoredBody.pets[1].studentName, '周小暖');
    assert.equal(restoredBody.pets[2].studentName, '陈小辰');
    assert.equal(restoredBody.pets[3].id, dupBody.pet.id);

    // Static assets & HTML served cleanly without 404
    const htmlRes = await fetch(`${srv.baseUrl}/`);
    assert.equal(htmlRes.status, 200);
    const pngRes = await fetch(`${srv.baseUrl}/assets/pets/dragon_01.png`);
    assert.equal(pngRes.status, 200);
  } finally {
    await srv.close();
    await fs.rm(tmpDir, { recursive: true, force: true });
  }
});
