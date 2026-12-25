import json
import threading

from .config import BRIDGE_HOST, BRIDGE_PORT


class AppBridge:
    def __init__(self, phase):
        self.clients = set()
        self.status = {"type": "status", "phase": phase}
        self._calibration_requested = threading.Event()

    def start(self):
        from websockets.sync.server import serve

        try:
            server = serve(self._handle, BRIDGE_HOST, BRIDGE_PORT)
        except OSError as error:
            print(f"AVISO: sem ponte para o app, porta {BRIDGE_PORT} indisponível ({error}).")
            return False
        threading.Thread(target=server.serve_forever, daemon=True).start()
        print(f"Ponte para o app em ws://{BRIDGE_HOST}:{BRIDGE_PORT}")
        return True

    def take_calibration_request(self):
        requested = self._calibration_requested.is_set()
        self._calibration_requested.clear()
        return requested

    def send(self, message):
        for socket in list(self.clients):
            try:
                socket.send(json.dumps(message))
            except Exception:
                self.clients.discard(socket)

    def set_status(self, status):
        self.status = status
        self.send(status)

    def set_phase(self, phase, **extras):
        self.set_status({"type": "status", "phase": phase, **extras})

    def _handle(self, socket):
        self.clients.add(socket)
        try:
            socket.send(json.dumps(self.status))
            for message in socket:
                if json.loads(message).get("type") == "calibrate":
                    self._calibration_requested.set()
        finally:
            self.clients.discard(socket)
