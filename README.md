# RobotManus

**A robotic hand controlled by eye gestures and brain signals.**

RobotManus lets a person choose and execute hand movements without using their hands. A webcam
recognizes winks and eye closure, an optional EEG channel detects the alpha rhythm that appears when
the eyes close, and a Raspberry Pi 5 drives five servos, one per finger.

The project was developed for and presented at the **Technology Week (Semana de Tecnologia) of the
Federal Institute of Rondônia (IFRO), Porto Velho Calama Campus**, in Porto Velho, Rondônia, Brazil.

> [!WARNING]
> This is a research prototype, not a medical device. Accuracy and reliability have not been
> measured. Do not use it with a prosthesis attached to a person's body.

![RobotManus interface: the selected and confirmed movements, the command history, and the EEG panel with the filtered signal, the alpha ratio and the spectrum](docs/images/app.png)

*The web interface confirming movements by EEG. When the eyes close, the filtered signal grows, the alpha ratio rises above the dashed threshold, and the selected movement (yellow) is confirmed (green). This screenshot uses a synthetic EEG signal and the hand simulator.*

## Demo

<!-- VIDEO: edit this file on GitHub and drag the .mp4 here, or replace the line below with:
[![Watch the demo](https://img.youtube.com/vi/VIDEO_ID/maxresdefault.jpg)](https://youtu.be/VIDEO_ID) -->

*Demo video coming soon.*

## Contents

- [What we built](#what-we-built)
- [How it works](#how-it-works)
- [Hardware](#hardware)
- [Getting started](#getting-started)
- [Using the app](#using-the-app)
- [Confirming with EEG](#confirming-with-eeg)
- [Connecting the robotic hand](#connecting-the-robotic-hand)
- [Project structure](#project-structure)
- [Tests](#tests)
- [Limitations](#limitations)
- [Authors](#authors)
- [Citation](#citation)
- [License](#license)

## What we built

- **A web interface** where the user browses four hand movements (open, close, pinch and point) and
  confirms one of them.
- **An eye gesture recognizer** that runs entirely in the browser, with a calibration for each user
  and two control schemes: winks or sideways gaze.
- **An EEG detector** that confirms a movement from the alpha rhythm, using a single channel and no
  trained model.
- **A receiver for the Raspberry Pi** that validates every command and moves the fingers smoothly
  within safe limits.
- **A simulator**, so the whole interface can be tried without a camera, an EEG or a robotic hand.

Video is processed locally and no frame leaves the computer. Only confirmed commands are sent to the
Raspberry Pi.

## How it works

```mermaid
flowchart LR
    cam[Webcam] --> eyes[Eye gesture recognition]
    eeg[EEG device] -- LSL --> alpha[Alpha rhythm detection]
    kb[Keyboard and buttons] --> sel
    eyes -- NEXT / PREV / CONFIRM --> sel[Movement selection]
    alpha -- CONFIRM --> sel
    sel --> sim[Simulator]
    sel -- WebSocket over USB-C --> pi[Raspberry Pi 5]
    pi --> servos[5 servos]
```

Every input produces the same three commands: `NEXT`, `PREV` and `CONFIRM`. The rest of the system
does not need to know where a command came from.

### Eye gestures

MediaPipe Face Landmarker extracts the eye signals from each video frame. They are normalized with
the user's calibration (0 = open, 1 = closed) and passed to a state machine that measures time, not
frames, so results do not depend on the camera's frame rate.

**Wink scheme (default).** Left and right refer to the user's own face, not to the image.

| Command | Gesture |
|---|---|
| `NEXT` | close only the **right** eye for at least 300 ms, then open it |
| `PREV` | close only the **left** eye for at least 300 ms, then open it |
| `CONFIRM` | close **both** eyes for at least 1 s, then open them |

**Gaze scheme.** An alternative for people who cannot wink each eye separately.

| Command | Gesture |
|---|---|
| `NEXT` | look to your right for at least 400 ms, then back to the center |
| `CONFIRM` | close both eyes for at least 900 ms, then open them |

Three rules reduce accidental commands:

- Normal blinks are too short to count.
- Losing the face cancels the gesture and is never treated as closed eyes.
- After each command, the user must return to a neutral state before starting another one.

### Alpha rhythm

Closing the eyes increases brain activity between 8 and 13 Hz over the back of the head. Every
250 ms, the detector takes the last 2 s of signal and computes how much of the power is in that band:

$$r = \frac{P_{8-13\,\text{Hz}}}{P_{4-30\,\text{Hz}}}$$

A 30 s calibration alternates open and closed eyes and finds the median ratio of each state,
$m_{open}$ and $m_{closed}$. They define two thresholds:

$$T_{high} = m_{open} + 0.5\,(m_{closed} - m_{open}) \qquad T_{low} = m_{open} + 0.25\,(m_{closed} - m_{open})$$

`CONFIRM` fires when the ratio stays above $T_{high}$ for 1 s. The detector then waits until the ratio
falls below $T_{low}$, so each eye closure confirms only once. Calibration is rejected when the two
states are too similar: the difference between the medians must be at least 1.5 times the pooled
standard deviation.

Before this step, the signal goes through a 60 Hz notch filter and a fifth-order Butterworth
band-pass filter from 1 to 30 Hz.

### Prototyping with OpenViBE

We used [OpenViBE](https://openvibe.inria.fr) Designer 3.7.0 to prototype and test the EEG processing
before writing our own detector. The scenario below selects channel 8 of the Omniaxon and splits it
into three paths:

- the raw signal, to check the electrodes and the signal quality;
- the signal filtered from 1 to 35 Hz, to see how it changes when the eyes open and close;
- an experiment with the beta band (15 to 20 Hz), which is filtered, divided into epochs, averaged and
  exported over LSL.

<img src="docs/images/openvibe-scenario.png" alt="OpenViBE scenario: acquisition client, channel 8 selector, raw and filtered signal displays, and a 15 to 20 Hz band path exported over LSL" width="560">

The final system uses the alpha rhythm instead of the beta band and runs the detector in Python, so
OpenViBE is not needed to use RobotManus.

### Finger movement

Each finger follows a minimum-jerk profile, starting and stopping smoothly:

$$s(t) = 10t^3 - 15t^4 + 6t^5, \quad 0 \le t \le 1$$

All fingers in a pose start and finish together. Angles are limited to a safe range for each finger,
and the average speed is limited to 180°/s.

## Hardware

| Item | Needed for |
|---|---|
| Computer with a webcam | eye gestures |
| EEG device that streams over [LSL](https://labstreaminglayer.org) | confirming with EEG (optional) |
| Raspberry Pi 5 and a USB-C data cable | robotic hand (optional) |
| Robotic hand with 5 servos and an external 5–6 V supply | robotic hand (optional) |

![Omniaxon EEG device with its numbered gold-plated electrodes and reference electrode](docs/images/omniaxon-eeg.jpg)

*The Omniaxon EEG device used in the project, with its numbered electrodes and reference (R).*

![The robotic hand and forearm with its tendons and green servo pulleys, wired through a breadboard to the Raspberry Pi](docs/images/robotic-hand.jpg)

*The robotic hand: servos in the forearm pull the tendons that move the fingers, and a breadboard connects them to the Raspberry Pi.*

<img src="docs/images/robotic-arm.jpg" alt="The full robotic arm seen from the other side, with the servo wires going to the breadboard" width="420">

*The full arm and the servo wiring.*

![The robotic hand open on the left and with its fingers flexed on the right, next to the Raspberry Pi](docs/images/hand-poses.jpg)

*The hand open (left) and with its fingers flexed (right), next to the Raspberry Pi.*

## Getting started

You need [Node.js](https://nodejs.org) 18 or later and a recent version of Chrome, Edge or Firefox.

```bash
git clone https://github.com/victorbezerra-dev/robot-manus.git
cd robot-manus/app
npm install
npm run dev
```

Open <http://localhost:5173>. The first run downloads the face model (about 3.8 MB); after that, the
app works offline. The browser only allows camera access on `localhost` or HTTPS.

The development server also tries to start the EEG program. If Python or its packages are not
installed, you will see an error in the terminal, but the rest of the app works normally.

## Using the app

The interface is in Portuguese. Labels appear below as they do on the screen.

1. Click **Iniciar** (Start) and allow camera access.
2. Click **Calibrar** (Calibrate) and follow the instructions. Beeps mark the start and end of each
   step, because your eyes will be closed in some of them.
3. Browse the movements with `NEXT` and `PREV`, then use `CONFIRM` to execute the selected one.
4. Click **Pausar** (Pause) to stop and release the camera.

The calibration is saved in the browser. Repeat it if you change position, lighting, camera or control
scheme.

You can also use the on-screen buttons or the keyboard, with no camera:

| Command | Keys |
|---|---|
| `NEXT` | `→` or `N` |
| `PREV` | `←` or `P` |
| `CONFIRM` | `Enter`, `Space` or `C` |

The control scheme, gesture times and thresholds can be changed under **Configurações** (Settings).
The defaults are starting points for experiments, not validated values.

## Confirming with EEG

You need Python 3 and an EEG device that streams over LSL.

1. From the project root, install the packages:

   ```bash
   pip install -r eeg/requirements.txt
   ```

2. Place the channel 8 electrode at Oz (center of the back of the head), and the reference and ground
   on the bones behind the ears.
3. Start the LSL stream. The expected name is `omniaxon_global`; change the stream, channel or filter
   settings in [`eeg/config.py`](eeg/config.py).
4. Run `npm run dev` inside `app/`. The EEG program starts with it.
5. In the app, select **Confirmar pelo EEG** (Confirm with EEG) and click **Calibrar**. Follow the
   beeps for 30 s.
6. When the panel shows **Pronto** (Ready), close your eyes for 2 to 3 s to confirm a movement.

In this mode the camera still handles `NEXT` and `PREV`, but no longer confirms, so one eye closure
cannot trigger two commands.

To view the signal without the app, stop the development server and run one of these from the project
root:

```bash
python -m eeg            # calibration, spectrum and alpha ratio
python -m eeg --signal   # raw and filtered signal
```

## Connecting the robotic hand

The Raspberry Pi 5 connects to the computer with a USB-C cable and appears as a network device at
`10.12.194.1`.

> [!CAUTION]
> Power the servos from an external supply, never from the Pi's 5 V pin, and connect both grounds. On
> startup every servo jumps to its open position, so leave the hand almost open before turning it on.

1. On the Raspberry Pi, with internet access:

   ```bash
   sudo apt update
   sudo apt install -y rpi-usb-gadget python3-websockets python3-gpiozero python3-lgpio
   sudo rpi-usb-gadget on
   sudo reboot
   ```

2. On Windows, install the driver from the
   [rpi-usb-gadget releases](https://github.com/raspberrypi/rpi-usb-gadget/releases). Connect the
   cable and check it with `ping 10.12.194.1`.
3. From the project root, copy the receiver to the Pi. Replace `pi` with your user name:

   ```bash
   scp -r raspberry pi@10.12.194.1:~/robotmanus
   ```

4. On the Pi, start with the simulated driver, which only prints the commands. Then use the servos:

   ```bash
   cd ~/robotmanus
   python3 receiver.py
   python3 receiver.py --driver servos
   ```

5. In the app, open **Saída** (Output) and choose **Raspberry Pi (cabo USB)**.

| Finger | GPIO | Physical pin |
|---|---|---|
| Thumb | 26 | 37 |
| Index | 19 | 35 |
| Middle | 12 | 32 |
| Ring | 18 | 12 |
| Little | 13 | 33 |

Pins, angle limits, speeds and poses are in [`raspberry/hand_config.py`](raspberry/hand_config.py).
Adjust them for your own hand before moving it, one finger at a time:

```bash
python3 servos.py medio 100 --speed 30
```

The receiver accepts one app at a time and rejects unknown poses, repeated messages and commands sent
too quickly. If it receives nothing for 3 s, it closes the connection and keeps the current position,
or moves to the pose set with `--safe-pose`.

The [full Raspberry Pi guide](docs/raspberry-pi.md) (in Portuguese) covers automatic startup, servo
tests and power requirements.

## Project structure

| Folder | Runs on | Contents |
|---|---|---|
| [`app/`](app) | browser | interface, camera and eye gesture recognition (React and TypeScript) |
| [`eeg/`](eeg) | computer | EEG acquisition and alpha rhythm detection (Python) |
| [`raspberry/`](raspberry) | Raspberry Pi | command receiver and servo control (Python) |
| [`docs/`](docs) | | detailed guides in Portuguese |

More details, in Portuguese: [architecture](docs/arquitetura.md),
[Raspberry Pi and servos](docs/raspberry-pi.md) and [EEG](docs/eeg.md).

## Tests

```bash
# inside app/
npm test
npm run typecheck
npm run build

# from the project root
python -m unittest discover -s eeg/tests -t .
python -m unittest discover -s raspberry
```

The tests need no camera, EEG or servos. They use synthetic signals, so they check the logic, not how
well the system works with real people.

## Limitations

- Success rate, false positives and response time have not been measured.
- EEG confirmation has been tried with only one person, and not everyone produces a clear alpha rhythm.
- Lighting, glasses, reflections and head movement affect eye gesture recognition.
- Not everyone can wink each eye separately, and repeated long closures are tiring.
- An involuntary closure of both eyes, such as from drowsiness, can trigger `CONFIRM`.
- The servos have no current or force sensing, so a blocked finger can overheat its servo.

Before any use on a person, the system would need user studies, force and current limits, a physical
emergency stop, and review under the ethical and regulatory rules for medical devices.

## Authors

The degrees and courses below are from the Federal Institute of Rondônia (*Instituto Federal de Rondônia*,
IFRO), a public education institution in Brazil.

- **João Victor Bezerra da Silva**: bachelor's degree in Control and Automation Engineering and
  technical diploma in Information Technology (*Técnico em Informática*)
- **Adriano Estevam Couto**: bachelor's degree in Control and Automation Engineering
- **Hilary Sashenka Feitoza Martinez**: technical diploma in Building Construction
  (*Técnico em Edificações*) and undergraduate student in Control and Automation Engineering

### Professors

We thank the IFRO professors who were part of this project:

- **José Diogo Forte de Oliveira Luna**
- **Kariston Dias Alves**
- **Rafael Pissinati de Souza**

## Citation

If you use this project or build on its ideas, please cite it. GitHub's **Cite this repository** button
uses the data in [`CITATION.cff`](CITATION.cff), or you can use:

```bibtex
@software{robotmanus,
  author  = {da Silva, João Victor Bezerra and Couto, Adriano Estevam and Martinez, Hilary Sashenka Feitoza},
  title   = {{RobotManus}: a robotic hand controlled by eye gestures and {EEG} alpha rhythm},
  url     = {https://github.com/victorbezerra-dev/robot-manus},
  license = {GPL-3.0-only}
}
```

## License

Copyright © 2026 João Victor Bezerra da Silva, Adriano Estevam Couto and Hilary Sashenka Feitoza Martinez.

Licensed under the [GNU General Public License v3.0](LICENSE). If you distribute this project or a
modified version, you must keep the authors' credits as described in [`NOTICE`](NOTICE) and share the
source code under the same license.
