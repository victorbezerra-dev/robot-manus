from collections import deque

import numpy as np

from .beep import beep
from .calibration import Calibration
from .config import MIN_SEPARATION, PLOT_HZ, STEP_S, WINDOW_S
from .detector import AlphaDetector, compute_thresholds
from .processing import StreamFilter, alpha_ratio, band, drop_artifacts, power_spectrum


class AlphaSession:
    def __init__(self, fs, bridge, app_mode):
        self.fs = fs
        self.detector = None
        self.confirmations = 0
        self.last_ratio = None
        self._bridge = bridge
        self._app_mode = app_mode
        self._filter = StreamFilter(fs)
        self._window = deque(maxlen=int(WINDOW_S * fs))
        self._step = int(STEP_S * fs)
        self._sample_count = 0
        self._calibration = None if app_mode else Calibration()
        self._measurement_listeners = []
        if app_mode:
            bridge.set_phase("idle")

    def on_measurement(self, listener):
        self._measurement_listeners.append(listener)

    def feed(self, samples):
        x = drop_artifacts(samples)
        if x.size == 0:
            return False
        filtered = self._filter.apply(x)
        if filtered is None:
            print("Filtro instável: reiniciando.")
            self._window.clear()
            return True
        for value in filtered:
            self._window.append(value)
            self._sample_count += 1
            if self._sample_count % self._step == 0 and len(self._window) == self._window.maxlen:
                self._measure(self._sample_count / self.fs)
        return True

    def _measure(self, t):
        if self._bridge.take_calibration_request():
            self._restart_calibration()
        if self._app_mode and not self._bridge.clients:
            self._pause()
            return

        freqs, power = power_spectrum(np.asarray(self._window), self.fs)
        ratio = alpha_ratio(freqs, power)
        self.last_ratio = ratio
        self._publish_metrics(freqs, power, ratio)
        for listener in self._measurement_listeners:
            listener(freqs, power, ratio)

        if self.detector is not None:
            self._detect(ratio, t)
        elif self._calibration is not None and not self._calibration.finished:
            self._calibrate(ratio, t)

    def _publish_metrics(self, freqs, power, ratio):
        latest = list(self._window)[-self._step :]
        self._bridge.send({
            "type": "metrics",
            "ratio": round(float(ratio), 3),
            "threshold": round(float(self.detector.thresholds.high), 3) if self.detector else None,
            "spectrum": [float(f"{v:.4g}") for v in band(freqs, power, (1, 30))],
            "signal": [round(float(v), 2) for v in latest[:: max(1, round(self.fs / PLOT_HZ))]],
        })

    def _detect(self, ratio, t):
        if not self.detector.update(ratio, t):
            return
        self.confirmations += 1
        print(f"CONFIRM #{self.confirmations} (t={t:.1f} s, razão={ratio:.2f})")
        beep(1200, 2)
        self._bridge.send({"type": "confirm"})

    def _calibrate(self, ratio, t):
        eyes = self._calibration.update(ratio, t)
        if eyes is not None:
            print(f"Calibração: {'ABRA' if eyes == 'open' else 'FECHE'} os olhos")
            beep(1200 if eyes == "open" else 500)
            self._bridge.set_phase("calibrating", eyes=eyes)
        if self._calibration.finished:
            self._finish_calibration()

    def _finish_calibration(self):
        ratios = self._calibration.ratios
        thresholds = compute_thresholds(ratios["open"], ratios["closed"])
        separation = round(float(thresholds.separation), 1)
        print(
            f"Razão abertos={np.median(ratios['open']):.2f} | fechados={np.median(ratios['closed']):.2f} | "
            f"separação={separation}"
        )
        beep(1200, 3)
        if thresholds.separation < MIN_SEPARATION:
            print("Sinal fraco: confira o eletrodo e calibre de novo.")
            self._bridge.set_phase("weak", separation=separation)
            return
        print(f"Pronto. Limiar={thresholds.high:.2f}. Feche os olhos por 2-3 s para confirmar.")
        self.detector = AlphaDetector(thresholds)
        self._bridge.set_phase("ready", separation=separation)

    def _restart_calibration(self):
        print("Calibração pedida pelo app.")
        self.detector = None
        self._calibration = Calibration()
        self._bridge.set_phase("calibrating")

    def _pause(self):
        if self._calibration is not None and not self._calibration.finished:
            print("Calibração cancelada: app desconectado.")
            self._calibration = None
            self._bridge.set_phase("idle")
        if self.detector is not None:
            self.detector.release()
