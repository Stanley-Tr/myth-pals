import fs from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';

import {
  DEDUCT_DELTAS,
  MAX_LEVEL,
  MIN_XP,
  SCORING_TIER_MAP,
  createDefaultStandardItems,
} from '../domain/scoring.js';

export const SCHEMA_VERSION = 2;

export class CorruptDataError extends Error {
  constructor(message, filePath) {
    super(message);
    this.name = 'CorruptDataError';
    this.filePath = filePath;
  }
}

function assertNonEmptyString(value, fieldLabel) {
  const trimmed = typeof value === 'string' ? value.trim() : '';
  if (!trimmed) {
    throw new Error(`${fieldLabel}不能为空`);
  }
  return trimmed;
}

function validatePets(rawPets, catalog) {
  if (!Array.isArray(rawPets)) {
    throw new Error('pets 字段必须为数组');
  }

  const seenIds = new Set();
  return rawPets.map((raw, index) => {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
      throw new Error(`第 ${index + 1} 条神兽记录格式非法`);
    }
    const id = assertNonEmptyString(raw.id, `第 ${index + 1} 条神兽记录 id`);
    if (seenIds.has(id)) {
      throw new Error(`发现重复神兽 id: ${id}`);
    }
    seenIds.add(id);

    const studentName = assertNonEmptyString(raw.studentName, `神兽 ${id} 的学生姓名`);
    const petName = assertNonEmptyString(raw.petName, `神兽 ${id} 的神兽名称`);
    const speciesId = assertNonEmptyString(raw.speciesId, `神兽 ${id} 的物种`);
    if (!catalog.hasSpecies(speciesId)) {
      throw new Error(`神兽 ${id} 的物种 ${speciesId} 未在目录中注册`);
    }

    const xp = raw.xp;
    if (!Number.isInteger(xp) || xp < MIN_XP) {
      throw new Error(`神兽 ${id} 的经验 ${String(xp)} 非法（必须为 >= ${MIN_XP} 的整数）`);
    }

    const createdAt = assertNonEmptyString(raw.createdAt, `神兽 ${id} 的 createdAt`);
    let maxedAt = null;
    if (raw.maxedAt !== null && raw.maxedAt !== undefined) {
      maxedAt = assertNonEmptyString(raw.maxedAt, `神兽 ${id} 的 maxedAt`);
    }

    return {
      id,
      studentName,
      petName,
      speciesId,
      xp,
      createdAt,
      maxedAt,
    };
  });
}

function validateStandardItems(rawItems) {
  if (!Array.isArray(rawItems)) {
    throw new Error('standardItems 字段必须为数组');
  }

  const seenIds = new Set();
  const seenLabelsByTier = new Map();

  return rawItems.map((raw, index) => {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
      throw new Error(`第 ${index + 1} 条表现标准项格式非法`);
    }
    const id = assertNonEmptyString(raw.id, `第 ${index + 1} 条表现标准项 id`);
    if (seenIds.has(id)) {
      throw new Error(`发现重复表现标准项 id: ${id}`);
    }
    seenIds.add(id);

    const tier = assertNonEmptyString(raw.tier, `表现标准项 ${id} 的档位`);
    if (!SCORING_TIER_MAP.has(tier)) {
      throw new Error(`表现标准项 ${id} 的档位 ${tier} 非法`);
    }

    const label = assertNonEmptyString(raw.label, `表现标准项 ${id} 的名称`);
    let tierLabels = seenLabelsByTier.get(tier);
    if (!tierLabels) {
      tierLabels = new Set();
      seenLabelsByTier.set(tier, tierLabels);
    }
    if (tierLabels.has(label)) {
      throw new Error(`档位 ${tier} 中存在重复表现标准项名称: ${label}`);
    }
    tierLabels.add(label);

    const createdAt = assertNonEmptyString(raw.createdAt, `表现标准项 ${id} 的 createdAt`);

    return {
      id,
      tier,
      label,
      createdAt,
    };
  });
}

