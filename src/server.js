import http from 'node:http';
import fs from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

import { createPetCatalog } from './domain/pet-catalog.js';
import {
  SCORING_TIERS,
  SCORING_TIER_MAP,
  applyBatchAddScore,
  applyBatchDeductScore,
  enrichPetView,
  listPetGrowthLogs,
  summarizePetGrowthLogs,
  validatePetNames,
} from './domain/scoring.js';
import {
  CorruptDataError,
  SCHEMA_VERSION,
  createPetRepository,
} from './storage/pet-repository.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const PROJECT_ROOT = path.resolve(__dirname, '..');

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.png': 'image/png',
  '.json': 'application/json; charset=utf-8',
};

const STATIC_ROUTES = {
  '/': path.join(PROJECT_ROOT, 'public', 'index.html'),
  '/index.html': path.join(PROJECT_ROOT, 'public', 'index.html'),
  '/styles.css': path.join(PROJECT_ROOT, 'public', 'styles.css'),
  '/app.js': path.join(PROJECT_ROOT, 'public', 'app.js'),
};

async function readJsonBody(req) {
  const chunks = [];
  for await (const chunk of req) {
    chunks.push(chunk);
  }
  const raw = Buffer.concat(chunks).toString('utf8');
  if (!raw.trim()) {
    return {};
  }
  try {
    return JSON.parse(raw);
  } catch {
    const err = new Error('请求体不是合法的 JSON');
    err.statusCode = 400;
    throw err;
  }
}

function sendJson(res, statusCode, payload) {
  const body = JSON.stringify(payload);
  res.writeHead(statusCode, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
  });
  res.end(body);
}

function sendNotFound(res) {
  res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
  res.end('Not Found');
}

