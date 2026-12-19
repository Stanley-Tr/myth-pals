import fs from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';

export const SCHEMA_VERSION = 1;

export class CorruptDataError extends Error {
  constructor(message, filePath) {
    super(message);
    this.name = 'CorruptDataError';
    this.filePath = filePath;
  }
}

export function validatePersistedState(data, catalog) {
  if (!data || typeof data !== 'object' || Array.isArray(data)) {
    throw new Error('数据根节点必须为 JSON 对象');
  }
  if (data.schemaVersion !== SCHEMA_VERSION) {
    throw new Error(`不支持的 schemaVersion: ${String(data.schemaVersion)}`);
  }
  if (!Array.isArray(data.pets)) {
    throw new Error('pets 字段必须为数组');
  }

  const seenIds = new Set();
  const cleanPets = data.pets.map((raw, index) => {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
      throw new Error(`第 ${index + 1} 条神兽记录格式非法`);
    }
    const id = typeof raw.id === 'string' ? raw.id.trim() : '';
    const studentName = typeof raw.studentName === 'string' ? raw.studentName.trim() : '';
    const petName = typeof raw.petName === 'string' ? raw.petName.trim() : '';
    const speciesId = typeof raw.speciesId === 'string' ? raw.speciesId.trim() : '';
    const xp = raw.xp;

    if (!id) {
      throw new Error(`第 ${index + 1} 条神兽记录缺少 id`);
    }
    if (seenIds.has(id)) {
      throw new Error(`发现重复神兽 id: ${id}`);
    }
    seenIds.add(id);

    if (!studentName || !petName) {
      throw new Error(`神兽 ${id} 的学生姓名或神兽名称为空`);
    }
    if (!catalog.hasSpecies(speciesId)) {
      throw new Error(`神兽 ${id} 的物种 ${speciesId} 未在目录中注册`);
    }
    if (!Number.isInteger(xp) || xp < 0) {
      throw new Error(`神兽 ${id} 的经验 ${String(xp)} 非法（必须为非负整数）`);
    }

    return {
      id,
      studentName,
      petName,
      speciesId,
      xp,
    };
  });

  return {
    schemaVersion: SCHEMA_VERSION,
    pets: cleanPets,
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
        return { schemaVersion: SCHEMA_VERSION, pets: [] };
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
