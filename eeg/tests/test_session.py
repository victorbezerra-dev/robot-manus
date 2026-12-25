import json
import unittest
from unittest.mock import patch

import numpy as np

from eeg.bridge import AppBridge
from eeg.detector import AlphaDetector, Thresholds, compute_thresholds
from eeg.processing import StreamFilter, alpha_ratio, drop_artifacts, power_spectrum
from eeg.session import AlphaSession

FS = 250


def eeg(seconds, alpha, seed=0):
    t = np.arange(int(seconds * FS)) / FS
    noise = np.random.default_rng(seed).normal(0, 10, t.size)
    return noise + alpha * np.sin(2 * np.pi * 10 * t)


class FakeSocket:
    def __init__(self):
        self.messages = []

    def send(self, text):
        self.messages.append(json.loads(text))

    def of_type(self, kind):
        return [m for m in self.messages if m["type"] == kind]


class ProcessingTest(unittest.TestCase):
    def test_alpha_increases_ratio(self):
        weak, strong = (alpha_ratio(*power_spectrum(eeg(2, a), FS)) for a in (0, 40))
        self.assertGreater(strong, weak + 0.3)

    def test_flat_signal_has_zero_ratio(self):
        self.assertEqual(alpha_ratio(*power_spectrum(np.zeros(500), FS)), 0.0)

    def test_artifacts_are_dropped(self):
        np.testing.assert_array_equal(drop_artifacts(np.array([1.0, np.nan, 1e9, -2.0])), [1.0, -2.0])

    def test_filter_is_continuous_between_blocks(self):
        x = eeg(2, 20)
        blocks = StreamFilter(FS)
        joined = np.concatenate([blocks.apply(part) for part in np.split(x, 10)])
        np.testing.assert_allclose(joined, StreamFilter(FS).apply(x))


class DetectorTest(unittest.TestCase):
    def setUp(self):
        self.detector = AlphaDetector(Thresholds(high=0.5, low=0.3, separation=3))

    def test_needs_ratio_to_drop_before_arming(self):
        self.assertFalse(any(self.detector.update(0.8, t) for t in range(10)))

    def test_triggers_once_per_closure(self):
        self.detector.update(0.1, 0)
        hits = [t for t in np.arange(1, 8, 0.25) if self.detector.update(0.8, t)]
        self.assertEqual(hits, [2.0])

    def test_short_closure_is_ignored(self):
        self.detector.update(0.1, 0)
        self.assertFalse(self.detector.update(0.8, 1))
        self.assertFalse(self.detector.update(0.1, 1.5))
        self.assertFalse(self.detector.update(0.8, 2.25))

    def test_thresholds_sit_between_medians(self):
        thresholds = compute_thresholds([0.1, 0.2, 0.3], [0.5, 0.6, 0.7])
        self.assertAlmostEqual(thresholds.high, 0.4)
        self.assertAlmostEqual(thresholds.low, 0.3)


@patch("eeg.session.beep", lambda *_: None)
@patch("builtins.print", lambda *_, **__: None)
class SessionTest(unittest.TestCase):
    def setUp(self):
        self.bridge = AppBridge("waiting")
        self.socket = FakeSocket()
        self.bridge.clients.add(self.socket)
        self.session = AlphaSession(FS, self.bridge, app_mode=True)

    def calibrate(self, closed_alpha):
        self.bridge._calibration_requested.set()
        self.session.feed(eeg(2, 0))
        for cycle in range(3):
            self.session.feed(eeg(5, 0, seed=cycle))
            self.session.feed(eeg(5, closed_alpha, seed=cycle + 10))
        self.session.feed(eeg(3, 0))

    def test_calibrates_then_confirms(self):
        self.calibrate(closed_alpha=40)
        self.assertEqual(self.bridge.status["phase"], "ready")
        self.assertEqual(self.socket.of_type("confirm"), [])
        self.session.feed(eeg(5, 40))
        self.assertEqual(len(self.socket.of_type("confirm")), 1)

    def test_no_alpha_reports_weak(self):
        self.calibrate(closed_alpha=0)
        self.assertEqual(self.bridge.status["phase"], "weak")
        self.assertIsNone(self.session.detector)

    def test_publishes_the_latest_samples(self):
        self.session.feed(eeg(3, 0)[: 12 * 62])
        latest = self.socket.of_type("metrics")[-1]["signal"]
        self.assertEqual(latest, [round(v, 2) for v in list(self.session._window)[-62::2]])

    def test_stays_idle_until_requested(self):
        self.session.feed(eeg(5, 0))
        self.assertEqual(self.bridge.status["phase"], "idle")

    def test_disconnect_cancels_calibration(self):
        self.bridge._calibration_requested.set()
        self.session.feed(eeg(3, 0))
        self.assertEqual(self.bridge.status["phase"], "calibrating")
        self.bridge.clients.clear()
        self.session.feed(eeg(1, 0))
        self.assertEqual(self.bridge.status["phase"], "idle")

    def test_no_usable_samples(self):
        self.assertFalse(self.session.feed(np.empty(0)))
        self.assertFalse(self.session.feed(np.array([np.nan])))


if __name__ == "__main__":
    unittest.main()
