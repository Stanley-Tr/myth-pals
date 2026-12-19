import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

import { createAppServer } from '../src/server.js';
import { createPetCatalog } from '../src/domain/pet-catalog.js';
import { createPetRepository } from '../src/storage/pet-repository.js';

async function startTestServer(options) {
  const app = createAppServer(options);
  await new Promise((resolve) => app.server.listen(0, '127.0.0.1', resolve));
  const addr = app.server.address();
  const baseUrl = `http://127.0.0.1:${addr.port}`;
  return {
    baseUrl,
    close: () => new Promise((resolve) => app.server.close(resolve)),
  };
}

test('T24 (corrupt protection): preserves corrupt JSON syntax and invalid schemas without silent overwrite', async () => {
  const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'myth-pals-t4-corrupt-'));
  const filePath = path.join(tmpDir, 'pets.json');

  const corruptCases = [
    '{ "schemaVersion": 1, "pets": [ BROKEN JSON',
    JSON.stringify({
      schemaVersion: 1,
      pets: [
        { id: 'p1', studentName: '林小星', petName: '雪团', speciesId: 'white_tiger', xp: -3 },
      ],
    }),
    JSON.stringify({
      schemaVersion: 1,
      pets: [
        { id: 'p1', studentName: '林小星', petName: '雪团', speciesId: 'white_tiger', xp: 1.5 },
      ],
    }),
    JSON.stringify({
      schemaVersion: 1,
      pets: [
        { id: 'p1', studentName: '林小星', petName: '雪团', speciesId: 'unknown_beast', xp: 0 },
      ],
    }),
    JSON.stringify({
      schemaVersion: 1,
      pets: [
        { id: 'dup', studentName: '甲', petName: '雪团', speciesId: 'white_tiger', xp: 0 },
        { id: 'dup', studentName: '乙', petName: '桃桃', speciesId: 'nine_tailed_fox', xp: 0 },
      ],
    }),
  ];

  for (const rawContent of corruptCases) {
    await fs.writeFile(filePath, rawContent, 'utf8');
    const srv = await startTestServer({ dataDir: tmpDir });
    try {
      const getRes = await fetch(`${srv.baseUrl}/api/pets`);
      assert.equal(getRes.status, 500);
      const getBody = await getRes.json();
      assert.equal(getBody.code, 'CORRUPT_DATA');
      assert.equal(getBody.filePath, filePath);

      // Creating a pet must also fail rather than overwriting the corrupt file
      const postRes = await fetch(`${srv.baseUrl}/api/pets`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          studentName: '新同学',
          petName: '新神兽',
          speciesId: 'white_tiger',
        }),
      });
      assert.equal(postRes.status, 500);

      // Original corrupt bytes must remain untouched
      const diskAfter = await fs.readFile(filePath, 'utf8');
      assert.equal(diskAfter, rawContent);
    } finally {
      await srv.close();
    }
  }

  await fs.rm(tmpDir, { recursive: true, force: true });
});

test('T24 (write failure rollback): disk keeps previous valid state when write fails across create, score, rename, erase', async () => {
  const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'myth-pals-t4-writefail-'));
  const catalog = createPetCatalog();
  const realRepo = createPetRepository({ dataDir: tmpDir, catalog });

  let failWrites = false;
  const flakyRepo = {
    filePath: realRepo.filePath,
    readState: () => realRepo.readState(),
    async writeState(state) {
      if (failWrites) {
        throw new Error('模拟磁盘写入失败 (ENOSPC)');
      }
      return realRepo.writeState(state);
    },
  };

  const srv = await startTestServer({ dataDir: tmpDir, catalog, repository: flakyRepo });

  try {
    // Seed 2 pets while writes succeed (one 5 XP, one 0 XP)
    const p1 = (
      await (
        await fetch(`${srv.baseUrl}/api/pets`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ studentName: '林小星', petName: '雪团', speciesId: 'white_tiger' }),
        })
      ).json()
    ).pet;
    const p2 = (
      await (
        await fetch(`${srv.baseUrl}/api/pets`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ studentName: '周小暖', petName: '桃桃', speciesId: 'nine_tailed_fox' }),
        })
      ).json()
    ).pet;

    for (let i = 0; i < 5; i += 1) {
      await fetch(`${srv.baseUrl}/api/pets/score`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ selectedIds: [p1.id], delta: 1 }),
      });
    }

    const validDiskSnapshot = await fs.readFile(realRepo.filePath, 'utf8');

    // Now simulate write failure
    failWrites = true;

    const failCreate = await fetch(`${srv.baseUrl}/api/pets`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ studentName: '陈小辰', petName: '金宝', speciesId: 'golden_dragon' }),
    });
    assert.equal(failCreate.status, 500);
    assert.equal(await fs.readFile(realRepo.filePath, 'utf8'), validDiskSnapshot);

    const failScore = await fetch(`${srv.baseUrl}/api/pets/score`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ selectedIds: [p1.id], delta: 1 }),
    });
    assert.equal(failScore.status, 500);
    assert.equal(await fs.readFile(realRepo.filePath, 'utf8'), validDiskSnapshot);

    const failRename = await fetch(`${srv.baseUrl}/api/pets/${p1.id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ studentName: '改名失败', petName: '新名' }),
    });
    assert.equal(failRename.status, 500);
    assert.equal(await fs.readFile(realRepo.filePath, 'utf8'), validDiskSnapshot);

    const failErase = await fetch(`${srv.baseUrl}/api/pets/score`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ selectedIds: [p2.id], delta: -1, confirmErase: true }),
    });
    assert.equal(failErase.status, 500);
    assert.equal(await fs.readFile(realRepo.filePath, 'utf8'), validDiskSnapshot);

    // State read back via GET still matches the last valid snapshot
    const current = await (await fetch(`${srv.baseUrl}/api/pets`)).json();
    assert.equal(current.pets.length, 2);
    assert.equal(current.pets[0].xp, 5);
    assert.equal(current.pets[1].xp, 0);
  } finally {
    await srv.close();
    await fs.rm(tmpDir, { recursive: true, force: true });
  }
});
