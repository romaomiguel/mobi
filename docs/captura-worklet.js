// Converte o áudio do microfone em pedaços PCM 16 bits, 16 kHz, de 100 ms.
// Se o aparelho não deixar abrir o microfone a 16 kHz, reamostra aqui (interpolação linear).
class Captura extends AudioWorkletProcessor {
  constructor() {
    super();
    this.passo = sampleRate / 16000; // quantas amostras de entrada por amostra de saída
    this.pos = 0;                    // posição fracionária na entrada
    this.anterior = 0;
    this.buffer = new Int16Array(1600);
    this.n = 0;
  }
  empurrar(s) {
    s = Math.max(-1, Math.min(1, s));
    this.buffer[this.n++] = s < 0 ? s * 0x8000 : s * 0x7fff;
    if (this.n === this.buffer.length) {
      this.port.postMessage(this.buffer.buffer.slice(0));
      this.n = 0;
    }
  }
  process(inputs) {
    const canal = inputs[0] && inputs[0][0];
    if (!canal) return true;
    if (this.passo === 1) {
      for (let i = 0; i < canal.length; i++) this.empurrar(canal[i]);
      return true;
    }
    // pos é relativa ao início deste bloco; -1 representa a última amostra do bloco anterior
    while (this.pos < canal.length) {
      const i = Math.floor(this.pos), f = this.pos - i;
      const a = i === 0 ? this.anterior : canal[i - 1];
      const b = canal[i];
      this.empurrar(a + (b - a) * f);
      this.pos += this.passo;
    }
    this.pos -= canal.length;
    this.anterior = canal[canal.length - 1];
    return true;
  }
}
registerProcessor("captura", Captura);
