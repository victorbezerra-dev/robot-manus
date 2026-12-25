import { Emitter } from '../shared/emitter';
import type { Command, CommandEvent, CommandListener, InputProvider } from './types';

const KEY_MAP: Record<string, Command> = {
  ArrowRight: 'NEXT',
  n: 'NEXT',
  N: 'NEXT',
  ArrowLeft: 'PREV',
  p: 'PREV',
  P: 'PREV',
  Enter: 'CONFIRM',
  ' ': 'CONFIRM',
  c: 'CONFIRM',
  C: 'CONFIRM',
};

const TEXT_INPUT = /^(INPUT|TEXTAREA|SELECT)$/;
const NATIVE_ACTIVATION = /^(BUTTON|A|SUMMARY)$/;

export class KeyboardProvider implements InputProvider {
  readonly id = 'keyboard';
  readonly label = 'Teclado';
  private emitter = new Emitter<CommandEvent>();
  private attached = false;

  async start(): Promise<void> {
    if (this.attached) return;
    window.addEventListener('keydown', this.onKeyDown);
    this.attached = true;
  }

  stop(): void {
    if (!this.attached) return;
    window.removeEventListener('keydown', this.onKeyDown);
    this.attached = false;
  }

  subscribe(listener: CommandListener): () => void {
    return this.emitter.subscribe(listener);
  }

  private onKeyDown = (e: KeyboardEvent) => {
    if (e.repeat || e.ctrlKey || e.metaKey || e.altKey) return;
    const command = KEY_MAP[e.key];
    if (!command) return;
    const tag = (e.target as HTMLElement | null)?.tagName ?? '';
    if (TEXT_INPUT.test(tag)) return;
    if ((e.key === 'Enter' || e.key === ' ') && NATIVE_ACTIVATION.test(tag)) return;
    e.preventDefault();
    this.emitter.emit({ command, source: this.id, timestamp: Date.now() });
  };
}
