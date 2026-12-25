import type { MovementId } from '../movements/movements';

interface Digit {
  angle: number;
  length: number;
}
interface Pose {
  thumb: Digit;
  fingers: [Digit, Digit, Digit, Digit];
  contact?: { x: number; y: number };
}

const FINGER_BASES = [
  { x: 66, y: 118 },
  { x: 90, y: 114 },
  { x: 114, y: 116 },
  { x: 136, y: 124 },
];
const THUMB_BASE = { x: 54, y: 160 };
const EXTENDED = [78, 88, 80, 62];
const CURLED = 24;
const ext = (i: number, angle: number): Digit => ({ angle, length: EXTENDED[i] });
const curl: Digit = { angle: 0, length: CURLED };
const thumbTucked: Digit = { angle: 50, length: 50 };

const POSES: Record<MovementId, Pose> = {
  open: { thumb: { angle: -55, length: 66 }, fingers: [ext(0, -6), ext(1, 0), ext(2, 5), ext(3, 12)] },
  close: { thumb: thumbTucked, fingers: [curl, curl, curl, curl] },
  point: { thumb: thumbTucked, fingers: [ext(0, -4), curl, curl, curl] },
  pinch: {
    thumb: { angle: -16.4, length: 71 },
    fingers: [{ angle: -50.9, length: 41 }, ext(1, 0), ext(2, 5), ext(3, 12)],
    contact: { x: 34, y: 92 },
  },
};

function DigitShape({ base, digit, width }: { base: { x: number; y: number }; digit: Digit; width: number }) {
  return (
    <rect
      className="hand-digit"
      x={-width / 2}
      y={-digit.length}
      width={width}
      height={digit.length}
      rx={width / 2}
      transform={`translate(${base.x} ${base.y}) rotate(${digit.angle})`}
    />
  );
}

export function HandFigure({ movement, className = '' }: { movement: MovementId; className?: string }) {
  const pose = POSES[movement];
  return (
    <svg className={`hand ${className}`} viewBox="0 0 200 240" role="img" aria-hidden="true">
      {pose.fingers.map((d, i) => (
        <DigitShape key={i} base={FINGER_BASES[i]} digit={d} width={22} />
      ))}
      <rect className="hand-palm" x={50} y={110} width={100} height={100} rx={24} />
      <rect className="hand-wrist" x={68} y={204} width={64} height={30} rx={8} />
      <DigitShape base={THUMB_BASE} digit={pose.thumb} width={24} />
      {pose.contact && <circle className="hand-contact" cx={pose.contact.x} cy={pose.contact.y} r={9} />}
    </svg>
  );
}
