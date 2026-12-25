import threading


def beep(frequency, repeats=1):
    threading.Thread(target=_play, args=(frequency, repeats), daemon=True).start()


def _play(frequency, repeats):
    try:
        import winsound
    except ImportError:
        print("\a", end="", flush=True)
        return
    for _ in range(repeats):
        winsound.Beep(frequency, 150)
