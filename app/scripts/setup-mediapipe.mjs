import { copyFile, mkdir, readdir, stat, writeFile, rename } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const outDir = join(root, 'public', 'mediapipe');
const wasmSrc = join(root, 'node_modules', '@mediapipe', 'tasks-vision', 'wasm');
const wasmOut = join(outDir, 'wasm');
const modelOut = join(outDir, 'face_landmarker.task');
const MODEL_URL =
  'https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task';

async function copyWasm() {
  if (!existsSync(wasmSrc)) {
    console.warn('[setup-mediapipe] @mediapipe/tasks-vision não instalado. Rode "npm install".');
    return;
  }
  await mkdir(wasmOut, { recursive: true });
  for (const file of await readdir(wasmSrc)) {
    const src = join(wasmSrc, file);
    const dst = join(wasmOut, file);
    const [s, d] = await Promise.all([stat(src), stat(dst).catch(() => null)]);
    if (!d || d.size !== s.size) await copyFile(src, dst);
  }
}

async function downloadModel() {
  if (existsSync(modelOut)) return;
  console.log(`[setup-mediapipe] Baixando modelo: ${MODEL_URL}`);
  const res = await fetch(MODEL_URL);
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const buf = Buffer.from(await res.arrayBuffer());
  const tmp = `${modelOut}.part`;
  await writeFile(tmp, buf);
  await rename(tmp, modelOut);
  console.log(`[setup-mediapipe] Modelo salvo (${(buf.length / 1e6).toFixed(1)} MB).`);
}

await mkdir(outDir, { recursive: true });
await copyWasm();
try {
  await downloadModel();
} catch (err) {
  console.warn(`[setup-mediapipe] Falha ao baixar o modelo (${err.message}).`);
  console.warn(`[setup-mediapipe] Baixe manualmente de ${MODEL_URL} e salve em ${modelOut}`);
}
