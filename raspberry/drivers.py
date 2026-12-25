from __future__ import annotations

import logging

log = logging.getLogger("robotmanus")


class SimulatedDriver:
    name = "simulated"

    def apply(self, pose: str) -> None:
        log.info("[simulado] pose → %s", pose)

    def close(self) -> None:
        pass


class LedDriver:
    name = "leds"
    PINS = {"OPEN_HAND": 17, "CLOSE_HAND": 27, "PINCH": 22, "POINT": 23}

    def __init__(self) -> None:
        from gpiozero import LED

        self.leds = {pose: LED(pin) for pose, pin in self.PINS.items()}

    def apply(self, pose: str) -> None:
        for name, led in self.leds.items():
            led.value = name == pose
        log.info("[leds] pose → %s (GPIO%d)", pose, self.PINS[pose])

    def close(self) -> None:
        for led in self.leds.values():
            led.off()
            led.close()


def _servo_driver(args):
    from servos import ServoHand

    return ServoHand() if args.speed is None else ServoHand(speed=args.speed)


DRIVERS = {
    "simulated": lambda args: SimulatedDriver(),
    "leds": lambda args: LedDriver(),
    "servos": _servo_driver,
}
