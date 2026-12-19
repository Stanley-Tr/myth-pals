import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

import { addScorePets, createPet, deductScorePets, startTestServer } from './helpers.js';

test('Ticket #14: GET /api/pets/:id/logs returns reverse-chronological logs and 4-tier achievement summary', async () => {
  const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'myth-pals-t14-'));
  const srv = await startTestServer(tmpDir);

  try {
    const petA = await createPet(srv.baseUrl, '林小星', '雪团', 'white_tiger');
    const petB = await createPet(srv.baseUrl, '周小暖', '桃桃', 'nine_tailed_fox');

    // Empty logs initially
    const emptyRes = await fetch(`${srv.baseUrl}/api/pets/${petA.id}/logs`);
    assert.equal(emptyRes.status, 200);
    const emptyBody = await emptyRes.json();
    assert.equal(emptyBody.pet.id, petA.id);
    assert.deepEqual(emptyBody.summary, {
      countsByTier: {
        achieve: 0,
        initiative: 0,
        challenge: 0,
        breakthrough: 0,
      },
      totalPositiveCount: 0,
      totalDeductCount: 0,
    });
    assert.deepEqual(emptyBody.logs, []);

    // Missing pet -> 404
    const missingRes = await fetch(`${srv.baseUrl}/api/pets/pet-missing/logs`);
    assert.equal(missingRes.status, 404);

    // Seed mixed add & deduct logs for petA and one for petB
    const initBody = await (await fetch(`${srv.baseUrl}/api/pets`)).json();
    const achieveItem = initBody.standardItems.achieve[0];
    const challengeItem = initBody.standardItems.challenge[0];
    const breakthroughItem = initBody.standardItems.breakthrough[0];

    await addScorePets(srv.baseUrl, [petA.id], 'achieve', achieveItem.id, '语文作业');
    await addScorePets(srv.baseUrl, [petA.id], 'breakthrough', breakthroughItem.id, '独立整理房间');
    await addScorePets(srv.baseUrl, [petB.id], 'achieve', achieveItem.id, '刷牙');
    await addScorePets(srv.baseUrl, [petA.id], 'challenge', challengeItem.id, '数学加练');
    await deductScorePets(srv.baseUrl, [petA.id], -1, '轻微提醒');

    const logsRes = await fetch(`${srv.baseUrl}/api/pets/${petA.id}/logs`);
    assert.equal(logsRes.status, 200);
    const logsBody = await logsRes.json();

    assert.deepEqual(logsBody.summary, {
      countsByTier: {
        achieve: 1,
        initiative: 0,
        challenge: 1,
        breakthrough: 1,
      },
      totalPositiveCount: 3,
      totalDeductCount: 1,
    });

    assert.equal(logsBody.logs.length, 4);
    // Reverse-chronological order: deduct -> challenge (leveledUpSteps: [1]) -> breakthrough -> achieve
    assert.equal(logsBody.logs[0].type, 'deduct');
    assert.equal(logsBody.logs[0].delta, -1);
    assert.equal(logsBody.logs[0].detail, '轻微提醒');

    assert.equal(logsBody.logs[1].type, 'add');
    assert.equal(logsBody.logs[1].tier, 'challenge');
    assert.equal(logsBody.logs[1].delta, 5);
    assert.equal(logsBody.logs[1].standardItemLabel, challengeItem.label);
    assert.equal(logsBody.logs[1].detail, '数学加练');
    assert.deepEqual(logsBody.logs[1].leveledUpSteps, [1]);

    assert.equal(logsBody.logs[2].tier, 'breakthrough');
    assert.equal(logsBody.logs[3].tier, 'achieve');

    // GET /api/pets also includes logSummary on each pet view
    const listBody = await (await fetch(`${srv.baseUrl}/api/pets`)).json();
    assert.deepEqual(listBody.pets[0].logSummary, logsBody.summary);
    assert.equal(listBody.pets[1].logSummary.totalPositiveCount, 1);
  } finally {
    await srv.close();
    await fs.rm(tmpDir, { recursive: true, force: true });
  }
});
