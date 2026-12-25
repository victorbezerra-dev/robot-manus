# Arquitetura

```
câmera ─┐
teclado ─┤                                              ┌─ SimulatedAdapter
botões ──┼─ NEXT/PREV/CONFIRM ─▶ seleção ─▶ execute() ──┤
EEG ─────┘                                              └─ WebSocketAdapter ─▶ Raspberry Pi
```

| Pasta | Responsabilidade |
|---|---|
| `app/src/input/` | contrato `InputProvider` e provedores de teclado, botões e EEG |
| `app/src/vision/` | câmera e MediaPipe (único lugar que importa `@mediapipe`) |
| `app/src/gesture/` | calibração, classificação e máquinas de estados, sem MediaPipe nem DOM |
| `app/src/movements/` | movimentos e lógica de seleção, pura |
| `app/src/output/` | contrato `ProsthesisAdapter`, protocolo e adaptadores |
| `app/src/settings/` | persistência no navegador |
| `app/src/shared/` | emissor de eventos e socket |
| `app/src/ui/` | componentes React |
| `eeg/` | leitura LSL, detecção do ritmo alfa e ponte com o app |
| `raspberry/` | receptor, protocolo, drivers e controle dos servos |

`App.tsx` liga os provedores ao `useMovementControl`, que faz a seleção, o histórico e a execução.

**Nova entrada:** implemente `InputProvider` (`app/src/input/types.ts`) e adicione a instância a
`connectProviders([...])` em `App.tsx`.

**Nova saída:** implemente `ProsthesisAdapter`. O app só chama `execute()` após um CONFIRM.

## Máquinas de estados

Comum aos dois esquemas (`recognizer.ts`): rosto perdido cancela o gesto e bloqueia; salto de
frames > 500 ms cancela; após comando ou cancelamento exige neutro contínuo por 200 ms.

**Piscadela** (`WinkStateMachine.ts`) — neutro = os dois olhos abertos (a direção do olhar é ignorada):

```
ready ──só olho dir. fechado──▶ winking(NEXT) ─ ≥ winkMs: arma ─ reabre ─▶ NEXT
      ──só olho esq. fechado──▶ winking(PREV) ─ ≥ winkMs: arma ─ reabre ─▶ PREV
      ──dois olhos fechados──▶ eyes_closed   ─ ≥ 1 s: arma ─── reabre ─▶ CONFIRM
                                 (reabriu antes de 1 s = piscada, ignorada; > 4 s cancela)
```

Detalhes: numa piscada normal um olho costuma fechar um instante antes do outro; uma
"piscadela" curta que vira fechamento dos dois olhos é tratada como fechamento, não como
NEXT/PREV. Piscadela armada que termina com os dois olhos fechados é cancelada como ambígua.
O classificador testa piscadela antes de fechamento, porque o olho aberto costuma se contrair
um pouco durante a piscadela.

**Olhar lateral** (`GazeStateMachine.ts`):

```
no_tracking ──rosto──▶ waiting_neutral ──neutro ≥ neutralMs──▶ ready
     ▲                       ▲                                 │  │
     │ rosto perdido         │ comando emitido / cancelamento  │  │
     │ (de qualquer estado)  │                                 │  │
     │                 looking_right ◀──────olhar à direita─────┘  │
     │                 (arma após lookRightMs; NEXT ao voltar ao centro)
     │                 eyes_closed ◀────────olhos fechados─────────┘
     │                 (arma após closeMs; CONFIRM após reabrir; piscada curta é ignorada;
     │                  > maxCloseMs cancela)
```

Nos dois esquemas:

- Durações medidas por timestamp (`performance.now()`), nunca por contagem de frames.
- Olhar mantido à direita não repete o comando: só a volta ao centro dispara, uma vez.
- Após cada comando, exige neutro estável antes do próximo.
- Rosto perdido cancela o gesto em curso e bloqueia comandos; **ausência de rosto nunca é
  interpretada como olhos fechados**. Um intervalo entre frames > 500 ms (aba em segundo plano)
  também cancela.

## Sinais oculares e espelhamento

- **Fechamento**: `min(eyeBlinkLeft, eyeBlinkRight)` — exige os dois olhos fechados — normalizado
  entre as referências calibradas de aberto e fechado.
- **Olhar horizontal**: duas estimativas, cada uma normalizada pela calibração (0 = centro,
  1 = direita calibrada):
  - posição da íris (landmarks 468/473) projetada entre os cantos de cada olho;
  - `eyeLookOut/eyeLookIn` (olho direito "para fora" + olho esquerdo "para dentro").

  São indicadores **relativos**, não coordenadas do olhar na tela.
- Os blendshapes `*Left/*Right` referem-se ao lado **anatômico** do usuário e se invertem com
  imagem espelhada. Por isso o modelo recebe sempre o **frame original**; o espelhamento existe
  só na prévia (CSS). Além disso, o sentido de "direita" é definido pela calibração, e não por
  uma suposição sobre o sinal.
