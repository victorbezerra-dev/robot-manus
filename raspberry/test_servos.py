import unittest

from hand_config import FINGERS, MAX_SPEED, POSE_CLOSURE
from lgpio_servo import LgpioServoFactory, angle_to_pulse_us
from servos import ServoHand


class FakeServo:
    def __init__(self, gpio, initial_angle):
        self.gpio = gpio
        self.angle = initial_angle
        self.detached = False

    def detach(self):
        self.detached = True

    def close(self):
        pass


def hand(speed=10.0):
    return ServoHand(speed=speed, servo_factory=FakeServo, autostart=False)


def toward_closed(finger, degrees):
    cfg = FINGERS[finger]
    return cfg["open"] + (degrees if cfg["closed"] > cfg["open"] else -degrees)


class ServoHandTest(unittest.TestCase):
    def test_comeca_aberta_nos_pinos_configurados(self):
        h = hand()
        for name, cfg in FINGERS.items():
            self.assertEqual(h.servos[name].gpio, cfg["gpio"])
            self.assertEqual(h.servos[name].angle, cfg["open"])

    def test_angulo_fora_da_faixa_e_cortado(self):
        h = hand()
        lo, hi = h.limits("medio")
        self.assertEqual(h.move_finger("medio", 180), hi)
        self.assertEqual(h.move_finger("medio", 0), lo)

    def test_movimento_gradual_na_velocidade_pedida(self):
        h = hand()
        h.move_finger("medio", toward_closed("medio", 10), speed=10)
        h.step(0.5)
        self.assertAlmostEqual(h.servos["medio"].angle, toward_closed("medio", 5))
        self.assertTrue(h.is_moving())
        h.step(1.0)
        self.assertAlmostEqual(h.servos["medio"].angle, toward_closed("medio", 10))
        self.assertFalse(h.is_moving())

    def test_velocidade_limitada_ao_maximo(self):
        h = hand()
        h.move_finger("indicador", toward_closed("indicador", 60), speed=1000)
        duration = 60 / MAX_SPEED
        h.step(duration * 0.9)
        self.assertTrue(h.is_moving())
        h.step(duration * 0.2)
        self.assertFalse(h.is_moving())

    def test_perfil_suave_sai_devagar_e_chega_suave(self):
        h = hand()
        start, target = h.current["medio"], toward_closed("medio", 60)
        h.move_finger("medio", target, speed=60)
        moved = lambda: abs(h.current["medio"] - start) / 60
        h.step(0.1)
        self.assertLess(moved(), 0.05)
        h.step(0.4)
        self.assertAlmostEqual(moved(), 0.5)
        h.step(0.4)
        self.assertGreater(moved(), 0.95)
        h.step(0.2)
        self.assertEqual(h.current["medio"], target)

    def test_novo_comando_no_meio_parte_da_posicao_atual(self):
        h = hand()
        h.move_finger("medio", toward_closed("medio", 60), speed=60)
        h.step(0.5)
        middle = h.current["medio"]
        h.move_finger("medio", FINGERS["medio"]["open"], speed=60)
        h.step(0.01)
        self.assertLess(abs(h.current["medio"] - middle), 0.5)
        h.step(2)
        self.assertEqual(h.current["medio"], FINGERS["medio"]["open"])

    def test_velocidade_invalida(self):
        with self.assertRaises(ValueError):
            hand().move_finger("medio", 95, speed=0)

    def test_dedo_desconhecido(self):
        with self.assertRaises(ValueError):
            hand().move_finger("dedao_do_pe", 95)

    def test_poses_usam_a_faixa_configurada(self):
        h = hand()
        for pose, closure in POSE_CLOSURE.items():
            h.apply(pose)
            for finger, fraction in closure.items():
                cfg = FINGERS[finger]
                self.assertAlmostEqual(h.target[finger], cfg["open"] + fraction * (cfg["closed"] - cfg["open"]))

    def test_pose_move_todos_os_dedos_juntos(self):
        h = hand(speed=100)
        h.apply("CLOSE_HAND")
        longest = max(abs(cfg["closed"] - cfg["open"]) for cfg in FINGERS.values())
        duration = longest / 100
        h.step(duration / 2)
        for finger in FINGERS:
            cfg = FINGERS[finger]
            self.assertAlmostEqual((h.current[finger] - cfg["open"]) / (cfg["closed"] - cfg["open"]), 0.5)
        h.step(duration / 2 - 0.001)
        self.assertTrue(all(h.current[f] != FINGERS[f]["closed"] for f in FINGERS))
        h.step(0.002)
        self.assertTrue(all(h.current[f] == FINGERS[f]["closed"] for f in FINGERS))

    def test_pinca_fecha_so_indicador_e_polegar(self):
        h = hand()
        h.apply("PINCH")
        closed = {f for f in FINGERS if h.target[f] != FINGERS[f]["open"]}
        self.assertEqual(closed, {"indicador", "polegar"})

    def test_modo_referencia_libera_0_a_180_so_no_dedo_escolhido(self):
        h = ServoHand(servo_factory=FakeServo, autostart=False, limits_override={"anelar": (0.0, 180.0)})
        self.assertEqual(h.move_finger("anelar", 0), 0)
        self.assertEqual(h.move_finger("anelar", 180), 180)
        self.assertEqual(h.move_finger("anelar", 250), 180)
        lo, hi = hand().limits("medio")
        self.assertEqual(h.limits("medio"), (lo, hi))

    def test_so_os_dedos_pedidos_sao_ligados(self):
        h = ServoHand(fingers={"medio": FINGERS["medio"]}, servo_factory=FakeServo, autostart=False)
        self.assertEqual(list(h.servos), ["medio"])
        h.move_finger("medio", toward_closed("medio", 10))
        h.step(1)
        self.assertFalse(h.is_moving())

    def test_close_solta_os_servos(self):
        h = hand()
        h.close()
        self.assertTrue(all(s.detached for s in h.servos.values()))


