#!/usr/bin/env python3

from __future__ import annotations

import argparse
import logging
import threading
import time

from hand_config import DEFAULT_SPEED, FINGERS, MAX_SPEED, POSE_CLOSURE
from lgpio_servo import LgpioServoFactory

log = logging.getLogger("robotmanus.servos")

TICK = 0.02


def smooth(t: float) -> float:
    # Minimum-jerk profile: zero velocity and acceleration at both ends.
    return t * t * t * (10 - 15 * t + 6 * t * t)


class ServoHand:
    name = "servos"

    def __init__(
        self,
        fingers=None,
        speed: float = DEFAULT_SPEED,
        servo_factory=None,
        autostart: bool = True,
        limits_override: dict[str, tuple[float, float]] | None = None,
    ):
        self.fingers = fingers or FINGERS
        self._limits_override = limits_override or {}
        self.default_speed = self._clamp_speed(speed)
        factory = servo_factory or LgpioServoFactory()
        self._factory = factory
        self.current = {name: float(cfg["open"]) for name, cfg in self.fingers.items()}
        self.target = dict(self.current)
        self._start = dict(self.current)
        self._duration = {name: 0.0 for name in self.fingers}
        self._elapsed = {name: 0.0 for name in self.fingers}
        self.servos = {name: factory(cfg["gpio"], cfg["open"]) for name, cfg in self.fingers.items()}
        self._lock = threading.Lock()
        self._stop = threading.Event()
        self._thread = None
        if autostart:
            self._thread = threading.Thread(target=self._run, name="servos", daemon=True)
            self._thread.start()

    def limits(self, finger: str) -> tuple[float, float]:
        if finger in self._limits_override:
            return self._limits_override[finger]
        cfg = self.fingers[finger]
        return min(cfg["open"], cfg["closed"]), max(cfg["open"], cfg["closed"])

    def move_finger(self, finger: str, angle: float, speed: float | None = None) -> float:
        accepted = self._accept(finger, angle)
        s = self._clamp_speed(self.default_speed if speed is None else speed)
        with self._lock:
            self._begin(finger, accepted, abs(accepted - self.current[finger]) / s)
        return accepted

    def apply(self, pose: str, speed: float | None = None) -> None:
        """All fingers finish together: duration = longest travel / speed."""
        s = self._clamp_speed(self.default_speed if speed is None else speed)
        targets = {}
        for finger, fraction in POSE_CLOSURE[pose].items():
            cfg = self.fingers[finger]
            targets[finger] = self._accept(finger, cfg["open"] + fraction * (cfg["closed"] - cfg["open"]))
        with self._lock:
            duration = max(abs(t - self.current[f]) for f, t in targets.items()) / s
            for finger, target in targets.items():
                self._begin(finger, target, duration)
        log.info("[servos] pose → %s (%.2f s)", pose, duration)

    def _accept(self, finger: str, angle: float) -> float:
        if finger not in self.fingers:
            raise ValueError(f"dedo desconhecido: {finger} (use: {', '.join(self.fingers)})")
        lo, hi = self.limits(finger)
        accepted = min(max(float(angle), lo), hi)
        if accepted != angle:
            log.warning("%s: %.1f° fora da faixa segura [%.0f°, %.0f°] → %.1f°", finger, angle, lo, hi, accepted)
        return accepted

    def _begin(self, finger: str, target: float, duration: float) -> None:
        self._start[finger] = self.current[finger]
        self.target[finger] = target
        self._duration[finger] = duration
        self._elapsed[finger] = 0.0

    def is_moving(self) -> bool:
        with self._lock:
            return any(self.current[f] != self.target[f] for f in self.fingers)

    def step(self, dt: float) -> None:
        with self._lock:
            for finger in self.fingers:
                if self.current[finger] == self.target[finger]:
                    continue
                self._elapsed[finger] += dt
                duration = self._duration[finger]
                progress = 1.0 if duration <= 0 else min(1.0, self._elapsed[finger] / duration)
                start, target = self._start[finger], self.target[finger]
                self.current[finger] = target if progress >= 1.0 else start + (target - start) * smooth(progress)
                self.servos[finger].angle = self.current[finger]

    def close(self) -> None:
        self._stop.set()
        if self._thread:
            self._thread.join(timeout=1)
        for servo in self.servos.values():
            try:
                servo.detach()
                servo.close()
            except Exception:
                pass
        if not isinstance(self._factory, type) and hasattr(self._factory, "close"):
            self._factory.close()

    def _run(self) -> None:
        last = time.monotonic()
        while not self._stop.wait(TICK):
            now = time.monotonic()
            self.step(now - last)
            last = now

    @staticmethod
    def _clamp_speed(speed: float) -> float:
        if not speed or speed <= 0:
            raise ValueError("velocidade precisa ser maior que zero")
        if speed > MAX_SPEED:
            log.warning("velocidade %.1f°/s acima do máximo; usando %.1f°/s", speed, MAX_SPEED)
        return min(float(speed), MAX_SPEED)


def main() -> None:
    parser = argparse.ArgumentParser(description="Testa os servos da mão, um dedo ou uma pose por vez.")
    parser.add_argument("finger", nargs="?", choices=sorted(FINGERS), help="dedo a mover")
    parser.add_argument("angle", nargs="?", type=float, help="ângulo alvo em graus")
    parser.add_argument("--speed", type=float, default=DEFAULT_SPEED, help=f"graus por segundo (máx. {MAX_SPEED:.0f})")
    parser.add_argument("--pose", choices=sorted(POSE_CLOSURE), help="aplica uma pose inteira")
    parser.add_argument("--hold", type=float, default=9.0, help="segundos segurando a posição antes de soltar")
    parser.add_argument(
        "--raw",
        action="store_true",
        help="referência: ângulo absoluto do servo (0–180°), IGNORANDO a faixa segura do dedo",
    )
    args = parser.parse_args()
    if not args.pose and (args.finger is None or args.angle is None):
        parser.error("informe dedo e ângulo, ou --pose")
    if args.raw and args.pose:
        parser.error("--raw é só para um dedo, não para poses")

    logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(message)s")
    override = None
    if args.raw:
        log.warning("MODO REFERÊNCIA: %s pode ir a qualquer ângulo de 0 a 180°, fora da faixa segura.", args.finger)
        log.warning("Solte o braço do servo ou o tendão do dedo antes, para não forçar a mecânica.")
        override = {args.finger: (0.0, 180.0)}
    fingers = None if args.pose else {args.finger: FINGERS[args.finger]}
    hand = ServoHand(fingers=fingers, speed=args.speed, limits_override=override)
    try:
        if args.pose:
            hand.apply(args.pose, args.speed)
        else:
            lo, hi = hand.limits(args.finger)
            log.info("%s: faixa segura [%.0f°, %.0f°]", args.finger, lo, hi)
            accepted = hand.move_finger(args.finger, args.angle, args.speed)
            log.info("%s → %.1f° a %.1f°/s", args.finger, accepted, min(args.speed, MAX_SPEED))
        while hand.is_moving():
            time.sleep(0.05)
        log.info("chegou; segurando %.0f s (Ctrl+C solta antes)", args.hold)
        time.sleep(args.hold)
    except KeyboardInterrupt:
        log.info("interrompido")
    finally:
        hand.close()


if __name__ == "__main__":
    main()
