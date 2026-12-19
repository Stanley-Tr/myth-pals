import crypto from 'node:crypto';
import { resolveStage } from './pet-catalog.js';

export { resolveStage };

export const MAX_LEVEL = 10;
export const MAX_LEVEL_XP = 325;
export const MIN_XP = -1;
export const BADGES_PER_LEVEL_P0 = 5;

export const SCORING_TIERS = [
  {
    key: 'achieve',
    title: '达成',
    delta: 1,
    criterion: '完成家庭约定或符合年龄的日常任务。经提醒后完成也算达成。',
    kidPhrase: '我做到了。',
  },
  {
    key: 'initiative',
    title: '主动',
    delta: 3,
    criterion: '无需提醒就自觉完成，或在约定之外主动多做一步。',
    kidPhrase: '我自己想到，也去做了。',
  },
  {
    key: 'challenge',
    title: '挑战',
    delta: 5,
    criterion: '遇到具体困难或挫折，仍愿意坚持、调整方法，取得可观察的进步。',
    kidPhrase: '遇到困难，我又试了一个办法。',
  },
  {
    key: 'breakthrough',
    title: '突破',
    delta: 8,
    criterion: '跨过个人长期存在的难关，或在特别情境下为家庭作出突出贡献。',
    kidPhrase: '我跨过了一道难关，或给家里帮了大忙。',
  },
];

export const SCORING_TIER_MAP = new Map(SCORING_TIERS.map((tier) => [tier.key, tier]));

export const DEDUCT_DELTAS = [-1, -3, -5];

const DEFAULT_STANDARD_ITEM_SEEDS = [
  { id: 'std-achieve-1', tier: 'achieve', label: '按约定完成作业' },
  { id: 'std-achieve-2', tier: 'achieve', label: '自己刷牙洗漱' },
  { id: 'std-achieve-3', tier: 'achieve', label: '提醒后整理好玩具' },
  { id: 'std-achieve-4', tier: 'achieve', label: '按时上床准备休息' },
  { id: 'std-initiative-1', tier: 'initiative', label: '无需提醒主动完成作业' },
  { id: 'std-initiative-2', tier: 'initiative', label: '玩完主动收好玩具和书本' },
  { id: 'std-initiative-3', tier: 'initiative', label: '主动帮忙摆碗筷或收桌面' },
  { id: 'std-challenge-1', tier: 'challenge', label: '遇到难题愿意多试一种办法' },
  { id: 'std-challenge-2', tier: 'challenge', label: '把混在一起的玩具分类收好' },
  { id: 'std-challenge-3', tier: 'challenge', label: '有情绪时能说出感受并继续完成' },
  { id: 'std-breakthrough-1', tier: 'breakthrough', label: '第一次独立完成以往需要陪着做的事' },
  { id: 'std-breakthrough-2', tier: 'breakthrough', label: '跨过长期畏难的小关口' },
  { id: 'std-breakthrough-3', tier: 'breakthrough', label: '在特别场合为家里帮了大忙' },
];

export function createDefaultStandardItems(now = new Date().toISOString()) {
  return DEFAULT_STANDARD_ITEM_SEEDS.map((seed) => ({
    id: seed.id,
    tier: seed.tier,
    label: seed.label,
    createdAt: now,
  }));
}

function assertValidXp(xp) {
  if (!Number.isInteger(xp) || xp < MIN_XP) {
    throw new RangeError(`经验必须为不小于 ${MIN_XP} 的整数，收到: ${xp}`);
  }
}

export function thresholdForLevel(level) {
  if (!Number.isInteger(level) || level < 0 || level > MAX_LEVEL) {
    throw new RangeError(`等级必须在 0 到 ${MAX_LEVEL} 之间，收到: ${level}`);
  }
  return (5 * level * (level + 3)) / 2;
}

export function nextLevelSpanForLevel(level) {
  if (!Number.isInteger(level) || level < 0 || level > MAX_LEVEL) {
    throw new RangeError(`等级必须在 0 到 ${MAX_LEVEL} 之间，收到: ${level}`);
  }
  if (level >= MAX_LEVEL) {
    return null;
  }
  return 10 + 5 * level;
}

export function computeLevel(xp) {
  assertValidXp(xp);
  if (xp < 0) {
    return 0;
  }
  if (xp >= MAX_LEVEL_XP) {
    return MAX_LEVEL;
  }
  let level = 0;
  for (let candidate = 1; candidate <= MAX_LEVEL; candidate += 1) {
    if (thresholdForLevel(candidate) <= xp) {
      level = candidate;
    } else {
      break;
    }
  }
  return level;
}

export function computeProgress(xp) {
  assertValidXp(xp);
  if (xp < 0 || xp >= MAX_LEVEL_XP) {
    return null;
  }
  const level = computeLevel(xp);
  return xp - thresholdForLevel(level);
}

