// Batch mono frames before transferring them off the audio thread.
class VoiceInput extends AudioWorkletProcessor {
  constructor() {
    super();
    this.samples = new Float32Array(512);
    this.offset = 0;
    this.port.onmessage = ({ data }) => {
      if (data !== 'flush') return;
      if (this.offset) this.port.postMessage(this.samples.slice(0, this.offset));
      this.port.postMessage('flushed');
      this.finished = true;
    };
  }
  process(inputs) {
    if (this.finished) return false;
    const channel = inputs[0]?.[0];
    if (!channel) return true;
    for (const sample of channel) {
      this.samples[this.offset++] = sample;
      if (this.offset === this.samples.length) {
        this.port.postMessage(this.samples, [this.samples.buffer]);
        this.samples = new Float32Array(512);
        this.offset = 0;
      }
    }
    return true;
  }
}
registerProcessor('voice-input', VoiceInput);
