import type { MovementId } from '../movements/movements';

export interface ExecutionResult {
  ok: boolean;
  frame: string;
  latencyMs: number;
  error?: string;
}

export interface ConnectionState {
  status: 'disconnected' | 'connecting' | 'connected' | 'error';
  detail: string | null;
}

export interface ProsthesisAdapter {
  readonly name: string;
  readonly simulated: boolean;
  connect(): Promise<void>;
  disconnect(): Promise<void>;
  execute(movement: MovementId): Promise<ExecutionResult>;
  getConnection(): ConnectionState;
  subscribeConnection(listener: (state: ConnectionState) => void): () => void;
}
