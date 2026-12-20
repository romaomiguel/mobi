// Converte o áudio do microfone (16 kHz) em pedaços PCM 16 bits de ~100 ms
class Captura extends AudioWorkletProcessor {
  constructor() {
    super();
    this.buffer = new Int16Array(1600);
    this.pos = 0;
  }
  process(inputs) {
    const canal = inputs[0] && inputs[0][0];
    if (!canal) return true;
    for (let i = 0; i < canal.length; i++) {
      const s = Math.max(-1, Math.min(1, canal[i]));
      this.buffer[this.pos++] = s < 0 ? s * 0x8000 : s * 0x7fff;
      if (this.pos === this.buffer.length) {
        this.port.postMessage(this.buffer.buffer.slice(0));
        this.pos = 0;
      }
    }
    return true;
  }
}
registerProcessor("captura", Captura);