export function computeBadgesP0(xp) {
  return computeLevel(xp) * BADGES_PER_LEVEL_P0;
}

export function computeLevelUpSteps(xpBefore, xpAfter) {
  const levelBefore = computeLevel(xpBefore);
  const levelAfter = computeLevel(xpAfter);
  if (levelAfter <= levelBefore) {
    return [];
  }
  const steps = [];
  for (let level = levelBefore + 1; level <= levelAfter; level += 1) {
    steps.push(level);
  }
  return steps;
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
  const isMaxLevel = level >= MAX_LEVEL;
  const progress = computeProgress(pet.xp);
  const nextLevelSpan = nextLevelSpanForLevel(level);
  const badges = computeBadgesP0(pet.xp);
  const stage = resolveStage(species, level);

  return {
    id: pet.id,
    studentName: pet.studentName,
    petName: pet.petName,
    speciesId: pet.speciesId,
    speciesName: species.name,
    xp: pet.xp,
    createdAt: pet.createdAt ?? null,
    maxedAt: pet.maxedAt ?? null,
    level,
    progress,
    nextLevelSpan,
    isMaxLevel,
    badges,
    stageNumber: stage.stageNumber,
    stageAsset: `/assets/pets/${stage.assetFile}`,
  };
}

function createValidationError(message) {
  const err = new Error(message);
  err.statusCode = 400;
  return err;
}

function collectSelectablePetSet(pets, selectedIds, actionLabel) {
  if (!Array.isArray(selectedIds) || selectedIds.length === 0) {
    throw createValidationError('请先选择至少一只神兽');
  }
  const uniqueSelectedIds = [...new Set(selectedIds)];
  const petById = new Map(pets.map((pet) => [pet.id, pet]));

  for (const petId of uniqueSelectedIds) {
    const pet = petById.get(petId);
    if (!pet) {
      throw createValidationError(`未找到对应的神兽: ${petId}`);
    }
    if (pet.xp >= MAX_LEVEL_XP) {
      throw createValidationError(`神兽「${pet.petName}」已满级，不能继续${actionLabel}`);
    }
  }
  return new Set(uniqueSelectedIds);
}

function buildGrowthLogEntry({
  petId,
  timestamp,
  type,
  tier = null,
  delta,
  xpBefore,
  xpAfter,
  standardItemId = null,
  standardItemLabel = null,
  detail = '',
  leveledUpSteps = [],
}) {
  return {
    id: `log-${crypto.randomUUID()}`,
    petId,
    timestamp,
    type,
    tier,
    delta,
    appliedDelta: xpAfter - xpBefore,
    standardItemId,
    standardItemLabel,
    detail,
    xpBefore,
    xpAfter,
    levelBefore: computeLevel(xpBefore),
    levelAfter: computeLevel(xpAfter),
    leveledUpSteps,
  };
}

export function applyBatchAddScore(
  pets,
  selectedIds,
  { tier, standardItemId, detail = '', standardItems = [], now = new Date().toISOString() },
) {
  const tierDef = SCORING_TIER_MAP.get(tier);
  if (!tierDef) {
    throw createValidationError(`不支持的加分档位: ${String(tier)}`);
  }
  const standardItem = standardItems.find((item) => item.id === standardItemId);
  if (!standardItem || standardItem.tier !== tier) {
    throw createValidationError('请选择属于当前加分档位的表现标准项');
  }

  const trimmedDetail = typeof detail === 'string' ? detail.trim() : '';
  const selectedSet = collectSelectablePetSet(pets, selectedIds, '加分');
  const leveledUpByPetId = {};
  const logs = [];

  const nextPets = pets.map((pet) => {
    if (!selectedSet.has(pet.id)) {
      return pet;
    }
    const xpBefore = pet.xp;
    const xpAfter = xpBefore + tierDef.delta;
    const leveledUpSteps = computeLevelUpSteps(xpBefore, xpAfter);
    const maxedAt =
      xpAfter >= MAX_LEVEL_XP ? (pet.maxedAt ?? now) : (pet.maxedAt ?? null);

    leveledUpByPetId[pet.id] = leveledUpSteps;
    logs.push(
      buildGrowthLogEntry({
        petId: pet.id,
        timestamp: now,
        type: 'add',
        tier: tierDef.key,
        delta: tierDef.delta,
        xpBefore,
        xpAfter,
        standardItemId: standardItem.id,
        standardItemLabel: standardItem.label,
        detail: trimmedDetail,
        leveledUpSteps,
      }),
    );

    return {
      ...pet,
      xp: xpAfter,
      maxedAt,
    };
  });

  return {
    nextPets,
    logs,
    leveledUpByPetId,
  };
}

