from __future__ import annotations

import logging

from hand_config import MAX_PULSE_US, MIN_PULSE_US, SERVO_FREQUENCY

log = logging.getLogger("robotmanus.servos")


def angle_to_pulse_us(angle: float) -> int:
    angle = min(max(angle, 0.0), 180.0)
    return round(MIN_PULSE_US + angle / 180.0 * (MAX_PULSE_US - MIN_PULSE_US))


def open_header_chip(lg) -> int:
    for chip in range(16):
        try:
            handle = lg.gpiochip_open(chip)
        except lg.error:
            continue
        try:
            label = lg.gpio_get_chip_info(handle)[3]
        except lg.error:
            label = ""
        if "rp1" in label:
            log.info("GPIO: /dev/gpiochip%d (%s)", chip, label)
            return handle
        lg.gpiochip_close(handle)
    raise RuntimeError("chip de GPIO do Raspberry Pi 5 (pinctrl-rp1) não encontrado")


class LgpioServo:
    def __init__(self, lg, handle: int, gpio: int, initial_angle: float):
        self._lg = lg
        self._handle = handle
        self.gpio = gpio
        self._pulse_us: int | None = None
        lg.gpio_claim_output(handle, gpio, 0)
        self.angle = initial_angle

    @property
    def angle(self) -> float:
        return self._angle

    @angle.setter
    def angle(self, value: float) -> None:
        self._angle = value
        pulse = angle_to_pulse_us(value)
        if pulse != self._pulse_us:
            self._lg.tx_servo(self._handle, self.gpio, pulse, SERVO_FREQUENCY)
            self._pulse_us = pulse

    def detach(self) -> None:
        if self._pulse_us is not None:
            self._lg.tx_servo(self._handle, self.gpio, 0)
            self._pulse_us = None

    def close(self) -> None:
        self.detach()
        self._lg.gpio_free(self._handle, self.gpio)


class LgpioServoFactory:
    def __init__(self, lg=None):
        if lg is None:
            import lgpio as lg
        self._lg = lg
        self._handle = open_header_chip(lg)

    def __call__(self, gpio: int, initial_angle: float) -> LgpioServo:
        return LgpioServo(self._lg, self._handle, gpio, initial_angle)

    def close(self) -> None:
        self._lg.gpiochip_close(self._handle)
