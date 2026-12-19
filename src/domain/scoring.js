export function computeLevel(xp) {
  if (!Number.isInteger(xp) || xp < 0) {
    throw new RangeError(`经验必须为非负整数，收到: ${xp}`);
  }
  return Math.floor(xp / 10);
}

export function computeProgress(xp) {
  if (!Number.isInteger(xp) || xp < 0) {
    throw new RangeError(`经验必须为非负整数，收到: ${xp}`);
  }
  return xp % 10;
}

export function computeBadgesP0(xp) {
  return computeLevel(xp) * 5;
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
    badges,
    stageNumber: stage.stageNumber,
    stageAsset: `/assets/pets/${stage.assetFile}`,
  };
}
