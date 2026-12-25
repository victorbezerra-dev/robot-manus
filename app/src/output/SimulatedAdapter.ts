import { Emitter } from '../shared/emitter';
import type { MovementId } from '../movements/movements';
import type { ConnectionState, ExecutionResult, ProsthesisAdapter } from './ProsthesisAdapter';
import { encodePose } from './protocol';

export class SimulatedAdapter implements ProsthesisAdapter {
  readonly name = 'Simulador';
  readonly simulated = true;
  private seq = 0;
  private state: ConnectionState = { status: 'disconnected', detail: null };
  private emitter = new Emitter<ConnectionState>();

  constructor(private readonly latencyMs = 40) {}

  async connect(): Promise<void> {
    this.setState({ status: 'connected', detail: null });
  }

  async disconnect(): Promise<void> {
    this.setState({ status: 'disconnected', detail: null });
  }

  getConnection(): ConnectionState {
    return this.state;
  }

  subscribeConnection(listener: (state: ConnectionState) => void): () => void {
    return this.emitter.subscribe(listener);
  }

  async execute(movement: MovementId): Promise<ExecutionResult> {
    const frame = encodePose(++this.seq, movement);
    if (this.state.status !== 'connected') return { ok: false, frame, latencyMs: 0, error: 'Simulador desconectado.' };
    const start = performance.now();
    await new Promise((r) => setTimeout(r, this.latencyMs));
    console.info('[RobotManus][simulador] →', frame);
    return { ok: true, frame, latencyMs: Math.round(performance.now() - start) };
  }

  private setState(state: ConnectionState) {
    this.state = state;
    this.emitter.emit(state);
  }
}
