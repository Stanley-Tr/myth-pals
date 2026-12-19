import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

import { addScorePets, createPet, startTestServer } from './helpers.js';

test('Ticket #11: 4-tier batch add scoring, detail trimming, per-pet growthLogs snapshots, and validation', async () => {
  const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'myth-pals-t11-'));
  const srv = await startTestServer(tmpDir);

  try {
    const initBody = await (await fetch(`${srv.baseUrl}/api/pets`)).json();
    assert.equal(initBody.tiers.length, 4);
    assert.deepEqual(
      initBody.tiers.map((t) => [t.key, t.title, t.delta]),
      [
        ['achieve', '达成', 1],
        ['initiative', '主动', 3],
        ['challenge', '挑战', 5],
        ['breakthrough', '突破', 8],
      ],
    );
    for (const tier of initBody.tiers) {
      assert.equal(Boolean(tier.criterion), true);
      assert.equal(Boolean(tier.kidPhrase), true);
    }

    const achieveItem = initBody.standardItems.achieve[0];
    const challengeItem = initBody.standardItems.challenge[0];

    const pet1 = await createPet(srv.baseUrl, '林小星', '雪团', 'white_tiger');
    const pet2 = await createPet(srv.baseUrl, '周小暖', '桃桃', 'nine_tailed_fox');

    // Validation: empty selectedIds -> 400
    const emptySel = await addScorePets(srv.baseUrl, [], 'achieve', achieveItem.id);
    assert.equal(emptySel.status, 400);

    // Validation: invalid tier -> 400
    const badTier = await addScorePets(srv.baseUrl, [pet1.id], 'legendary', achieveItem.id);
    assert.equal(badTier.status, 400);

    // Validation: missing standardItemId -> 400
    const missingItem = await addScorePets(srv.baseUrl, [pet1.id], 'achieve', '');
    assert.equal(missingItem.status, 400);

    // Validation: cross-tier standardItemId (achieve item submitted under challenge tier) -> 400
    const crossTier = await addScorePets(srv.baseUrl, [pet1.id], 'challenge', achieveItem.id);
    assert.equal(crossTier.status, 400);

    // Validation: unknown pet id -> 400
    const unknownPet = await addScorePets(srv.baseUrl, ['pet-does-not-exist'], 'achieve', achieveItem.id);
    assert.equal(unknownPet.status, 400);

    // Batch add +5 to both pet1 and pet2 with whitespace detail -> trims detail, creates 2 independent logs
    const batchRes = await addScorePets(
      srv.baseUrl,
      [pet1.id, pet2.id],
      'challenge',
      challengeItem.id,
      '   先分类积木再收好拼图   ',
    );
    assert.equal(batchRes.status, 200);
    assert.equal(batchRes.body.pets[0].xp, 5);
    assert.equal(batchRes.body.pets[1].xp, 5);
    assert.deepEqual(batchRes.body.leveledUpByPetId[pet1.id], []);
    assert.deepEqual(batchRes.body.leveledUpByPetId[pet2.id], []);

    // Second batch add +5 to pet1 only -> 10 XP, level 1, leveledUpSteps: [1]
    const lvlUpRes = await addScorePets(srv.baseUrl, [pet1.id], 'challenge', challengeItem.id, '');
    assert.equal(lvlUpRes.status, 200);
    assert.equal(lvlUpRes.body.pets[0].xp, 10);
    assert.equal(lvlUpRes.body.pets[0].level, 1);
    assert.equal(lvlUpRes.body.pets[0].progress, 0);
    assert.equal(lvlUpRes.body.pets[0].nextLevelSpan, 15);
    assert.deepEqual(lvlUpRes.body.leveledUpByPetId[pet1.id], [1]);

    // Verify disk growthLogs snapshot integrity
    const disk = JSON.parse(await fs.readFile(path.join(tmpDir, 'pets.json'), 'utf8'));
    assert.equal(disk.growthLogs.length, 3);
    assert.equal(disk.growthLogs[0].petId, pet1.id);
    assert.equal(disk.growthLogs[0].detail, '先分类积木再收好拼图');
    assert.equal(disk.growthLogs[0].standardItemId, challengeItem.id);
    assert.equal(disk.growthLogs[0].standardItemLabel, challengeItem.label);
    assert.equal(disk.growthLogs[1].petId, pet2.id);
    assert.equal(disk.growthLogs[2].petId, pet1.id);
    assert.deepEqual(disk.growthLogs[2].leveledUpSteps, [1]);
  } finally {
    await srv.close();
    await fs.rm(tmpDir, { recursive: true, force: true });
  }
});
