#!/usr/bin/env python3

from __future__ import annotations

import argparse
import asyncio
import json
import logging
import time

from drivers import DRIVERS
from protocol import POSES, PROTOCOL_VERSION, Session, error_reply

DEFAULT_ORIGINS = (
    "http://localhost:5173",
    "http://127.0.0.1:5173",
    "http://localhost:4173",
    "http://127.0.0.1:4173",
)

log = logging.getLogger("robotmanus")


class Receiver:
    def __init__(self, driver, watchdog: float, safe_pose: str | None) -> None:
        self.driver = driver
        self.watchdog = watchdog
        self.safe_pose = safe_pose
        self.client = None

    def safe_action(self, reason: str) -> None:
        if self.safe_pose:
            log.warning("%s → ação segura: %s", reason, self.safe_pose)
            self.driver.apply(self.safe_pose)
        else:
            log.warning("%s → mantendo a posição atual (sem --safe-pose)", reason)

    async def handler(self, ws) -> None:
        peer = getattr(ws, "remote_address", None)
        if self.client is not None:
            log.warning("conexão recusada de %s: já existe um app conectado", peer)
            await ws.close(code=1013, reason="ocupado: outro app conectado")
            return

        self.client = ws
        session = Session()
        log.info("app conectado: %s", peer)
        try:
            await ws.send(json.dumps({"v": PROTOCOL_VERSION, "type": "hello", "driver": self.driver.name, "poses": POSES}))
            while True:
                try:
                    text = await asyncio.wait_for(ws.recv(), timeout=self.watchdog)
                except asyncio.TimeoutError:
                    self.safe_action(f"sem sinal do app por {self.watchdog:.1f} s")
                    await ws.close(code=1011, reason="watchdog")
                    return
                reply, pose = session.handle(text, time.monotonic())
                if pose:
                    try:
                        self.driver.apply(pose)
                    except Exception as err:
                        log.exception("falha ao aplicar pose")
                        reply = error_reply(reply["seq"], f"falha no driver: {err}")
                elif not reply.get("ok", True):
                    log.warning("comando recusado: %s", reply.get("error"))
                await ws.send(json.dumps(reply))
        except Exception as err:
            log.info("conexão encerrada (%s)", type(err).__name__)
            self.safe_action("app desconectado")
        finally:
            if self.client is ws:
                self.client = None


def origin_check(allowed: list[str]):
    warned: set[str | None] = set()

    def process_request(connection, request):
        origin = request.headers.get("Origin")
        if origin in allowed:
            return None
        if origin not in warned:
            warned.add(origin)
            log.warning(
                "conexão recusada da página %s: origem não permitida. Abra o app em http://localhost:5173 "
                "(não pelo link de túnel/encaminhamento do VS Code) ou rode com --allow-origin %s",
                origin,
                origin,
            )
        return connection.respond(403, "origem não permitida\n")

    return process_request


async def serve(args) -> None:
    from websockets.asyncio.server import serve as ws_serve

    driver = DRIVERS[args.driver](args)
    receiver = Receiver(driver, args.watchdog, args.safe_pose)
    origins = list(DEFAULT_ORIGINS) + list(args.allow_origin or [])
    try:
        async with ws_serve(receiver.handler, args.host, args.port, process_request=origin_check(origins)):
            log.info("ouvindo em ws://%s:%d (driver: %s)", args.host, args.port, driver.name)
            log.info("origens permitidas: %s", ", ".join(origins))
            await asyncio.Future()
    finally:
        driver.close()


def main() -> None:
    parser = argparse.ArgumentParser(description="Receptor de comandos do RobotManus.")
    parser.add_argument("--host", default="10.12.194.1", help="IP para escutar (padrão: IP do Pi no cabo USB)")
    parser.add_argument("--port", type=int, default=8765)
    parser.add_argument("--driver", choices=sorted(DRIVERS), default="simulated")
    parser.add_argument(
        "--speed", type=float, default=None, help="servos: graus por segundo nas poses (padrão e limite em servos.py)"
    )
    parser.add_argument("--watchdog", type=float, default=3.0, help="segundos sem mensagem até a ação segura")
    parser.add_argument("--safe-pose", choices=POSES, default=None, help="pose ao perder o sinal (padrão: manter)")
    parser.add_argument("--allow-origin", action="append", help="origem extra permitida (pode repetir)")
    args = parser.parse_args()

    logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(message)s")
    logging.getLogger("websockets").setLevel(logging.WARNING)
    try:
        asyncio.run(serve(args))
    except KeyboardInterrupt:
        pass


if __name__ == "__main__":
    main()
