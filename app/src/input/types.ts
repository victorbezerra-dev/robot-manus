export type Command = 'NEXT' | 'PREV' | 'CONFIRM';

export interface CommandEvent {
  command: Command;
  source: string;
  timestamp: number;
}

export type CommandListener = (event: CommandEvent) => void;

export interface InputProvider {
  readonly id: string;
  readonly label: string;
  start(): Promise<void>;
  stop(): void;
  subscribe(listener: CommandListener): () => void;
}

export function connectProviders(
  providers: readonly InputProvider[],
  handler: CommandListener,
): () => void {
  const unsubscribers = providers.map((p) => p.subscribe(handler));
  return () => unsubscribers.forEach((u) => u());
}
