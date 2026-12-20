import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

import { createPetCatalog } from '../src/domain/pet-catalog.js';
import { createPetRepository } from '../src/storage/pet-repository.js';
import { addScorePets, createPet, startTestServer } from './helpers.js';

test('Ticket #13: standard items CRUD, validation, last-item guard, snapshot protection, and restart persistence', async () => {
  const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'myth-pals-t13-'));
  let srv = await startTestServer(tmpDir);

  try {
    const pet = await createPet(srv.baseUrl, '林小星', '雪团', 'white_tiger');
    const initBody = await (await fetch(`${srv.baseUrl}/api/pets`)).json();
    const firstAchieveCount = initBody.standardItems.achieve.length;

    // 1. Add a new standard item to achieve tier (with whitespace trimming)
    const addRes = await fetch(`${srv.baseUrl}/api/standard-items`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ tier: 'achieve', label: '  按时练字十五分钟  ' }),
    });
    assert.equal(addRes.status, 201);
    const addBody = await addRes.json();
    assert.equal(addBody.standardItem.tier, 'achieve');
    assert.equal(addBody.standardItem.label, '按时练字十五分钟');
    assert.equal(addBody.standardItems.achieve.length, firstAchieveCount + 1);

    // Same label in a DIFFERENT tier is allowed
    const crossTierAdd = await fetch(`${srv.baseUrl}/api/standard-items`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ tier: 'initiative', label: '按时练字十五分钟' }),
    });
    assert.equal(crossTierAdd.status, 201);

    // Reject blank label, duplicate label in same tier, invalid tier
    const blankAdd = await fetch(`${srv.baseUrl}/api/standard-items`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ tier: 'achieve', label: '   ' }),
    });
    assert.equal(blankAdd.status, 400);

    const dupAdd = await fetch(`${srv.baseUrl}/api/standard-items`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ tier: 'achieve', label: '按时练字十五分钟' }),
    });
    assert.equal(dupAdd.status, 400);

    const badTierAdd = await fetch(`${srv.baseUrl}/api/standard-items`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ tier: 'nope', label: '合法名称' }),
    });
    assert.equal(badTierAdd.status, 400);

    // 2. Score using the new item -> snapshot stores '按时练字十五分钟'
    const itemId = addBody.standardItem.id;
    const score1 = await addScorePets(srv.baseUrl, [pet.id], 'achieve', itemId);
    assert.equal(score1.status, 200);

    // 3. Rename the item -> '按时练字二十分钟' (rejects blank & duplicate)
    const blankPatch = await fetch(`${srv.baseUrl}/api/standard-items/${itemId}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ label: '  ' }),
    });
    assert.equal(blankPatch.status, 400);

    const dupPatch = await fetch(`${srv.baseUrl}/api/standard-items/${itemId}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ label: initBody.standardItems.achieve[0].label }),
    });
    assert.equal(dupPatch.status, 400);

    const okPatch = await fetch(`${srv.baseUrl}/api/standard-items/${itemId}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ label: '  按时练字二十分钟  ' }),
    });
    assert.equal(okPatch.status, 200);
    const patchBody = await okPatch.json();
    assert.equal(patchBody.standardItem.label, '按时练字二十分钟');

    // Score again with renamed item -> log 2 gets '按时练字二十分钟'
    const score2 = await addScorePets(srv.baseUrl, [pet.id], 'achieve', itemId);
    assert.equal(score2.status, 200);

    // 4. Delete the custom item, and also delete all except 1 in achieve -> last item is protected
    const delCustom = await fetch(`${srv.baseUrl}/api/standard-items/${itemId}`, {
      method: 'DELETE',
    });
    assert.equal(delCustom.status, 200);

    let afterDel = await (await fetch(`${srv.baseUrl}/api/pets`)).json();
    while (afterDel.standardItems.achieve.length > 1) {
      const target = afterDel.standardItems.achieve[afterDel.standardItems.achieve.length - 1];
      const delRes = await fetch(`${srv.baseUrl}/api/standard-items/${target.id}`, {
        method: 'DELETE',
      });
      assert.equal(delRes.status, 200);
      afterDel = await delRes.json();
    }

    // Attempting to delete the last remaining item in achieve must be rejected (400)
    const lastId = afterDel.standardItems.achieve[0].id;
    const delLast = await fetch(`${srv.baseUrl}/api/standard-items/${lastId}`, {
      method: 'DELETE',
    });
    assert.equal(delLast.status, 400);

    // 5. Verify historical growthLogs snapshots were NEVER mutated by rename or delete
    const disk = JSON.parse(await fs.readFile(path.join(tmpDir, 'pets.json'), 'utf8'));
    assert.equal(disk.growthLogs.length, 2);
    assert.equal(disk.growthLogs[0].standardItemId, itemId);
    assert.equal(disk.growthLogs[0].standardItemLabel, '按时练字十五分钟');
    assert.equal(disk.growthLogs[1].standardItemId, itemId);
    assert.equal(disk.growthLogs[1].standardItemLabel, '按时练字二十分钟');

    // 6. Restart server and verify standardItems persisted cleanly
    await srv.close();
    srv = await startTestServer(tmpDir);
    const restarted = await (await fetch(`${srv.baseUrl}/api/pets`)).json();
    assert.equal(restarted.standardItems.achieve.length, 1);
    assert.equal(restarted.standardItems.achieve[0].id, lastId);
    assert.equal(
      restarted.standardItems.initiative.some((i) => i.label === '按时练字十五分钟'),
      true,
    );
  } finally {
    await srv.close();
    await fs.rm(tmpDir, { recursive: true, force: true });
  }
});

test('Ticket #13: standard items write-failure rollback preserves disk snapshot', async () => {
  const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'myth-pals-t13-fail-'));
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
    // Seed file on disk via one valid creation
    const seedRes = await fetch(`${srv.baseUrl}/api/standard-items`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ tier: 'achieve', label: '初始测试项' }),
    });
    assert.equal(seedRes.status, 201);
    const seedItem = (await seedRes.json()).standardItem;
    const beforeSnapshot = await fs.readFile(realRepo.filePath, 'utf8');

    failWrites = true;
    const failPost = await fetch(`${srv.baseUrl}/api/standard-items`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ tier: 'achieve', label: '写入失败项' }),
    });
    assert.equal(failPost.status, 500);
    assert.equal(await fs.readFile(realRepo.filePath, 'utf8'), beforeSnapshot);

    const failPatch = await fetch(`${srv.baseUrl}/api/standard-items/${seedItem.id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ label: '改名失败' }),
    });
    assert.equal(failPatch.status, 500);
    assert.equal(await fs.readFile(realRepo.filePath, 'utf8'), beforeSnapshot);

    const failDel = await fetch(`${srv.baseUrl}/api/standard-items/${seedItem.id}`, {
      method: 'DELETE',
    });
    assert.equal(failDel.status, 500);
    assert.equal(await fs.readFile(realRepo.filePath, 'utf8'), beforeSnapshot);
  } finally {
    await srv.close();
    await fs.rm(tmpDir, { recursive: true, force: true });
  }
});

