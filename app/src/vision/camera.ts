export type CameraErrorKind = 'denied' | 'unavailable' | 'in_use' | 'unsupported' | 'unknown';

export class CameraError extends Error {
  constructor(
    public readonly kind: CameraErrorKind,
    message: string,
  ) {
    super(message);
  }
}

export async function openCamera(): Promise<MediaStream> {
  if (!window.isSecureContext || !navigator.mediaDevices?.getUserMedia) {
    throw new CameraError(
      'unsupported',
      'Este navegador/contexto não permite acesso à câmera. Use http://localhost ou HTTPS em um navegador atualizado.',
    );
  }
  try {
    return await navigator.mediaDevices.getUserMedia({
      audio: false,
      video: { facingMode: 'user', width: { ideal: 640 }, height: { ideal: 480 }, frameRate: { ideal: 30 } },
    });
  } catch (err) {
    const name = (err as DOMException)?.name;
    switch (name) {
      case 'NotAllowedError':
      case 'SecurityError':
        throw new CameraError('denied', 'Permissão de câmera negada. Libere o acesso nas configurações do site e tente novamente.');
      case 'NotFoundError':
      case 'OverconstrainedError':
        throw new CameraError('unavailable', 'Nenhuma câmera compatível foi encontrada.');
      case 'NotReadableError':
      case 'AbortError':
        throw new CameraError('in_use', 'A câmera está indisponível (possivelmente em uso por outro aplicativo).');
      default:
        throw new CameraError('unknown', `Falha ao abrir a câmera: ${(err as Error)?.message ?? String(err)}`);
    }
  }
}

export function stopStream(stream: MediaStream | null): void {
  stream?.getTracks().forEach((t) => t.stop());
}
