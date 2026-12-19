import http from 'node:http';
import fs from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

import { createPetCatalog } from './domain/pet-catalog.js';
import { applyBatchScore, enrichPetView, validatePetNames } from './domain/scoring.js';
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

  function toPetViews(pets) {
    return pets.map((pet) => enrichPetView(pet, catalog));
  }

  async function savePets(pets) {
    const nextState = {
      schemaVersion: SCHEMA_VERSION,
      pets,
    };
    await repo.writeState(nextState);
    return nextState;
  }

  async function handleGetPets(res) {
    const state = await repo.readState();
    sendJson(res, 200, {
      schemaVersion: state.schemaVersion,
      pets: toPetViews(state.pets),
      species: catalog.listSpecies(),
    });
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
      };
      const nextState = await savePets([...state.pets, newPet]);
      return {
        pet: enrichPetView(newPet, catalog),
        pets: toPetViews(nextState.pets),
      };
    });

    sendJson(res, 201, result);
  }

  async function handleScorePets(req, res) {
    const body = await readJsonBody(req);
    const selectedIds = Array.isArray(body.selectedIds) ? body.selectedIds : [];
    const delta = body.delta;
    const confirmErase = Boolean(body.confirmErase);

    if (selectedIds.length === 0 || (delta !== 1 && delta !== -1)) {
      sendJson(res, 400, {
        code: 'BAD_REQUEST',
        error: '计分请求参数无效：需要至少一只神兽且 delta 为 +1 或 -1',
      });
      return;
    }

    const result = await runExclusive(async () => {
      const state = await repo.readState();
      const outcome = applyBatchScore(state.pets, selectedIds, delta, {
        confirmErase,
      });

      if (outcome.status === 'needs_confirm') {
        return {
          status: 'needs_confirm',
          zeroEraseTargets: toPetViews(outcome.zeroEraseTargets),
          removedIds: [],
          pets: toPetViews(state.pets),
        };
      }

      const nextState = await savePets(outcome.nextPets);
      return {
        status: 'applied',
        zeroEraseTargets: [],
        removedIds: outcome.removedIds,
        pets: toPetViews(nextState.pets),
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
      const nextState = await savePets(nextPets);
      return {
        pet: enrichPetView(updatedPet, catalog),
        pets: toPetViews(nextState.pets),
      };
    });

    if (!result) {
      sendJson(res, 404, { code: 'NOT_FOUND', error: '未找到对应的神兽记录' });
      return;
    }

    sendJson(res, 200, result);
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
      if (req.method === 'POST' && pathname === '/api/pets') {
        await handleCreatePet(req, res);
        return;
      }
      if (req.method === 'POST' && pathname === '/api/pets/score') {
        await handleScorePets(req, res);
        return;
      }
      if (req.method === 'PATCH' && pathname.startsWith('/api/pets/')) {
        await handleRenamePet(req, res, pathname);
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
