import test from 'node:test';
import assert from 'node:assert/strict';

import {
  DEFAULT_SPECIES_LIST,
  STAGE_LEVEL_SLOTS,
  createPetCatalog,
} from '../src/domain/pet-catalog.js';
import {
  BADGES_PER_LEVEL_P0,
  DEDUCT_DELTAS,
  MAX_LEVEL,
  MAX_LEVEL_XP,
  MIN_XP,
  SCORING_TIERS,
  applyBatchAddScore,
  applyBatchDeductScore,
  computeBadgesP0,
  computeLevel,
  computeLevelUpSteps,
  computeProgress,
  createDefaultStandardItems,
  createStandardItem,
  deleteStandardItem,
  enrichPetView,
  nextLevelSpanForLevel,
  renameStandardItem,
  resolveStage,
  thresholdForLevel,
  validatePetNames,
} from '../src/domain/scoring.js';

test('Domain/Scoring thresholdForLevel and nextLevelSpan follow T(L) = 5L(L+3)/2 for 0..10', () => {
  assert.equal(MAX_LEVEL, 10);
  assert.equal(MAX_LEVEL_XP, 325);
  assert.equal(MIN_XP, -1);
  assert.equal(BADGES_PER_LEVEL_P0, 5);

  const expectedThresholds = [0, 10, 25, 45, 70, 100, 135, 175, 220, 270, 325];
  for (let level = 0; level <= 10; level += 1) {
    assert.equal(thresholdForLevel(level), expectedThresholds[level], `T(${level})`);
  }

  for (let level = 0; level < 10; level += 1) {
    assert.equal(nextLevelSpanForLevel(level), 10 + 5 * level, `span(${level})`);
  }
  assert.equal(nextLevelSpanForLevel(10), null);
});

test('Domain/Scoring covers all 7 rule-doc check cases, -1 floor, and maxed state', () => {
  // 7 official check cases from docs/rules/family-scoring-and-leveling.md Section 4
  const docCases = [
    { before: 0, add: 1, after: 1, level: 0, progress: 1, span: 10, isMax: false, steps: [] },
    { before: 0, add: 8, after: 8, level: 0, progress: 8, span: 10, isMax: false, steps: [] },
    { before: 8, add: 5, after: 13, level: 1, progress: 3, span: 15, isMax: false, steps: [1] },
    { before: 22, add: 3, after: 25, level: 2, progress: 0, span: 20, isMax: false, steps: [2] },
    { before: 323, add: 1, after: 324, level: 9, progress: 54, span: 55, isMax: false, steps: [] },
    { before: 324, add: 1, after: 325, level: 10, progress: null, span: null, isMax: true, steps: [10] },
    { before: 320, add: 8, after: 328, level: 10, progress: null, span: null, isMax: true, steps: [10] },
  ];

  for (const c of docCases) {
    const after = c.before + c.add;
    assert.equal(after, c.after);
    assert.equal(computeLevel(after), c.level, `level(${after})`);
    assert.equal(computeProgress(after), c.progress, `progress(${after})`);
    assert.equal(computeBadgesP0(after), c.level * 5, `badges(${after})`);
    assert.deepEqual(
      computeLevelUpSteps(c.before, after),
      c.steps,
      `steps(${c.before}->${after})`,
    );
  }

  // -1 floor state
  assert.equal(computeLevel(-1), 0);
  assert.equal(computeProgress(-1), null);
  assert.equal(computeBadgesP0(-1), 0);

  // Multi-level jump helper
  assert.deepEqual(computeLevelUpSteps(0, 26), [1, 2]);
  assert.deepEqual(computeLevelUpSteps(9, 70), [1, 2, 3, 4]);
  assert.throws(() => computeLevel(-2), RangeError);
});

