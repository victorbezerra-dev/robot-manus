import type { Movement } from '../movements/movements';
import { HandFigure } from './HandFigure';

interface Props {
  movements: readonly Movement[];
  index: number;
  confirmedId: Movement['id'] | null;
  hint: React.ReactNode;
}

export function MovementCarousel({ movements, index, confirmedId, hint }: Props) {
  const selected = movements[index];
  return (
    <section className="panel carousel" aria-labelledby="carousel-title">
      <header className="panel-header">
        <h2 id="carousel-title">Movimento</h2>
      </header>

      <div className="carousel-stage selected-frame" key={selected.id}>
        <HandFigure movement={selected.id} className="hand-selected" />
        <div className="carousel-caption">
          <p className="carousel-position">
            {index + 1} de {movements.length}
          </p>
          <p className="carousel-name">{selected.name}</p>
        </div>
      </div>

      <ol className="carousel-strip" aria-label="Sequência de movimentos">
        {movements.map((m, i) => (
          <li
            key={m.id}
            className={`strip-item${i === index ? ' is-selected' : ''}${m.id === confirmedId ? ' is-confirmed' : ''}`}
            aria-current={i === index ? 'true' : undefined}
          >
            <HandFigure movement={m.id} />
            <span>{m.name}</span>
            {m.id === confirmedId && <span className="strip-check" aria-label="confirmado">✓</span>}
          </li>
        ))}
      </ol>
      <p className="hint">{hint}</p>
    </section>
  );
}