async function serveStaticFile(res, filePath) {
  const ext = path.extname(filePath).toLowerCase();
  const contentType = MIME_TYPES[ext] || 'application/octet-stream';
  try {
    const content = await fs.readFile(filePath);
    res.writeHead(200, {
      'Content-Type': contentType,
      'Cache-Control': ext === '.png' ? 'public, max-age=3600' : 'no-store',
    });
    res.end(content);
  } catch (err) {
    if (err && err.code === 'ENOENT') {
      sendNotFound(res);
      return;
    }
    res.writeHead(500, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Internal Server Error');
  }
}

async function handleStaticRequest(res, pathname) {
  if (Object.hasOwn(STATIC_ROUTES, pathname)) {
    await serveStaticFile(res, STATIC_ROUTES[pathname]);
    return true;
  }
  if (pathname.startsWith('/assets/pets/')) {
    const filename = path.basename(pathname);
    if (!/^[a-z0-9_]+\.png$/i.test(filename)) {
      sendNotFound(res);
      return true;
    }
    await serveStaticFile(res, path.join(PROJECT_ROOT, 'assets', 'pets', filename));
    return true;
  }
  return false;
}

function handleRequestError(res, err) {
  if (err instanceof CorruptDataError) {
    sendJson(res, 500, {
      code: 'CORRUPT_DATA',
      error: err.message,
      filePath: err.filePath,
    });
    return;
  }
  const statusCode = err.statusCode || 500;
  sendJson(res, statusCode, {
    code: statusCode >= 500 ? 'INTERNAL_ERROR' : 'BAD_REQUEST',
    error: err.message || '服务器处理失败',
  });
}

function groupStandardItemsByTier(standardItems) {
  const grouped = {};
  for (const tier of SCORING_TIERS) {
    grouped[tier.key] = [];
  }
  for (const item of standardItems) {
    if (grouped[item.tier]) {
      grouped[item.tier].push(item);
    }
  }
  return grouped;
}

export function createAppServer({
  dataDir = path.join(PROJECT_ROOT, 'data'),
  catalog = createPetCatalog(),
  repository = null,
} = {}) {
  const repo = repository ?? createPetRepository({ dataDir, catalog });

  // Serial mutex queue for all state-mutating operations
  let writeQueue = Promise.resolve();
  function runExclusive(task) {
    const next = writeQueue.then(task, task);
    writeQueue = next.catch(() => {});
    return next;
  }

  function toPetViews(pets, growthLogs = []) {
    return pets.map((pet) => ({
      ...enrichPetView(pet, catalog),
      logSummary: summarizePetGrowthLogs(growthLogs, pet.id),
    }));
  }

  function buildAppPayload(state) {
    return {
      schemaVersion: state.schemaVersion,
      pets: toPetViews(state.pets, state.growthLogs),
      species: catalog.listSpecies(),
      tiers: SCORING_TIERS,
      standardItems: groupStandardItemsByTier(state.standardItems),
    };
  }

  async function saveState(nextState) {
    const validated = {
      schemaVersion: SCHEMA_VERSION,
      pets: nextState.pets,
      standardItems: nextState.standardItems,
      growthLogs: nextState.growthLogs,
    };
    await repo.writeState(validated);
    return validated;
  }

  async function handleGetPets(res) {
    const state = await repo.readState();
    sendJson(res, 200, buildAppPayload(state));
  }

  async function handleCreatePet(req, res) {
    const body = await readJsonBody(req);
    const nameCheck = validatePetNames(body.studentName, body.petName);
    const speciesId = typeof body.speciesId === 'string' ? body.speciesId.trim() : '';

    const errors = { ...nameCheck.errors };
    if (!catalog.hasSpecies(speciesId)) {
      errors.speciesId = '请选择一种神兽物种';
    }
    if (Object.keys(errors).length > 0) {
      sendJson(res, 400, {
        error: '输入校验未通过',
        errors,
      });
      return;
    }

    const result = await runExclusive(async () => {
      const state = await repo.readState();
      const newPet = {
        id: `pet-${crypto.randomUUID()}`,
        studentName: nameCheck.studentName,
        petName: nameCheck.petName,
        speciesId,
        xp: 0,
        createdAt: new Date().toISOString(),
        maxedAt: null,
      };
      const nextState = await saveState({
        ...state,
        pets: [...state.pets, newPet],
      });
      return {
        pet: enrichPetView(newPet, catalog),
        ...buildAppPayload(nextState),
      };
    });

    sendJson(res, 201, result);
  }

  async function handleAddScorePets(req, res) {
    const body = await readJsonBody(req);
    const selectedIds = Array.isArray(body.selectedIds) ? body.selectedIds : [];
    const tier = typeof body.tier === 'string' ? body.tier.trim() : '';
    const standardItemId =
      typeof body.standardItemId === 'string' ? body.standardItemId.trim() : '';
    const detail = typeof body.detail === 'string' ? body.detail : '';

    const result = await runExclusive(async () => {
      const state = await repo.readState();
      const outcome = applyBatchAddScore(state.pets, selectedIds, {
        tier,
        standardItemId,
        detail,
        standardItems: state.standardItems,
      });

      const nextState = await saveState({
        ...state,
        pets: outcome.nextPets,
        growthLogs: [...state.growthLogs, ...outcome.logs],
      });

      return {
        status: 'applied',
        leveledUpByPetId: outcome.leveledUpByPetId,
        ...buildAppPayload(nextState),
      };
    });

    sendJson(res, 200, result);
  }

  async function handleDeductScorePets(req, res) {
    const body = await readJsonBody(req);
    const selectedIds = Array.isArray(body.selectedIds) ? body.selectedIds : [];
    const delta = body.delta;
    const note = typeof body.note === 'string' ? body.note : '';

    const result = await runExclusive(async () => {
      const state = await repo.readState();
      const outcome = applyBatchDeductScore(state.pets, selectedIds, {
        delta,
        note,
      });

      const nextState = await saveState({
        ...state,
        pets: outcome.nextPets,
        growthLogs: [...state.growthLogs, ...outcome.logs],
      });

      return {
        status: 'applied',
        ...buildAppPayload(nextState),
      };
    });

    sendJson(res, 200, result);
  }

  async function handleRenamePet(req, res, pathname) {
    const petId = decodeURIComponent(pathname.slice('/api/pets/'.length));
    if (!petId || petId.includes('/')) {
      sendNotFound(res);
      return;
    }

    const body = await readJsonBody(req);
    const nameCheck = validatePetNames(body.studentName, body.petName);
    if (!nameCheck.ok) {
      sendJson(res, 400, {
        error: '输入校验未通过',
        errors: nameCheck.errors,
      });
      return;
    }

    const result = await runExclusive(async () => {
      const state = await repo.readState();
      const idx = state.pets.findIndex((p) => p.id === petId);
      if (idx === -1) {
        return null;
      }
      const updatedPet = {
        ...state.pets[idx],
        studentName: nameCheck.studentName,
        petName: nameCheck.petName,
      };
      const nextPets = [...state.pets];
      nextPets[idx] = updatedPet;
      const nextState = await saveState({
        ...state,
        pets: nextPets,
      });
      return {
        pet: enrichPetView(updatedPet, catalog),
        ...buildAppPayload(nextState),
      };
    });

    if (!result) {
      sendJson(res, 404, { code: 'NOT_FOUND', error: '未找到对应的神兽记录' });
      return;
    }

    sendJson(res, 200, result);
  }

  async function handleDeletePet(res, pathname) {
    const petId = decodeURIComponent(pathname.slice('/api/pets/'.length));
    if (!petId || petId.includes('/')) {
      sendNotFound(res);
      return;
    }

    const result = await runExclusive(async () => {
      const state = await repo.readState();
      const idx = state.pets.findIndex((p) => p.id === petId);
      if (idx === -1) {
        return null;
      }
      const nextPets = state.pets.filter((p) => p.id !== petId);
      const nextState = await saveState({
        ...state,
        pets: nextPets,
      });
      return {
        removedPetId: petId,
        ...buildAppPayload(nextState),
      };
    });

    if (!result) {
      sendJson(res, 404, { code: 'NOT_FOUND', error: '未找到对应的神兽记录' });
      return;
    }

    sendJson(res, 200, result);
  }

  async function handleCreateStandardItem(req, res) {
    const body = await readJsonBody(req);
    const tier = typeof body.tier === 'string' ? body.tier.trim() : '';
    const label = typeof body.label === 'string' ? body.label.trim() : '';

    if (!SCORING_TIER_MAP.has(tier)) {
      sendJson(res, 400, { code: 'BAD_REQUEST', error: '请选择有效的加分档位' });
      return;
    }
    if (!label) {
      sendJson(res, 400, { code: 'BAD_REQUEST', error: '请填写表现标准项名称' });
      return;
    }

    const result = await runExclusive(async () => {
      const state = await repo.readState();
      const duplicate = state.standardItems.some(
        (item) => item.tier === tier && item.label === label,
      );
      if (duplicate) {
        const err = new Error('当前档位已存在相同的表现标准项');
        err.statusCode = 400;
        throw err;
      }

      const newItem = {
        id: `std-${crypto.randomUUID()}`,
        tier,
        label,
        createdAt: new Date().toISOString(),
      };
      const nextState = await saveState({
        ...state,
        standardItems: [...state.standardItems, newItem],
      });
      return {
        standardItem: newItem,
        ...buildAppPayload(nextState),
      };
    });

    sendJson(res, 201, result);
  }

  async function handleUpdateStandardItem(req, res, pathname) {
    const itemId = decodeURIComponent(pathname.slice('/api/standard-items/'.length));
    if (!itemId || itemId.includes('/')) {
      sendNotFound(res);
      return;
    }

    const body = await readJsonBody(req);
    const label = typeof body.label === 'string' ? body.label.trim() : '';
    if (!label) {
      sendJson(res, 400, { code: 'BAD_REQUEST', error: '请填写表现标准项名称' });
      return;
    }

    const result = await runExclusive(async () => {
      const state = await repo.readState();
      const idx = state.standardItems.findIndex((item) => item.id === itemId);
      if (idx === -1) {
        return null;
      }
      const target = state.standardItems[idx];
      const duplicate = state.standardItems.some(
        (item) => item.id !== itemId && item.tier === target.tier && item.label === label,
      );
      if (duplicate) {
        const err = new Error('当前档位已存在相同的表现标准项');
        err.statusCode = 400;
        throw err;
      }

      const updatedItem = { ...target, label };
      const nextItems = [...state.standardItems];
      nextItems[idx] = updatedItem;
      const nextState = await saveState({
        ...state,
        standardItems: nextItems,
      });
      return {
        standardItem: updatedItem,
        ...buildAppPayload(nextState),
      };
    });

    if (!result) {
      sendJson(res, 404, { code: 'NOT_FOUND', error: '未找到对应的表现标准项' });
      return;
    }

    sendJson(res, 200, result);
  }

  async function handleDeleteStandardItem(res, pathname) {
    const itemId = decodeURIComponent(pathname.slice('/api/standard-items/'.length));
    if (!itemId || itemId.includes('/')) {
      sendNotFound(res);
      return;
    }

    const result = await runExclusive(async () => {
      const state = await repo.readState();
      const target = state.standardItems.find((item) => item.id === itemId);
      if (!target) {
        return null;
      }
      const sameTierCount = state.standardItems.filter(
        (item) => item.tier === target.tier,
      ).length;
      if (sameTierCount <= 1) {
        const err = new Error('每个档位至少保留 1 个表现标准项，不能删除最后一项');
        err.statusCode = 400;
        throw err;
      }

      const nextItems = state.standardItems.filter((item) => item.id !== itemId);
      const nextState = await saveState({
        ...state,
        standardItems: nextItems,
      });
      return {
        removedStandardItemId: itemId,
        ...buildAppPayload(nextState),
      };
    });

    if (!result) {
      sendJson(res, 404, { code: 'NOT_FOUND', error: '未找到对应的表现标准项' });
      return;
    }

    sendJson(res, 200, result);
  }

  async function handleGetPetLogs(res, pathname) {
    const rawId = pathname.slice('/api/pets/'.length, -'/logs'.length);
    const petId = decodeURIComponent(rawId);
    if (!petId || petId.includes('/')) {
      sendNotFound(res);
      return;
    }

    const state = await repo.readState();
    const pet = state.pets.find((p) => p.id === petId);
    if (!pet) {
      sendJson(res, 404, { code: 'NOT_FOUND', error: '未找到对应的神兽记录' });
      return;
    }

    sendJson(res, 200, {
      pet: {
        ...enrichPetView(pet, catalog),
        logSummary: summarizePetGrowthLogs(state.growthLogs, petId),
      },
      summary: summarizePetGrowthLogs(state.growthLogs, petId),
      logs: listPetGrowthLogs(state.growthLogs, petId),
    });
  }

  const server = http.createServer(async (req, res) => {
    const url = new URL(req.url || '/', 'http://127.0.0.1');
    const pathname = url.pathname;

    try {
      // Health check endpoint for .command script port reuse detection
      if (req.method === 'GET' && pathname === '/api/health') {
        sendJson(res, 200, { ok: true, app: 'myth-pals' });
        return;
      }
      if (req.method === 'GET' && pathname === '/api/pets') {
        await handleGetPets(res);
        return;
      }
      if (
        req.method === 'GET' &&
        pathname.startsWith('/api/pets/') &&
        pathname.endsWith('/logs')
      ) {
        await handleGetPetLogs(res, pathname);
        return;
      }
      if (req.method === 'POST' && pathname === '/api/pets') {
        await handleCreatePet(req, res);
        return;
      }
      if (req.method === 'POST' && pathname === '/api/pets/score/add') {
        await handleAddScorePets(req, res);
        return;
      }
      if (req.method === 'POST' && pathname === '/api/pets/score/deduct') {
        await handleDeductScorePets(req, res);
        return;
      }
      if (req.method === 'PATCH' && pathname.startsWith('/api/pets/')) {
        await handleRenamePet(req, res, pathname);
        return;
      }
      if (req.method === 'DELETE' && pathname.startsWith('/api/pets/')) {
        await handleDeletePet(res, pathname);
        return;
      }
      if (req.method === 'POST' && pathname === '/api/standard-items') {
        await handleCreateStandardItem(req, res);
        return;
      }
      if (req.method === 'PATCH' && pathname.startsWith('/api/standard-items/')) {
        await handleUpdateStandardItem(req, res, pathname);
        return;
      }
      if (req.method === 'DELETE' && pathname.startsWith('/api/standard-items/')) {
        await handleDeleteStandardItem(res, pathname);
        return;
      }
      if (req.method === 'GET' && (await handleStaticRequest(res, pathname))) {
        return;
      }

      sendNotFound(res);
    } catch (err) {
      handleRequestError(res, err);
    }
  });

  return { server, repository: repo, catalog };
}
