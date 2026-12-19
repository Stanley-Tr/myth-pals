import http from 'node:http';
import fs from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

import { createPetCatalog } from './domain/pet-catalog.js';
import { applyBatchScore, enrichPetView, validatePetNames } from './domain/scoring.js';
import { CorruptDataError, createPetRepository } from './storage/pet-repository.js';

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
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Not Found');
      return;
    }
    res.writeHead(500, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Internal Server Error');
  }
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

  const server = http.createServer(async (req, res) => {
    const url = new URL(req.url || '/', 'http://127.0.0.1');
    const pathname = url.pathname;

    try {
      // Health check endpoint for .command script port reuse detection
      if (req.method === 'GET' && pathname === '/api/health') {
        sendJson(res, 200, { ok: true, app: 'myth-pals' });
        return;
      }

      // Species catalog endpoint
      if (req.method === 'GET' && pathname === '/api/species') {
        sendJson(res, 200, { species: catalog.listSpecies() });
        return;
      }

      // List all pets
      if (req.method === 'GET' && pathname === '/api/pets') {
        const state = await repo.readState();
        sendJson(res, 200, {
          schemaVersion: state.schemaVersion,
          pets: state.pets.map((pet) => enrichPetView(pet, catalog)),
          species: catalog.listSpecies(),
        });
        return;
      }

      // Create new pet
      if (req.method === 'POST' && pathname === '/api/pets') {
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
          const nextState = {
            schemaVersion: 1,
            pets: [...state.pets, newPet],
          };
          await repo.writeState(nextState);
          return {
            pet: enrichPetView(newPet, catalog),
            pets: nextState.pets.map((p) => enrichPetView(p, catalog)),
          };
        });

        sendJson(res, 201, result);
        return;
      }

      // Batch score (+1 / -1)
      if (req.method === 'POST' && pathname === '/api/pets/score') {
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
              zeroEraseTargets: outcome.zeroEraseTargets.map((p) =>
                enrichPetView(p, catalog),
              ),
              removedIds: [],
              pets: state.pets.map((p) => enrichPetView(p, catalog)),
            };
          }

          const nextState = {
            schemaVersion: 1,
            pets: outcome.nextPets,
          };
          await repo.writeState(nextState);
          return {
            status: 'applied',
            zeroEraseTargets: [],
            removedIds: outcome.removedIds,
            pets: nextState.pets.map((p) => enrichPetView(p, catalog)),
          };
        });

        sendJson(res, 200, result);
        return;
      }

      // Rename pet (studentName + petName only)
      if (req.method === 'PATCH' && pathname.startsWith('/api/pets/')) {
        const petId = decodeURIComponent(pathname.slice('/api/pets/'.length));
        if (!petId || petId.includes('/')) {
          res.writeHead(404);
          res.end('Not Found');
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
          const nextState = {
            schemaVersion: 1,
            pets: nextPets,
          };
          await repo.writeState(nextState);
          return {
            pet: enrichPetView(updatedPet, catalog),
            pets: nextState.pets.map((p) => enrichPetView(p, catalog)),
          };
        });

        if (!result) {
          sendJson(res, 404, { code: 'NOT_FOUND', error: '未找到对应的神兽记录' });
          return;
        }

        sendJson(res, 200, result);
        return;
      }

      // Static routes
      if (req.method === 'GET') {
        if (pathname === '/' || pathname === '/index.html') {
          await serveStaticFile(res, path.join(PROJECT_ROOT, 'public', 'index.html'));
          return;
        }
        if (pathname === '/styles.css') {
          await serveStaticFile(res, path.join(PROJECT_ROOT, 'public', 'styles.css'));
          return;
        }
        if (pathname === '/app.js') {
          await serveStaticFile(res, path.join(PROJECT_ROOT, 'public', 'app.js'));
          return;
        }
        if (pathname.startsWith('/assets/pets/')) {
          const filename = path.basename(pathname);
          if (!/^[a-z0-9_]+\.png$/i.test(filename)) {
            res.writeHead(404);
            res.end('Not Found');
            return;
          }
          await serveStaticFile(res, path.join(PROJECT_ROOT, 'assets', 'pets', filename));
          return;
        }
      }

      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Not Found');
    } catch (err) {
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
  });

  return { server, repository: repo, catalog };
}
