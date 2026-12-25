# Confirmação por EEG (ritmo alfa)

Com 1 canal de EEG, o `CONFIRM` pode vir do ritmo alfa: fechar os olhos por cerca de 3 s aumenta a
potência em 8-13 Hz, sem modelo treinado. NEXT/PREV continuam na câmera; teclado e botões seguem
disponíveis.

Eletrodos: canal 8 em Oz, referência e GND nos ossos atrás das orelhas.

## Uso

1. Instale as dependências: `pip install -r eeg/requirements.txt`.
2. Ligue o EEG e confira que a stream LSL `omniaxon_global` está ativa.
3. Rode `npm run dev` em `app/`. O Vite sobe `python -m eeg --app` e o encerra junto. Sem EEG, ele só espera a stream.
4. No app, marque **Confirmar pelo EEG**. A câmera deixa de confirmar nesse modo, para o mesmo gesto
   não disparar duas vezes.
5. Para cada pessoa, clique em **Calibrar** e siga os bipes por 30 s. O painel mostra o sinal
   filtrado, a separação, a razão alfa com o limiar e o espectro.

Sem o app, na raiz do projeto (feche o `npm run dev` antes, porque os dois usam a mesma porta):

```bash
python -m eeg            # calibra ao iniciar e mostra os gráficos
python -m eeg --signal   # mostra só o sinal bruto e o filtrado
```

Stream, canal, filtros e tempos ficam em `eeg/config.py`.

## Como funciona

A cada 250 ms, o script mede a razão entre a potência em 8-13 Hz e em 4-30 Hz numa janela de 2 s. A
calibração alterna olhos abertos e fechados e põe o limiar no meio das duas medianas. O `CONFIRM`
dispara quando a razão fica 1 s acima do limiar, uma vez por fechamento.

O navegador não lê LSL, então o script conversa com `app/src/input/EegProvider.ts` por
`ws://127.0.0.1:8766`: envia o `CONFIRM`, a fase da calibração e as medidas, e recebe o pedido de calibrar.

Testado em uma pessoa e sem contagem de acertos; a confiabilidade ainda não foi medida.

## Prototipação no OpenViBE

Usamos o [OpenViBE](https://openvibe.inria.fr) Designer 3.7.0 para prototipar e testar o processamento
do EEG antes de escrever o detector em Python.

![Cenário do OpenViBE com o canal 8 dividido em sinal cru, sinal filtrado e banda beta](images/openvibe-scenario.png)

| Caminho | Para que serviu |
|---|---|
| EEG cru | conferir os eletrodos e a qualidade do sinal |
| EEG filtrado, 1 a 35 Hz | ver a diferença entre olhos abertos e fechados |
| Beta médio, 15 a 20 Hz | experimento com a banda beta: filtro, divisão em épocas, médias e exportação por LSL |

A versão final usa o ritmo alfa, com filtro de 1 a 30 Hz, e não depende do OpenViBE.
