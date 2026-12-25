"""
App ↔ Pi protocol, one JSON message per WebSocket frame.

  app → Pi   {"v":1,"type":"pose","seq":7,"pose":"PINCH"}
             {"v":1,"type":"ping","seq":8}                      (heartbeat, ~1 per second)
  Pi  → app  {"v":1,"type":"hello","driver":"simulated","poses":[...]}   (on connect)
             {"v":1,"type":"ack","seq":7,"ok":true}
             {"v":1,"type":"ack","seq":7,"ok":false,"error":"..."}
             {"v":1,"type":"pong","seq":8}
"""

from __future__ import annotations

import json
from dataclasses import dataclass, field

PROTOCOL_VERSION = 1
POSES = ("OPEN_HAND", "CLOSE_HAND", "PINCH", "POINT")


@dataclass
class Session:
    min_pose_interval: float = 0.25
    last_seq: int = 0
    last_pose_at: float = field(default=-1e9)

    def handle(self, text: str, now: float) -> tuple[dict, str | None]:
        try:
            msg = json.loads(text)
        except (TypeError, ValueError):
            return error_reply(None, "json inválido"), None
        if not isinstance(msg, dict) or msg.get("v") != PROTOCOL_VERSION:
            return error_reply(None, "versão de protocolo não suportada"), None

        seq = msg.get("seq")
        if not isinstance(seq, int) or isinstance(seq, bool):
            return error_reply(None, "seq ausente"), None
        if seq <= self.last_seq:
            return error_reply(seq, "seq repetido ou antigo"), None
        self.last_seq = seq

        kind = msg.get("type")
        if kind == "ping":
            return {"v": PROTOCOL_VERSION, "type": "pong", "seq": seq}, None
        if kind != "pose":
            return error_reply(seq, "tipo desconhecido"), None

        pose = msg.get("pose")
        if pose not in POSES:
            return error_reply(seq, "pose desconhecida"), None
        if now - self.last_pose_at < self.min_pose_interval:
            return error_reply(seq, "comandos rápidos demais"), None
        self.last_pose_at = now
        return {"v": PROTOCOL_VERSION, "type": "ack", "seq": seq, "ok": True}, pose


def error_reply(seq: int | None, error: str) -> dict:
    return {"v": PROTOCOL_VERSION, "type": "ack", "seq": seq, "ok": False, "error": error}
