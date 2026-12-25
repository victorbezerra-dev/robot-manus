from collections import deque

import matplotlib.pyplot as plt
import numpy as np
from matplotlib.animation import FuncAnimation

from .config import ALPHA_BAND, FILTER_ORDER, HIGH_HZ, LOW_HZ, STEP_S
from .processing import StreamFilter, band, drop_artifacts

REFRESH_MS = 30
RATIO_HISTORY_S = 15
SIGNAL_HISTORY_S = 10


def _animate(figure, update):
    animation = FuncAnimation(figure, update, interval=REFRESH_MS, blit=False, cache_frame_data=False)
    plt.show()
    return animation


def show_alpha(stream, session):
    figure, (psd_axis, ratio_axis) = plt.subplots(2, 1, figsize=(11, 6))
    figure.canvas.manager.set_window_title("Ritmo alfa")
    (psd_line,) = psd_axis.semilogy([], [], color="tab:blue")
    psd_axis.axvspan(*ALPHA_BAND, color="tab:orange", alpha=0.2)
    psd_axis.set(xlim=(LOW_HZ, HIGH_HZ), xlabel="Frequência (Hz)", ylabel="Potência")
    (ratio_line,) = ratio_axis.plot([], [], color="tab:orange")
    ratio_axis.set(xlim=(-RATIO_HISTORY_S, 0), ylim=(0, 1), xlabel="Tempo (s)", ylabel="Razão alfa")
    high_line = ratio_axis.axhline(0, color="tab:red", ls="--", lw=1, visible=False)
    low_line = ratio_axis.axhline(0, color="tab:gray", ls="--", lw=1, visible=False)
    for axis in (psd_axis, ratio_axis):
        axis.grid(alpha=0.3)
    figure.tight_layout()

    ratios = deque(maxlen=int(RATIO_HISTORY_S / STEP_S))

    def on_measurement(freqs, power, ratio):
        ratios.append(ratio)
        psd_line.set_data(freqs, power)
        visible = band(freqs, power, (LOW_HZ, HIGH_HZ))
        psd_axis.set_ylim(visible.min() / 2, visible.max() * 2)
        ratio_line.set_data(np.arange(-len(ratios) + 1, 1) * STEP_S, ratios)

    session.on_measurement(on_measurement)

    def update(_):
        session.feed(stream.read())
        detector = session.detector
        for line, name in ((high_line, "high"), (low_line, "low")):
            line.set_visible(detector is not None)
            if detector is not None:
                line.set_ydata([getattr(detector.thresholds, name)] * 2)
        current = "" if session.last_ratio is None else f"Razão: {session.last_ratio:.2f} | "
        ratio_axis.set_title(f"{current}Confirmações: {session.confirmations}")

    _animate(figure, update)


def show_signal(stream):
    size = int(SIGNAL_HISTORY_S * stream.fs)
    time_axis = np.linspace(-SIGNAL_HISTORY_S, 0, size)
    stream_filter = StreamFilter(stream.fs, notch=False)
    figure, axes = plt.subplots(2, 1, sharex=True, figsize=(11, 6))
    figure.canvas.manager.set_window_title("Sinal do EEG")
    titles = ("Bruto", f"Butterworth ordem {FILTER_ORDER}, {LOW_HZ}-{HIGH_HZ} Hz")
    buffers = [deque([0.0] * size, maxlen=size) for _ in axes]
    lines = []
    for axis, buffer, title, color in zip(axes, buffers, titles, ("tab:gray", "tab:blue")):
        lines += axis.plot(time_axis, buffer, lw=0.8, color=color)
        axis.set(title=title, ylabel="Amplitude")
        axis.grid(alpha=0.3)
    axes[-1].set_xlabel("Tempo (s)")
    figure.tight_layout()

    def update(_):
        raw = drop_artifacts(stream.read())
        filtered = stream_filter.apply(raw) if raw.size else None
        if filtered is None:
            return
        for axis, buffer, line, values in zip(axes, buffers, lines, (raw, filtered)):
            buffer.extend(values)
            line.set_ydata(buffer)
            low, high = np.min(buffer), np.max(buffer)
            margin = (high - low) * 0.1 or 1.0
            axis.set_ylim(low - margin, high + margin)

    _animate(figure, update)
