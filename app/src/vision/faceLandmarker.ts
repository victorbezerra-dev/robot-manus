import { FaceLandmarker, FilesetResolver } from '@mediapipe/tasks-vision';

const base = import.meta.env.BASE_URL;
export const MEDIAPIPE_ASSETS = {
  wasmBase: `${base}mediapipe/wasm`,
  model: `${base}mediapipe/face_landmarker.task`,
};

export class ModelLoadError extends Error {}

async function assertAssetExists(url: string) {
  let res: Response;
  try {
    res = await fetch(url, { method: 'HEAD' });
  } catch {
    throw new ModelLoadError(`Não foi possível acessar ${url}.`);
  }
  if (!res.ok || (res.headers.get('content-type') ?? '').includes('text/html')) {
    throw new ModelLoadError(`Modelo não encontrado em ${url}. Rode "npm run setup:mediapipe" e recarregue a página.`);
  }
}

export async function createFaceLandmarker(): Promise<{ landmarker: FaceLandmarker; delegate: 'GPU' | 'CPU' }> {
  await assertAssetExists(MEDIAPIPE_ASSETS.model);
  let fileset;
  try {
    fileset = await FilesetResolver.forVisionTasks(MEDIAPIPE_ASSETS.wasmBase);
  } catch (err) {
    throw new ModelLoadError(`Falha ao carregar o runtime WASM do MediaPipe: ${(err as Error).message}`);
  }

  const create = (delegate: 'GPU' | 'CPU') =>
    FaceLandmarker.createFromOptions(fileset, {
      baseOptions: { modelAssetPath: MEDIAPIPE_ASSETS.model, delegate },
      runningMode: 'VIDEO',
      numFaces: 1,
      outputFaceBlendshapes: true,
      outputFacialTransformationMatrixes: false,
    });

  try {
    return { landmarker: await create('GPU'), delegate: 'GPU' };
  } catch (gpuErr) {
    console.warn('[RobotManus] Delegate GPU indisponível, usando CPU.', gpuErr);
    try {
      return { landmarker: await create('CPU'), delegate: 'CPU' };
    } catch (err) {
      throw new ModelLoadError(`Falha ao inicializar o Face Landmarker: ${(err as Error).message}`);
    }
  }
}
