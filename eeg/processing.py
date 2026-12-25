import numpy as np
from scipy.signal import butter, iirnotch, sosfilt, sosfilt_zi, tf2sos, welch

from .config import ALPHA_BAND, FILTER_ORDER, HIGH_HZ, LOW_HZ, MAX_AMPLITUDE, NOTCH_HZ, TOTAL_BAND


def power_spectrum(x, fs):
    return welch(x, fs=fs, nperseg=int(fs))


def band(freqs, power, limits):
    return power[(freqs >= limits[0]) & (freqs <= limits[1])]


def alpha_ratio(freqs, power):
    total = band(freqs, power, TOTAL_BAND).sum()
    return band(freqs, power, ALPHA_BAND).sum() / total if total > 0 else 0.0


def drop_artifacts(x):
    return x[np.abs(x) < MAX_AMPLITUDE]


class StreamFilter:
    def __init__(self, fs, notch=True):
        self._sos = butter(FILTER_ORDER, [LOW_HZ, HIGH_HZ], btype="bandpass", fs=fs, output="sos")
        if notch:
            self._sos = np.vstack([tf2sos(*iirnotch(NOTCH_HZ, Q=30, fs=fs)), self._sos])
        self._state = None

    def apply(self, x):
        if self._state is None:
            self._state = sosfilt_zi(self._sos) * x[0]
        y, self._state = sosfilt(self._sos, x, zi=self._state)
        if not np.isfinite(self._state).all():
            self._state = None
            return None
        return y
