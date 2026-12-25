import json
import unittest

from protocol import Session


def pose(seq, name="PINCH"):
    return json.dumps({"v": 1, "type": "pose", "seq": seq, "pose": name})


class SessionTest(unittest.TestCase):
    def test_pose_valida(self):
        reply, applied = Session().handle(pose(1), now=10.0)
        self.assertEqual(reply, {"v": 1, "type": "ack", "seq": 1, "ok": True})
        self.assertEqual(applied, "PINCH")

    def test_ping_responde_pong_sem_mover(self):
        reply, applied = Session().handle(json.dumps({"v": 1, "type": "ping", "seq": 1}), now=0)
        self.assertEqual(reply["type"], "pong")
        self.assertIsNone(applied)

    def test_seq_repetido_ou_antigo_recusado(self):
        s = Session()
        s.handle(pose(5), now=0)
        for seq in (5, 3):
            reply, applied = s.handle(pose(seq), now=10)
            self.assertFalse(reply["ok"])
            self.assertIsNone(applied)

    def test_pose_desconhecida_recusada(self):
        reply, applied = Session().handle(pose(1, "SELF_DESTRUCT"), now=0)
        self.assertFalse(reply["ok"])
        self.assertIsNone(applied)

    def test_limite_de_taxa(self):
        s = Session(min_pose_interval=0.25)
        self.assertEqual(s.handle(pose(1), now=1.0)[1], "PINCH")
        self.assertIsNone(s.handle(pose(2), now=1.1)[1])
        self.assertEqual(s.handle(pose(3), now=1.3)[1], "PINCH")

    def test_mensagens_invalidas(self):
        for text in ("não é json", "[]", json.dumps({"v": 2, "seq": 1}), json.dumps({"v": 1, "type": "pose"})):
            reply, applied = Session().handle(text, now=0)
            self.assertFalse(reply["ok"], text)
            self.assertIsNone(applied)


if __name__ == "__main__":
    unittest.main()