test('Server exposes maxLevel/deductDeltas metadata, split ES modules, and handles malformed path IDs without 500', async () => {
  const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'myth-pals-review-fix-'));
  const srv = await startTestServer({ dataDir: tmpDir });
  try {
    const petsRes = await fetch(`${srv.baseUrl}/api/pets`);
    assert.equal(petsRes.status, 200);
    const payload = await petsRes.json();
    assert.equal(payload.maxLevel, 10);
    assert.deepEqual(payload.deductDeltas, [-1, -3, -5]);

    for (const modulePath of ['/app.js', '/modals-pet.js', '/modals-scoring.js', '/modal-growth-logs.js']) {
      const modRes = await fetch(`${srv.baseUrl}${modulePath}`);
      assert.equal(modRes.status, 200, `expected 200 for ${modulePath}`);
      assert.match(modRes.headers.get('content-type') || '', /application\/javascript/);
    }

    for (let stage = 1; stage <= 11; stage += 1) {
      const file = `dragon_${String(stage).padStart(2, '0')}.png`;
      const imgRes = await fetch(`${srv.baseUrl}/assets/pets/${file}`);
      assert.equal(imgRes.status, 200, `expected 200 for ${file}`);
      assert.equal(imgRes.headers.get('content-type'), 'image/png');
    }

    const badPetLogs = await fetch(`${srv.baseUrl}/api/pets/%E0%A4%A/logs`);
    assert.equal(badPetLogs.status, 404);

    const badPetDelete = await fetch(`${srv.baseUrl}/api/pets/%E0%A4%A`, { method: 'DELETE' });
    assert.equal(badPetDelete.status, 404);

    const badItemPatch = await fetch(`${srv.baseUrl}/api/standard-items/%E0%A4%A`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ label: '测试' }),
    });
    assert.equal(badItemPatch.status, 404);
  } finally {
    await srv.close();
    await fs.rm(tmpDir, { recursive: true, force: true });
  }
});