class FakeLgpio:
    class error(Exception):
        pass

    def __init__(self, labels):
        self.labels = labels
        self.closed = []
        self.pulses = []
        self.claimed = set()
        self.freed = set()

    def gpiochip_open(self, chip):
        if chip not in self.labels:
            raise self.error("sem chip")
        return chip

    def gpio_get_chip_info(self, handle):
        return (0, 54, f"gpiochip{handle}", self.labels[handle])

    def gpiochip_close(self, handle):
        self.closed.append(handle)

    def gpio_claim_output(self, handle, gpio, level=0):
        self.claimed.add(gpio)

    def gpio_free(self, handle, gpio):
        self.freed.add(gpio)

    def tx_servo(self, handle, gpio, pulse_width, servo_frequency=50):
        self.pulses.append((gpio, pulse_width))


class LgpioBackendTest(unittest.TestCase):
    def test_conversao_em_microssegundos(self):
        self.assertEqual(angle_to_pulse_us(0), 500)
        self.assertEqual(angle_to_pulse_us(90), 1500)
        self.assertEqual(angle_to_pulse_us(180), 2500)
        self.assertEqual(angle_to_pulse_us(95), 1556)

    def test_encontra_o_chip_do_pi5_pelo_rotulo(self):
        lg = FakeLgpio({0: "pinctrl-bcm2712", 4: "pinctrl-rp1"})
        factory = LgpioServoFactory(lg)
        self.assertEqual(factory._handle, 4)
        self.assertIn(0, lg.closed)

    def test_sem_chip_do_pi5_falha_com_mensagem(self):
        with self.assertRaises(RuntimeError):
            LgpioServoFactory(FakeLgpio({0: "outro"}))

    def test_movimento_gradual_chega_ao_servo_em_passos_finos(self):
        lg = FakeLgpio({0: "pinctrl-rp1"})
        h = ServoHand(servo_factory=LgpioServoFactory(lg), autostart=False)
        lg.pulses.clear()
        target = toward_closed("medio", 10)
        h.move_finger("medio", target, speed=10)
        for _ in range(60):
            h.step(0.02)
        pulses = [p for g, p in lg.pulses if g == FINGERS["medio"]["gpio"]]
        self.assertGreaterEqual(len(set(pulses)), 40)
        diffs = [b - a for a, b in zip(pulses, pulses[1:])]
        self.assertTrue(all(d > 0 for d in diffs) or all(d < 0 for d in diffs))
        self.assertEqual(pulses[-1], angle_to_pulse_us(target))

    def test_nao_reenvia_pulso_igual(self):
        lg = FakeLgpio({0: "pinctrl-rp1"})
        h = ServoHand(servo_factory=LgpioServoFactory(lg), autostart=False)
        lg.pulses.clear()
        for _ in range(50):
            h.step(0.02)
        self.assertEqual(lg.pulses, [])

    def test_close_para_pulsos_libera_pinos_e_fecha_chip(self):
        lg = FakeLgpio({0: "pinctrl-rp1"})
        h = ServoHand(servo_factory=LgpioServoFactory(lg), autostart=False)
        h.close()
        gpios = {cfg["gpio"] for cfg in FINGERS.values()}
        self.assertEqual({g for g, p in lg.pulses if p == 0}, gpios)
        self.assertEqual(lg.freed, gpios)
        self.assertIn(0, lg.closed)


if __name__ == "__main__":
    unittest.main()
