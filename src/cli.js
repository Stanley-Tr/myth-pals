import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createAppServer } from './server.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const PROJECT_ROOT = path.resolve(__dirname, '..');

const port = Number(process.env.MYTH_PALS_PORT || 4173);
const host = process.env.MYTH_PALS_HOST || '127.0.0.1';
const dataDir = process.env.MYTH_PALS_DATA_DIR
  ? path.resolve(process.env.MYTH_PALS_DATA_DIR)
  : path.join(PROJECT_ROOT, 'data');

const { server } = createAppServer({ dataDir });

server.listen(port, host, () => {
  console.log(`班级神兽电子宠物 (Myth Pals) 已启动: http://${host}:${port}`);
  console.log(`本地数据目录: ${dataDir}`);
});