test('Domain/Scoring exports 4 tiers, default standard items, and batch add/deduct state machines', () => {
  assert.deepEqual(
    SCORING_TIERS.map((t) => [t.key, t.delta]),
    [
      ['achieve', 1],
      ['initiative', 3],
      ['challenge', 5],
      ['breakthrough', 8],
    ],
  );
  assert.deepEqual(DEDUCT_DELTAS, [-1, -3, -5]);

  const defaults = createDefaultStandardItems('2026-12-19T00:00:00.000Z');
  for (const tier of SCORING_TIERS) {
    const items = defaults.filter((item) => item.tier === tier.key);
    assert.equal(items.length >= 3, true, `${tier.key} should have >= 3 default items`);
  }

  const achieveItem = defaults.find((i) => i.tier === 'achieve');
  const challengeItem = defaults.find((i) => i.tier === 'challenge');
  const pet0 = {
    id: 'pet-1',
    studentName: '林小星',
    petName: '雪团',
    speciesId: 'white_tiger',
    xp: 8,
    createdAt: '2026-12-19T00:00:00.000Z',
    maxedAt: null,
  };

  // Add +5 (8 -> 13, crosses level 1)
  const addOutcome = applyBatchAddScore(
    [pet0],
    [pet0.id],
    {
      tier: 'challenge',
      standardItemId: challengeItem.id,
      detail: '用小盒子先分类再收好',
      standardItems: defaults,
      now: '2026-12-19T01:00:00.000Z',
    },
  );
  assert.equal(addOutcome.nextPets[0].xp, 13);
  assert.equal(addOutcome.nextPets[0].maxedAt, null);
  assert.deepEqual(addOutcome.leveledUpByPetId[pet0.id], [1]);
  assert.equal(addOutcome.logs.length, 1);
  assert.equal(addOutcome.logs[0].type, 'add');
  assert.equal(addOutcome.logs[0].tier, 'challenge');
  assert.equal(addOutcome.logs[0].delta, 5);
  assert.equal(addOutcome.logs[0].appliedDelta, 5);
  assert.equal(addOutcome.logs[0].standardItemId, challengeItem.id);
  assert.equal(addOutcome.logs[0].standardItemLabel, challengeItem.label);
  assert.equal(addOutcome.logs[0].detail, '用小盒子先分类再收好');
  assert.equal(addOutcome.logs[0].xpBefore, 8);
  assert.equal(addOutcome.logs[0].xpAfter, 13);
  assert.equal(addOutcome.logs[0].levelBefore, 0);
  assert.equal(addOutcome.logs[0].levelAfter, 1);
  assert.deepEqual(addOutcome.logs[0].leveledUpSteps, [1]);

  // Reject mismatched standardItemId for tier
  assert.throws(
    () =>
      applyBatchAddScore([pet0], [pet0.id], {
        tier: 'challenge',
        standardItemId: achieveItem.id,
        standardItems: defaults,
      }),
    /标准项/,
  );

  // Max out 320 + 8 -> 328 sets maxedAt, and subsequent add/deduct throws
  const nearMaxPet = { ...pet0, xp: 320 };
  const breakthroughItem = defaults.find((i) => i.tier === 'breakthrough');
  const maxOutcome = applyBatchAddScore([nearMaxPet], [nearMaxPet.id], {
    tier: 'breakthrough',
    standardItemId: breakthroughItem.id,
    standardItems: defaults,
    now: '2026-12-19T02:00:00.000Z',
  });
  assert.equal(maxOutcome.nextPets[0].xp, 328);
  assert.equal(maxOutcome.nextPets[0].maxedAt, '2026-12-19T02:00:00.000Z');
  assert.deepEqual(maxOutcome.leveledUpByPetId[nearMaxPet.id], [10]);

  assert.throws(
    () =>
      applyBatchAddScore(maxOutcome.nextPets, [nearMaxPet.id], {
        tier: 'achieve',
        standardItemId: achieveItem.id,
        standardItems: defaults,
      }),
    /满级/,
  );
  assert.throws(
    () =>
      applyBatchDeductScore(maxOutcome.nextPets, [nearMaxPet.id], {
        delta: -1,
      }),
    /满级/,
  );

  // Deduct with -1 floor clamp (0 + -5 -> -1, appliedDelta = -1, pet preserved)
  const zeroPet = { ...pet0, xp: 0 };
  const deductOutcome = applyBatchDeductScore([zeroPet], [zeroPet.id], {
    delta: -5,
    note: '晚睡未按约定休息',
    now: '2026-12-19T03:00:00.000Z',
  });
  assert.equal(deductOutcome.nextPets.length, 1);
  assert.equal(deductOutcome.nextPets[0].xp, -1);
  assert.equal(deductOutcome.logs[0].type, 'deduct');
  assert.equal(deductOutcome.logs[0].tier, null);
  assert.equal(deductOutcome.logs[0].delta, -5);
  assert.equal(deductOutcome.logs[0].appliedDelta, -1);
  assert.equal(deductOutcome.logs[0].standardItemId, null);
  assert.equal(deductOutcome.logs[0].standardItemLabel, null);
  assert.equal(deductOutcome.logs[0].detail, '晚睡未按约定休息');
  assert.equal(deductOutcome.logs[0].xpBefore, 0);
  assert.equal(deductOutcome.logs[0].xpAfter, -1);
});

