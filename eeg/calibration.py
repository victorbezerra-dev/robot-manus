from .config import CALIBRATION_CYCLES, EYES_CLOSED_S, EYES_OPEN_S, SETTLE_S


class Calibration:
    def __init__(self):
        self._phases = [("open", EYES_OPEN_S), ("closed", EYES_CLOSED_S)] * CALIBRATION_CYCLES
        self._index = -1
        self._phase_start = 0.0
        self.ratios = {"open": [], "closed": []}

    @property
    def finished(self):
        return self._index >= len(self._phases)

    def update(self, ratio, t):
        if self._index >= 0:
            eyes, duration = self._phases[self._index]
            elapsed = t - self._phase_start
            if elapsed < duration:
                if elapsed >= SETTLE_S:
                    self.ratios[eyes].append(ratio)
                return None
        self._index += 1
        self._phase_start = t
        return None if self.finished else self._phases[self._index][0]
