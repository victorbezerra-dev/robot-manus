from __future__ import annotations

# Servo angles in degrees (0-180).
FINGERS: dict[str, dict] = {
    "medio": {"gpio": 12, "open": 20, "closed": 180},
    "minimo": {"gpio": 13, "open": 180, "closed": 20},
    "anelar": {"gpio": 18, "open": 20, "closed": 160},
    "indicador": {"gpio": 19, "open": 180, "closed": 15},
    "polegar": {"gpio": 26, "open": 180, "closed": 90},
}

# Average speed in degrees/s; the motion profile peaks at ~1.9x the average.
DEFAULT_SPEED = 100.0
MAX_SPEED = 180.0

# Pulse width in microseconds at 0 and 180 degrees.
MIN_PULSE_US = 500
MAX_PULSE_US = 2500
SERVO_FREQUENCY = 50

# 0 = open, 1 = closed.
POSE_CLOSURE: dict[str, dict[str, float]] = {
    "OPEN_HAND": {"medio": 0, "minimo": 0, "anelar": 0, "indicador": 0, "polegar": 0},
    "CLOSE_HAND": {"medio": 1, "minimo": 1, "anelar": 1, "indicador": 1, "polegar": 1},
    "PINCH": {"medio": 0, "minimo": 0, "anelar": 0, "indicador": 1, "polegar": 1},
    "POINT": {"medio": 1, "minimo": 1, "anelar": 1, "indicador": 0, "polegar": 1},
}