test('PetCatalog maps all 11 stages for golden_dragon and falls back to stage 3 for 3-stage species until extended', () => {
  assert.deepEqual(STAGE_LEVEL_SLOTS, [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);

  const catalog = createPetCatalog(DEFAULT_SPECIES_LIST);
  const dragonSlots = catalog.getStageSlots('golden_dragon');
  assert.equal(dragonSlots.length, 11);
  for (let level = 0; level <= 10; level += 1) {
    const stageNumber = level + 1;
    assert.equal(dragonSlots[level].level, level);
    assert.equal(dragonSlots[level].stageNumber, stageNumber);
    assert.equal(
      dragonSlots[level].assetFile,
      `dragon_${String(stageNumber).padStart(2, '0')}.png`,
    );
  }

  const tigerSlots = catalog.getStageSlots('white_tiger');
  assert.equal(tigerSlots.length, 11);
  assert.equal(tigerSlots[0].assetFile, 'tiger_01.png');
  assert.equal(tigerSlots[1].assetFile, 'tiger_02.png');
  for (let level = 2; level <= 10; level += 1) {
    assert.equal(tigerSlots[level].level, level);
    assert.equal(tigerSlots[level].stageNumber, 3);
    assert.equal(tigerSlots[level].assetFile, 'tiger_03.png');
  }

  // Injecting minLevel: 3..10 stage on a 3-stage species automatically resolves without business code changes
  const extended = DEFAULT_SPECIES_LIST.map((sp) =>
    sp.id !== 'white_tiger'
      ? sp
      : {
          ...sp,
          stages: [
            ...sp.stages,
            { stageNumber: 4, minLevel: 3, label: '少年白虎', assetFile: 'tiger_04.png' },
            { stageNumber: 11, minLevel: 10, label: '满级神虎', assetFile: 'tiger_11.png' },
          ],
        },
  );
  const extCatalog = createPetCatalog(extended);
  const tiger = extCatalog.getSpecies('white_tiger');
  assert.equal(resolveStage(tiger, 3).assetFile, 'tiger_04.png');
  assert.equal(resolveStage(tiger, 9).assetFile, 'tiger_04.png');
  assert.equal(resolveStage(tiger, 10).assetFile, 'tiger_11.png');
});

test('Domain/Scoring validates and trims studentName and petName (T04)', () => {
  const valid = validatePetNames('  林小星  ', '  团团 ');
  assert.equal(valid.ok, true);
  assert.equal(valid.studentName, '林小星');
  assert.equal(valid.petName, '团团');

  const emptyStudent = validatePetNames('   ', '团团');
  assert.equal(emptyStudent.ok, false);
  assert.equal(Boolean(emptyStudent.errors.studentName), true);
  assert.equal(emptyStudent.errors.petName, undefined);

  const bothEmpty = validatePetNames('', '  \t ');
  assert.equal(bothEmpty.ok, false);
  assert.equal(Boolean(bothEmpty.errors.studentName), true);
  assert.equal(Boolean(bothEmpty.errors.petName), true);
});

test('enrichPetView builds complete V0.2 view model for -1, mid-level, and maxed states', () => {
  const catalog = createPetCatalog();

  const negView = enrichPetView(
    {
      id: 'pet-neg',
      studentName: '星辰',
      petName: '小白',
      speciesId: 'white_tiger',
      xp: -1,
      createdAt: '2026-12-19T00:00:00.000Z',
      maxedAt: null,
    },
    catalog,
  );
  assert.equal(negView.level, 0);
  assert.equal(negView.progress, null);
  assert.equal(negView.nextLevelSpan, 10);
  assert.equal(negView.isMaxLevel, false);
  assert.equal(negView.badges, 0);
  assert.equal(negView.stageNumber, 1);
  assert.equal(negView.stageAsset, '/assets/pets/tiger_01.png');

  const midView = enrichPetView(
    {
      id: 'pet-mid',
      studentName: '星辰',
      petName: '小白',
      speciesId: 'white_tiger',
      xp: 13,
      createdAt: '2026-12-19T00:00:00.000Z',
      maxedAt: null,
    },
    catalog,
  );
  assert.equal(midView.level, 1);
  assert.equal(midView.progress, 3);
  assert.equal(midView.nextLevelSpan, 15);
  assert.equal(midView.isMaxLevel, false);
  assert.equal(midView.badges, 5);
  assert.equal(midView.stageNumber, 2);
  assert.equal(midView.stageAsset, '/assets/pets/tiger_02.png');

  const maxView = enrichPetView(
    {
      id: 'pet-max',
      studentName: '星辰',
      petName: '小白',
      speciesId: 'white_tiger',
      xp: 328,
      createdAt: '2026-12-19T00:00:00.000Z',
      maxedAt: '2026-12-19T02:00:00.000Z',
    },
    catalog,
  );
  assert.equal(maxView.level, 10);
  assert.equal(maxView.progress, null);
  assert.equal(maxView.nextLevelSpan, null);
  assert.equal(maxView.isMaxLevel, true);
  assert.equal(maxView.badges, 50);
  assert.equal(maxView.stageNumber, 3);
  assert.equal(maxView.stageAsset, '/assets/pets/tiger_03.png');
});

test('Domain/Scoring enforces standard-item create, rename, and delete invariants', () => {
  const seed = [
    { id: 'std-a1', tier: 'achieve', label: '整理桌面', createdAt: '2026-12-19T00:00:00.000Z' },
    { id: 'std-i1', tier: 'initiative', label: '主动阅读', createdAt: '2026-12-19T00:00:00.000Z' },
  ];

  // Create trims whitespace and allows same label in a different tier
  const created = createStandardItem(seed, {
    tier: 'initiative',
    label: '  整理桌面  ',
    now: '2026-12-19T01:00:00.000Z',
  });
  assert.equal(created.standardItem.label, '整理桌面');
  assert.equal(created.nextStandardItems.length, 3);

  // Rejects duplicate in same tier, blank label, or invalid tier
  assert.throws(
    () => createStandardItem(created.nextStandardItems, { tier: 'initiative', label: '整理桌面' }),
    /已存在相同/,
  );
  assert.throws(
    () => createStandardItem(created.nextStandardItems, { tier: 'achieve', label: '   ' }),
    /请填写表现标准项名称/,
  );
  assert.throws(
    () => createStandardItem(created.nextStandardItems, { tier: 'unknown', label: '测试项' }),
    /有效的加分档位/,
  );

  // Rename trims whitespace, rejects duplicate, returns null for missing ID
  const renamed = renameStandardItem(created.nextStandardItems, created.standardItem.id, ' 主动整理桌面 ');
  assert.equal(renamed.standardItem.label, '主动整理桌面');
  assert.equal(renameStandardItem(created.nextStandardItems, 'missing-id', '新名称'), null);
  assert.throws(
    () => renameStandardItem(renamed.nextStandardItems, created.standardItem.id, '主动阅读'),
    /已存在相同/,
  );

  // Delete removes item when >1 in tier, blocks deleting last item in tier, returns null for missing ID
  const deleted = deleteStandardItem(renamed.nextStandardItems, created.standardItem.id);
  assert.equal(deleted.removedStandardItemId, created.standardItem.id);
  assert.equal(deleted.nextStandardItems.length, 2);
  assert.equal(deleteStandardItem(deleted.nextStandardItems, 'missing-id'), null);
  assert.throws(
    () => deleteStandardItem(deleted.nextStandardItems, 'std-a1'),
    /至少保留 1 个/,
  );
});
