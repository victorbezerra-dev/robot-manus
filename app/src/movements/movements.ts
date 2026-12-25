export type MovementId = 'open' | 'close' | 'pinch' | 'point';

export interface Movement {
  id: MovementId;
  name: string;
  description: string;
}

export const MOVEMENTS: readonly Movement[] = [
  { id: 'open', name: 'Abrir mão', description: 'Todos os dedos estendidos.' },
  { id: 'close', name: 'Fechar mão', description: 'Todos os dedos flexionados (punho).' },
  { id: 'pinch', name: 'Pinça', description: 'Polegar e indicador se encontram.' },
  { id: 'point', name: 'Apontar', description: 'Indicador estendido, demais flexionados.' },
];
