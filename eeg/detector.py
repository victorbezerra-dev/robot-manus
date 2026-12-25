from dataclasses import dataclass

import numpy as np

from .config import HOLD_S, REFRACTORY_S


@dataclass(frozen=True)
class Thresholds:
    high: float
    low: float
    separation: float


def compute_thresholds(open_ratios, closed_ratios):
    open_median, closed_median = np.median(open_ratios), np.median(closed_ratios)
    deviation = np.sqrt((np.var(open_ratios) + np.var(closed_ratios)) / 2)
    gap = closed_median - open_median
    return Thresholds(
        high=open_median + 0.5 * gap,
        low=open_median + 0.25 * gap,
        separation=gap / deviation if deviation > 0 else 0.0,
    )


class AlphaDetector:
    def __init__(self, thresholds):
        self.thresholds = thresholds
        self._above_since = None
        self._last_trigger = -np.inf
        self._armed = False

    def update(self, ratio, t):
        if ratio < self.thresholds.low:
            self._armed = True
        if ratio < self.thresholds.high:
            self._above_since = None
            return False
        if not self._armed or t - self._last_trigger < REFRACTORY_S:
            return False
        if self._above_since is None:
            self._above_since = t
        if t - self._above_since < HOLD_S:
            return False
        self._above_since = None
        self._armed = False
        self._last_trigger = t
        return True

    def release(self):
        self._above_since = None
