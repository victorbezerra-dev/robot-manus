import argparse
import os
import time

from .bridge import AppBridge
from .config import BRIDGE_RETRY_S, NO_SAMPLES_S
from .session import AlphaSession
from .stream import EegStream

POLL_S = 0.03


def run_app():
    bridge = AppBridge("waiting")
    while not bridge.start():
        time.sleep(BRIDGE_RETRY_S)
    stream = EegStream.connect(wait=True)
    session = AlphaSession(stream.fs, bridge, app_mode=True)

    last_sample = time.monotonic()
    status_before_loss = None
    while True:
        if session.feed(stream.read()):
            last_sample = time.monotonic()
            if status_before_loss is not None:
                bridge.set_status(status_before_loss)
                status_before_loss = None
        elif status_before_loss is None and time.monotonic() - last_sample > NO_SAMPLES_S:
            print("Stream sem amostras: confira o EEG.")
            status_before_loss = bridge.status
            bridge.set_phase("waiting")
        time.sleep(POLL_S)


def run_window():
    from .plots import show_alpha

    bridge = AppBridge("calibrating")
    bridge.start()
    stream = EegStream.connect()
    show_alpha(stream, AlphaSession(stream.fs, bridge, app_mode=False))
    os._exit(0)


def run_signal():
    from .plots import show_signal

    show_signal(EegStream.connect())


def main():
    parser = argparse.ArgumentParser(prog="python -m eeg", description="Confirmação por ritmo alfa.")
    mode = parser.add_mutually_exclusive_group()
    mode.add_argument("--app", action="store_true", help="sem janela, controlado pelo app")
    mode.add_argument("--signal", action="store_true", help="mostra só o sinal bruto e o filtrado")
    args = parser.parse_args()
    if args.app:
        run_app()
    elif args.signal:
        run_signal()
    else:
        run_window()


if __name__ == "__main__":
    main()
