// Mono transport with anti-aliased decimation to ~16 kHz, batched chunking
// to reduce main-thread/worker IPC overhead, and adaptive endpoint hints.
class VoiceInput extends AudioWorkletProcessor {
  constructor(options) {
    super();
    this.downsample = Math.max(1, Math.floor(sampleRate / 16000));
    this.outRate = Math.round(sampleRate / this.downsample);
    // ~64 ms chunks at 16 kHz (1024 samples) cut worker/JSON IPC by 3-6x on mobile.
    this.samples = new Float32Array(1024);
    this.offset = this.quiet = this.voiced = this.hangover = 0;
    this.accum = this.accumCount = 0;
    this.floor = .002;
    this.automatic = options.processorOptions?.handsFree;
    this.port.postMessage({ sampleRate: this.outRate });
    this.port.onmessage = ({ data }) => {
      if (data === 'flush') {
        if (this.accumCount) {
          this.samples[this.offset++] = this.accum / this.accumCount;
          this.accum = this.accumCount = 0;
        }
        if (this.offset) this.port.postMessage(this.samples.slice(0, this.offset));
        this.port.postMessage('flushed');
      }
      this.finished = true;
    };
  }
  process(inputs) {
    if (this.finished) return false;
    const channel = inputs[0]?.[0];
    if (!channel) return true;
    let energy = 0;
    const k = this.downsample;
    for (let i = 0; i < channel.length; i++) {
      const x = channel[i];
      energy += x * x;
      this.accum += x;
      this.accumCount++;
      if (this.accumCount === k) {
        this.samples[this.offset++] = this.accum / k;
        this.accum = this.accumCount = 0;
        if (this.offset === this.samples.length) {
          this.port.postMessage(this.samples, [this.samples.buffer]);
          this.samples = new Float32Array(1024);
          this.offset = 0;
        }
      }
    }
    if (!this.automatic) return true;
    const rms = Math.sqrt(energy / channel.length);
    if (rms > Math.max(.0042, this.floor * 2.6)) {
      this.voiced += channel.length;
      this.hangover = Math.round(sampleRate * .05);
      this.quiet = 0;
    } else if (this.hangover > 0) {
      this.hangover -= channel.length;
    } else {
      this.quiet += channel.length;
      if (!this.voiced) this.floor += (Math.min(rms, .025) - this.floor) * .04;
      // Give short 1-2 word bursts (~<700ms) extra pause room (760ms vs 540ms) so
      // natural pauses between piece, file and rank are captured as one utterance.
      const waitSamples = this.voiced < sampleRate * .70 ? sampleRate * .76 : sampleRate * .54;
      if (this.quiet >= waitSamples && this.voiced) {
        if (this.voiced >= sampleRate * .09) {
          this.port.postMessage({ endpointMs: this.quiet * 1000 / sampleRate });
        }
        this.voiced = 0;
      }
    }
    return true;
  }
}
registerProcessor('voice-input', VoiceInput);
