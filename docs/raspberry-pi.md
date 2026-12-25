# Raspberry Pi (cabo USB)

```
PC (Chrome + RobotManus) ══ cabo USB-C ══▶ Raspberry Pi 5 (receiver.py) ──GPIO──▶ motores
   câmera, gestos, interface     WebSocket      valida, responde, aciona
```

O Pi 5 usa o modo gadget oficial (`rpi-usb-gadget`): pelo cabo ligado na **USB-C de
alimentação** do Pi, ele aparece no PC como uma placa de rede e fica em `10.12.194.1`. O Pi
passa a ser alimentado pelo PC; se reiniciar sozinho, troque de porta ou de cabo (precisa
transmitir dados).

**1. No Pi (Raspberry Pi OS Trixie, com internet só nesta etapa):**

```bash
sudo apt update
sudo apt install -y rpi-usb-gadget python3-websockets python3-gpiozero python3-lgpio
sudo rpi-usb-gadget on
sudo reboot
```

**2. No PC (Windows):** instale o driver `rpi-usb-gadget-driver-setup.exe` da página de
[releases](https://github.com/raspberrypi/rpi-usb-gadget/releases). Ligue o cabo e teste com
`ping 10.12.194.1`.

**3. Copie o receptor para o Pi** (no PowerShell do PC, na pasta do projeto; troque `pi` pelo
seu usuário do Pi):

```bash
scp -r raspberry pi@10.12.194.1:~/robotmanus
```

**4. Rode o receptor no Pi** (por SSH: `ssh pi@10.12.194.1`):

```bash
cd ~/robotmanus
python3 receiver.py                        # driver simulado: só mostra os comandos
python3 receiver.py --driver leds          # acende um LED por pose (GPIO 17, 27, 22, 23)
python3 receiver.py --driver servos        # move os servos dos dedos (ver "Servos" abaixo)
python3 receiver.py --safe-pose OPEN_HAND  # ao perder o sinal, abre a mão (padrão: manter)
```

**5. No app:** painel **Saída** → *Raspberry Pi (cabo USB)*. O endereço padrão é
`ws://10.12.194.1:8765`. O indicador fica verde quando o Pi responde; confirme um movimento e veja
o comando chegar no terminal do Pi.

**Para iniciar sozinho quando o Pi ligar** (ajuste usuário e caminhos no arquivo se não for `pi`):

```bash
sudo cp ~/robotmanus/robotmanus-receiver.service /etc/systemd/system/
sudo systemctl daemon-reload
sudo systemctl enable --now robotmanus-receiver
journalctl -u robotmanus-receiver -f       # acompanhar os comandos
```

**Regras do receptor:**
- um único app conectado por vez;
- só aceita páginas servidas em `localhost:5173`/`4173` (outros sites abertos no PC não conseguem
  mandar comandos; use `--allow-origin` para acrescentar);
- só as quatro poses conhecidas, com número de sequência crescente e no máximo uma pose a cada
  250 ms;
- escuta só no IP do cabo USB (`--host` para mudar);
- **watchdog**: o app manda um sinal por segundo; se o Pi ficar 3 s sem receber nada (cabo
  solto, app fechado, PC travado), ele derruba a conexão e executa a ação segura (`--safe-pose`).
  O app reconecta sozinho.

O que é mais seguro ao perder o sinal (manter a posição ou abrir a mão) depende do uso: abrir
pode soltar um objeto, manter pode prender a mão. Por isso o padrão é manter, e você escolhe
com `--safe-pose`.

O protocolo (uma mensagem JSON por envio) está descrito em `app/src/output/protocol.ts` e no topo
de `raspberry/protocol.py`.

## Servos

Configuração em `raspberry/hand_config.py`:

| Dedo | GPIO | Pino físico |
|---|---|---|
| médio | 12 | 32 |
| mínimo | 13 | 33 |
| anelar | 18 | 12 |
| indicador | 19 | 35 |
| polegar | 26 | 37 |

- `move_finger(dedo, angulo, velocidade)` leva o dedo até o ângulo **aos poucos**, na velocidade
  pedida em graus/s. O ângulo é cortado na faixa `[open, closed]` do dedo, e a velocidade em
  `MAX_SPEED`.
- **Faixas atuais** (aberto → fechado, ajustadas nos testes com a mão): 20° → 180° no médio; 20° → 160° no
  anelar; 180° → 20° no mínimo; 180° → 15° no indicador; 180° → 90° no polegar. Se um dedo fechar no sentido contrário, troque `open` e `closed`.
- **Movimento natural:** perfil de "mínimo solavanco" (o dedo sai devagar, acelera e chega
  suave), a 100°/s em média nas poses (~1 s para abrir ou fechar) e no máximo 180°/s.
  `--speed` muda a velocidade média.
- As poses dizem quanto cada dedo fecha (0 = aberto, 1 = fechado) em `POSE_CLOSURE`.
- Teste um dedo sem o app (pare o receptor antes, porque os dois usam os mesmos pinos):

  ```bash
  python3 servos.py medio 100 --speed 5
  python3 servos.py --pose CLOSE_HAND
  ```
- **Referência de ângulo:** `--raw` leva um servo a um ângulo absoluto (0–180°), ignorando a faixa
  segura do dedo. Serve para ver onde ficam o 0°, o 90° e o 180° de cada servo ao montar os
  braços. Solte o braço do servo ou o tendão do dedo antes:

  ```bash
  python3 servos.py anelar 0 --raw --speed 10
  ```

Cuidados:
- Ao iniciar, o programa não sabe onde cada servo está: todos vão direto para o ângulo `open`,
  sem controle de velocidade. Deixe a mão perto de aberta antes de ligar.
- Servos com **fonte própria** (nunca pelo 5 V do Pi), com o GND da fonte ligado ao GND do Pi.
- Os pulsos são gerados com `lgpio.tx_servo`, em microssegundos (resolução de ~0,1°). **Não use
  `AngularServo` do gpiozero no Pi 5**: na versão 2.0.1 ele arredonda o pulso para 1% do período
  (200 µs, ~18°), e o servo só recebe saltos grandes e fica zumbindo, sem conseguir se mover.
- O sinal é gerado por software, então pode haver um pouco de tremor. Se incomodar, a alternativa
  é PWM por hardware (GPIO 12, 13, 18 e 19 têm; o 26 não) ou uma placa PCA9685.
- **MG996R** puxa até ~2,5 A cada um ao forçar. Para 5 servos, use fonte de 5–6 V com **pelo
  menos 5 A** (ideal 10 A). Fonte fraca também faz o servo zumbir sem força.
- Servo forçado contra um objeto (mão fechada segurando algo) esquenta e pode queimar: não há
  medição de corrente nem limite de força ainda.
- No Pi 5, `RPi.GPIO` não funciona; o código usa `lgpio` direto para os servos.
