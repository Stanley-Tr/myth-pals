import test from 'node:test';
import assert from 'node:assert/strict';

import {
  DEFAULT_SPECIES_LIST,
  createPetCatalog,
} from '../src/domain/pet-catalog.js';
import {
  computeLevel,
  computeProgress,
  computeBadgesP0,
  resolveStage,
  validatePetNames,
  enrichPetView,
} from '../src/domain/scoring.js';

test('Domain/Scoring derives level, progress, badges, and stage from XP', () => {
  const catalog = createPetCatalog(DEFAULT_SPECIES_LIST);
  const dragon = catalog.getSpecies('golden_dragon');

  const cases = [
    { xp: 0, level: 0, progress: 0, badges: 0, stageIndex: 1, asset: 'dragon_01.png' },
    { xp: 9, level: 0, progress: 9, badges: 0, stageIndex: 1, asset: 'dragon_01.png' },
    { xp: 10, level: 1, progress: 0, badges: 5, stageIndex: 2, asset: 'dragon_02.png' },
    { xp: 19, level: 1, progress: 9, badges: 5, stageIndex: 2, asset: 'dragon_02.png' },
    { xp: 20, level: 2, progress: 0, badges: 10, stageIndex: 3, asset: 'dragon_03.png' },
    { xp: 22, level: 2, progress: 2, badges: 10, stageIndex: 3, asset: 'dragon_03.png' },
    { xp: 30, level: 3, progress: 0, badges: 15, stageIndex: 3, asset: 'dragon_03.png' },
    { xp: 32, level: 3, progress: 2, badges: 15, stageIndex: 3, asset: 'dragon_03.png' },
  ];

  for (const c of cases) {
    const level = computeLevel(c.xp);
    const progress = computeProgress(c.xp);
    const badges = computeBadgesP0(c.xp);
    const stage = resolveStage(dragon, level);

    assert.equal(level, c.level, `level for xp=${c.xp}`);
    assert.equal(progress, c.progress, `progress for xp=${c.xp}`);
    assert.equal(badges, c.badges, `badges for xp=${c.xp}`);
    assert.equal(stage.stageNumber, c.stageIndex, `stageNumber for xp=${c.xp}`);
    assert.equal(stage.assetFile, c.asset, `asset for xp=${c.xp}`);
  }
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

test('enrichPetView builds complete view model with stage asset URL', () => {
  const catalog = createPetCatalog();
  const view = enrichPetView(
    {
      id: 'pet-1',
      studentName: '星辰',
      petName: '小白',
      speciesId: 'white_tiger',
      xp: 0,
    },
    catalog,
  );

  assert.deepEqual(view, {
    id: 'pet-1',
    studentName: '星辰',
    petName: '小白',
    speciesId: 'white_tiger',
    speciesName: '白虎',
    xp: 0,
    level: 0,
    progress: 0,
    xpPerLevel: 10,
    badges: 0,
    stageNumber: 1,
    stageAsset: '/assets/pets/tiger_01.png',
  });
});
