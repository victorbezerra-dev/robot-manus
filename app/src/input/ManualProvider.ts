import { Emitter } from '../shared/emitter';
import type { Command, CommandEvent, CommandListener, InputProvider } from './types';

export class ManualProvider implements InputProvider {
  readonly id = 'manual';
  readonly label = 'Botões de teste';
  private emitter = new Emitter<CommandEvent>();

  async start(): Promise<void> {}
  stop(): void {}

  subscribe(listener: CommandListener): () => void {
    return this.emitter.subscribe(listener);
  }

  trigger(command: Command): void {
    this.emitter.emit({ command, source: this.id, timestamp: Date.now() });
  }
}
