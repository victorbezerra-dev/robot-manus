import numpy as np

from .config import CHANNEL_NAME, FALLBACK_CHANNEL, STREAM_NAME


class EegStream:
    def __init__(self, inlet):
        info = inlet.info()
        self._inlet = inlet
        self.fs = info.nominal_srate()
        self._column = find_channel(info)
        if self._column >= info.channel_count():
            raise RuntimeError(f"A stream tem só {info.channel_count()} canais; canal {FALLBACK_CHANNEL} não existe.")
        print(f"Conectado: {info.name()} | {self.fs:.0f} Hz | usando a coluna {self._column + 1} da stream")

    @classmethod
    def connect(cls, wait=False):
        from pylsl import StreamInlet, resolve_byprop

        print(f"Procurando stream '{STREAM_NAME}'...")
        streams = resolve_byprop("name", STREAM_NAME, timeout=10)
        while wait and not streams:
            streams = resolve_byprop("name", STREAM_NAME, timeout=2)
        if not streams:
            raise RuntimeError(f"Stream '{STREAM_NAME}' não encontrada.")
        return cls(StreamInlet(streams[0], max_buflen=60))

    def read(self):
        samples, _ = self._inlet.pull_chunk(timeout=0.0, max_samples=int(self.fs))
        return np.asarray(samples)[:, self._column] if samples else np.empty(0)


def find_channel(info):
    channel = info.desc().child("channels").child("channel")
    labels = []
    while not channel.empty():
        labels.append(channel.child_value("label"))
        channel = channel.next_sibling("channel")
    normalized = [label.strip().lower() for label in labels]
    if CHANNEL_NAME.lower() in normalized:
        return normalized.index(CHANNEL_NAME.lower())
    print(f"AVISO: '{CHANNEL_NAME}' não está na stream {labels}; usando a posição {FALLBACK_CHANNEL}.")
    return FALLBACK_CHANNEL - 1
