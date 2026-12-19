export const XP_PER_LEVEL = 10;
export const BADGES_PER_LEVEL_P0 = 5;

function assertValidXp(xp) {
  if (!Number.isInteger(xp) || xp < 0) {
    throw new RangeError(`经验必须为非负整数，收到: ${xp}`);
  }
}

export function computeLevel(xp) {
  assertValidXp(xp);
  return Math.floor(xp / XP_PER_LEVEL);
}

export function computeProgress(xp) {
  assertValidXp(xp);
  return xp % XP_PER_LEVEL;
}

export function computeBadgesP0(xp) {
  return computeLevel(xp) * BADGES_PER_LEVEL_P0;
}

export function resolveStage(species, level) {
  const eligible = species.stages.filter((stage) => stage.minLevel <= level);
  if (eligible.length === 0) {
    throw new Error(`物种 ${species.id} 缺少等级 ${level} 对应的成长阶段配置`);
  }
  return eligible.reduce((best, current) =>
    current.minLevel >= best.minLevel ? current : best,
  );
}

export function validatePetNames(rawStudentName, rawPetName) {
  const studentName = typeof rawStudentName === 'string' ? rawStudentName.trim() : '';
  const petName = typeof rawPetName === 'string' ? rawPetName.trim() : '';
  const errors = {};

  if (!studentName) {
    errors.studentName = '请填写学生姓名';
  }
  if (!petName) {
    errors.petName = '请填写神兽名称';
  }

  if (Object.keys(errors).length > 0) {
    return { ok: false, errors };
  }

  return { ok: true, studentName, petName, errors: {} };
}

export function enrichPetView(pet, catalog) {
  const species = catalog.getSpecies(pet.speciesId);
  const level = computeLevel(pet.xp);
  const progress = computeProgress(pet.xp);
  const badges = computeBadgesP0(pet.xp);
  const stage = resolveStage(species, level);

  return {
    id: pet.id,
    studentName: pet.studentName,
    petName: pet.petName,
    speciesId: pet.speciesId,
    speciesName: species.name,
    xp: pet.xp,
    level,
    progress,
    xpPerLevel: XP_PER_LEVEL,
    badges,
    stageNumber: stage.stageNumber,
    stageAsset: `/assets/pets/${stage.assetFile}`,
  };
}

export function applyBatchScore(pets, selectedIds, delta, { confirmErase = false } = {}) {
  if (delta !== 1 && delta !== -1) {
    throw new RangeError(`每次计分仅允许 +1 或 -1，收到: ${delta}`);
  }
  if (!Array.isArray(selectedIds) || selectedIds.length === 0) {
    throw new Error('请先选择至少一只神兽');
  }

  const selectedSet = new Set(selectedIds);
  const zeroEraseTargets = pets.filter(
    (pet) => selectedSet.has(pet.id) && pet.xp + delta < 0,
  );

  if (zeroEraseTargets.length > 0 && !confirmErase) {
    return {
      status: 'needs_confirm',
      zeroEraseTargets,
      removedIds: [],
      nextPets: pets,
    };
  }

  const eraseSet = new Set(zeroEraseTargets.map((pet) => pet.id));
  const nextPets = [];

  for (const pet of pets) {
    if (eraseSet.has(pet.id)) {
      continue;
    }
    if (selectedSet.has(pet.id)) {
      nextPets.push({
        ...pet,
        xp: pet.xp + delta,
      });
    } else {
      nextPets.push(pet);
    }
  }

  return {
    status: 'applied',
    zeroEraseTargets,
    removedIds: [...eraseSet],
    nextPets,
  };
}
