import type { MovementId } from '../movements/movements';

export const PROTOCOL_VERSION = 1;

export const POSE_CODES: Record<MovementId, string> = {
  open: 'OPEN_HAND',
  close: 'CLOSE_HAND',
  pinch: 'PINCH',
  point: 'POINT',
};

export const encodePose = (seq: number, movement: MovementId) =>
  JSON.stringify({ v: PROTOCOL_VERSION, type: 'pose', seq, pose: POSE_CODES[movement] });

export const encodePing = (seq: number) => JSON.stringify({ v: PROTOCOL_VERSION, type: 'ping', seq });

export type DeviceMessage =
  | { v: 1; type: 'hello'; driver: string; poses: string[] }
  | { v: 1; type: 'ack'; seq: number | null; ok: boolean; error?: string }
  | { v: 1; type: 'pong'; seq: number };

export function parseDeviceMessage(text: unknown): DeviceMessage | null {
  if (typeof text !== 'string') return null;
  try {
    const msg = JSON.parse(text);
    if (msg?.v !== PROTOCOL_VERSION || !['hello', 'ack', 'pong'].includes(msg.type)) return null;
    return msg as DeviceMessage;
  } catch {
    return null;
  }
}