export function applyBatchDeductScore(
  pets,
  selectedIds,
  { delta, note = '', now = new Date().toISOString() },
) {
  if (!DEDUCT_DELTAS.includes(delta)) {
    throw createValidationError(`扣分仅允许 -1、-3 或 -5，收到: ${String(delta)}`);
  }

  const trimmedNote = typeof note === 'string' ? note.trim() : '';
  const selectedSet = collectSelectablePetSet(pets, selectedIds, '扣分');
  const logs = [];

  const nextPets = pets.map((pet) => {
    if (!selectedSet.has(pet.id)) {
      return pet;
    }
    const xpBefore = pet.xp;
    const xpAfter = Math.max(MIN_XP, xpBefore + delta);

    logs.push(
      buildGrowthLogEntry({
        petId: pet.id,
        timestamp: now,
        type: 'deduct',
        delta,
        xpBefore,
        xpAfter,
        detail: trimmedNote,
      }),
    );

    return {
      ...pet,
      xp: xpAfter,
    };
  });

  return {
    nextPets,
    logs,
  };
}

export function createStandardItem(
  standardItems,
  { tier, label, now = new Date().toISOString() },
) {
  const normalizedTier = typeof tier === 'string' ? tier.trim() : '';
  const trimmedLabel = typeof label === 'string' ? label.trim() : '';

  if (!SCORING_TIER_MAP.has(normalizedTier)) {
    throw createValidationError('请选择有效的加分档位');
  }
  if (!trimmedLabel) {
    throw createValidationError('请填写表现标准项名称');
  }
  if (
    standardItems.some(
      (item) => item.tier === normalizedTier && item.label === trimmedLabel,
    )
  ) {
    throw createValidationError('当前档位已存在相同的表现标准项');
  }

  const standardItem = {
    id: `std-${crypto.randomUUID()}`,
    tier: normalizedTier,
    label: trimmedLabel,
    createdAt: now,
  };
  return {
    standardItem,
    nextStandardItems: [...standardItems, standardItem],
  };
}

export function renameStandardItem(standardItems, itemId, rawLabel) {
  const trimmedLabel = typeof rawLabel === 'string' ? rawLabel.trim() : '';
  if (!trimmedLabel) {
    throw createValidationError('请填写表现标准项名称');
  }

  const idx = standardItems.findIndex((item) => item.id === itemId);
  if (idx === -1) {
    return null;
  }

  const target = standardItems[idx];
  const duplicate = standardItems.some(
    (item) =>
      item.id !== itemId && item.tier === target.tier && item.label === trimmedLabel,
  );
  if (duplicate) {
    throw createValidationError('当前档位已存在相同的表现标准项');
  }

  const standardItem = { ...target, label: trimmedLabel };
  const nextStandardItems = [...standardItems];
  nextStandardItems[idx] = standardItem;
  return {
    standardItem,
    nextStandardItems,
  };
}

export function deleteStandardItem(standardItems, itemId) {
  const target = standardItems.find((item) => item.id === itemId);
  if (!target) {
    return null;
  }

  const sameTierCount = standardItems.filter((item) => item.tier === target.tier).length;
  if (sameTierCount <= 1) {
    throw createValidationError('每个档位至少保留 1 个表现标准项，不能删除最后一项');
  }

  return {
    removedStandardItemId: itemId,
    nextStandardItems: standardItems.filter((item) => item.id !== itemId),
  };
}

export function summarizePetGrowthLogs(growthLogs, petId) {
  const countsByTier = {};
  for (const tier of SCORING_TIERS) {
    countsByTier[tier.key] = 0;
  }
  let totalPositiveCount = 0;
  let totalDeductCount = 0;

  for (const log of growthLogs) {
    if (log.petId !== petId) continue;
    if (log.type === 'add') {
      totalPositiveCount += 1;
      if (Object.hasOwn(countsByTier, log.tier)) {
        countsByTier[log.tier] += 1;
      }
    } else if (log.type === 'deduct') {
      totalDeductCount += 1;
    }
  }

  return {
    countsByTier,
    totalPositiveCount,
    totalDeductCount,
  };
}

export function listPetGrowthLogs(growthLogs, petId) {
  const indexed = [];
  for (let idx = 0; idx < growthLogs.length; idx += 1) {
    const log = growthLogs[idx];
    if (log.petId === petId) {
      indexed.push({ log, idx });
    }
  }
  indexed.sort((a, b) => {
    const timeDiff = Date.parse(b.log.timestamp) - Date.parse(a.log.timestamp);
    if (!Number.isNaN(timeDiff) && timeDiff !== 0) {
      return timeDiff;
    }
    return b.idx - a.idx;
  });
  return indexed.map((entry) => entry.log);
}