function validateGrowthLogs(rawLogs) {
  if (!Array.isArray(rawLogs)) {
    throw new Error('growthLogs 字段必须为数组');
  }

  const seenIds = new Set();
  return rawLogs.map((raw, index) => {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
      throw new Error(`第 ${index + 1} 条成长记录格式非法`);
    }
    const id = assertNonEmptyString(raw.id, `第 ${index + 1} 条成长记录 id`);
    if (seenIds.has(id)) {
      throw new Error(`发现重复成长记录 id: ${id}`);
    }
    seenIds.add(id);

    const petId = assertNonEmptyString(raw.petId, `成长记录 ${id} 的 petId`);
    const timestamp = assertNonEmptyString(raw.timestamp, `成长记录 ${id} 的 timestamp`);

    if (raw.type !== 'add' && raw.type !== 'deduct') {
      throw new Error(`成长记录 ${id} 的 type ${String(raw.type)} 非法`);
    }

    let tier = null;
    let standardItemId = null;
    let standardItemLabel = null;
    if (raw.type === 'add') {
      tier = assertNonEmptyString(raw.tier, `成长记录 ${id} 的 tier`);
      const tierDef = SCORING_TIER_MAP.get(tier);
      if (!tierDef) {
        throw new Error(`成长记录 ${id} 的档位 ${tier} 非法`);
      }
      if (raw.delta !== tierDef.delta) {
        throw new Error(`成长记录 ${id} 的 delta 与档位 ${tier} 不匹配`);
      }
      standardItemId = assertNonEmptyString(raw.standardItemId, `成长记录 ${id} 的 standardItemId`);
      standardItemLabel = assertNonEmptyString(
        raw.standardItemLabel,
        `成长记录 ${id} 的 standardItemLabel`,
      );
    } else {
      if (raw.tier !== null) {
        throw new Error(`扣分记录 ${id} 的 tier 必须为 null`);
      }
      if (!DEDUCT_DELTAS.includes(raw.delta)) {
        throw new Error(`扣分记录 ${id} 的 delta ${String(raw.delta)} 非法`);
      }
      if (raw.standardItemId !== null || raw.standardItemLabel !== null) {
        throw new Error(`扣分记录 ${id} 的 standardItemId 与 standardItemLabel 必须为 null`);
      }
    }

    if (!Number.isInteger(raw.appliedDelta)) {
      throw new Error(`成长记录 ${id} 的 appliedDelta 非法`);
    }
    if (typeof raw.detail !== 'string') {
      throw new Error(`成长记录 ${id} 的 detail 必须为字符串`);
    }
    if (!Number.isInteger(raw.xpBefore) || raw.xpBefore < MIN_XP) {
      throw new Error(`成长记录 ${id} 的 xpBefore 非法`);
    }
    if (!Number.isInteger(raw.xpAfter) || raw.xpAfter < MIN_XP) {
      throw new Error(`成长记录 ${id} 的 xpAfter 非法`);
    }
    if (
      !Number.isInteger(raw.levelBefore) ||
      raw.levelBefore < 0 ||
      raw.levelBefore > MAX_LEVEL
    ) {
      throw new Error(`成长记录 ${id} 的 levelBefore 非法`);
    }
    if (
      !Number.isInteger(raw.levelAfter) ||
      raw.levelAfter < 0 ||
      raw.levelAfter > MAX_LEVEL
    ) {
      throw new Error(`成长记录 ${id} 的 levelAfter 非法`);
    }
    if (
      !Array.isArray(raw.leveledUpSteps) ||
      raw.leveledUpSteps.some(
        (step) => !Number.isInteger(step) || step < 1 || step > MAX_LEVEL,
      )
    ) {
      throw new Error(`成长记录 ${id} 的 leveledUpSteps 非法`);
    }

    return {
      id,
      petId,
      timestamp,
      type: raw.type,
      tier,
      delta: raw.delta,
      appliedDelta: raw.appliedDelta,
      standardItemId,
      standardItemLabel,
      detail: raw.detail,
      xpBefore: raw.xpBefore,
      xpAfter: raw.xpAfter,
      levelBefore: raw.levelBefore,
      levelAfter: raw.levelAfter,
      leveledUpSteps: [...raw.leveledUpSteps],
    };
  });
}

export function validatePersistedState(data, catalog) {
  if (!data || typeof data !== 'object' || Array.isArray(data)) {
    throw new Error('数据根节点必须为 JSON 对象');
  }
  if (data.schemaVersion !== SCHEMA_VERSION) {
    throw new Error(
      `不支持的 schemaVersion: ${String(data.schemaVersion)}（当前版本要求 schemaVersion: ${SCHEMA_VERSION}，请先手工备份旧文件后再清理重建）`,
    );
  }

  return {
    schemaVersion: SCHEMA_VERSION,
    pets: validatePets(data.pets, catalog),
    standardItems: validateStandardItems(data.standardItems),
    growthLogs: validateGrowthLogs(data.growthLogs),
  };
}

export function createInitialPersistedState(now = new Date().toISOString()) {
  return {
    schemaVersion: SCHEMA_VERSION,
    pets: [],
    standardItems: createDefaultStandardItems(now),
    growthLogs: [],
  };
}

export function createPetRepository({ dataDir, catalog }) {
  const filePath = path.join(dataDir, 'pets.json');

  async function readState() {
    let rawText;
    try {
      rawText = await fs.readFile(filePath, 'utf8');
    } catch (err) {
      if (err && err.code === 'ENOENT') {
        return createInitialPersistedState();
      }
      throw new CorruptDataError(`读取数据文件失败: ${err.message}`, filePath);
    }

    let parsed;
    try {
      parsed = JSON.parse(rawText);
    } catch (err) {
      throw new CorruptDataError(`数据文件 JSON 语法损坏: ${err.message}`, filePath);
    }

    try {
      return validatePersistedState(parsed, catalog);
    } catch (err) {
      throw new CorruptDataError(`数据文件结构校验失败: ${err.message}`, filePath);
    }
  }

  async function writeState(state) {
    const validated = validatePersistedState(state, catalog);
    const serialized = JSON.stringify(validated, null, 2) + '\n';
    await fs.mkdir(dataDir, { recursive: true });

    const tmpPath = path.join(
      dataDir,
      `.pets.json.tmp-${process.pid}-${crypto.randomUUID()}`,
    );

    try {
      const handle = await fs.open(tmpPath, 'w', 0o644);
      try {
        await handle.writeFile(serialized, 'utf8');
        await handle.sync();
      } finally {
        await handle.close();
      }
      // Verify the temp file is readable valid JSON before replacing
      const checkRaw = await fs.readFile(tmpPath, 'utf8');
      JSON.parse(checkRaw);
      await fs.rename(tmpPath, filePath);
    } catch (err) {
      try {
        await fs.rm(tmpPath, { force: true });
      } catch {
        // ignore cleanup failure
      }
      throw err;
    }

    return validated;
  }

  return {
    filePath,
    readState,
    writeState,
  };
}
