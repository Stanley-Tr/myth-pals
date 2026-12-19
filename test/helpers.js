import assert from 'node:assert/strict';

import { createAppServer } from '../src/server.js';

export async function startTestServer(optionsOrDataDir) {
  const options =
    typeof optionsOrDataDir === 'string'
      ? { dataDir: optionsOrDataDir }
      : optionsOrDataDir;
  const app = createAppServer(options);
  await new Promise((resolve) => app.server.listen(0, '127.0.0.1', resolve));
  const addr = app.server.address();
  const baseUrl = `http://127.0.0.1:${addr.port}`;
  return {
    baseUrl,
    close: () => new Promise((resolve) => app.server.close(resolve)),
  };
}

export async function createPet(baseUrl, studentName, petName, speciesId) {
  const res = await fetch(`${baseUrl}/api/pets`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ studentName, petName, speciesId }),
  });
  assert.equal(res.status, 201);
  return (await res.json()).pet;
}

export async function addScorePets(baseUrl, selectedIds, tier, standardItemId, detail = '') {
  const res = await fetch(`${baseUrl}/api/pets/score/add`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ selectedIds, tier, standardItemId, detail }),
  });
  return { status: res.status, body: await res.json() };
}

export async function deductScorePets(baseUrl, selectedIds, delta, note = '') {
  const res = await fetch(`${baseUrl}/api/pets/score/deduct`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ selectedIds, delta, note }),
  });
  return { status: res.status, body: await res.json() };
}
