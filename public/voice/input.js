// Mono transport and an endpoint hint only. Never discard quiet consonants
// or turn a partial transcript into a command. Vosk still returns the final.
class VoiceInput extends AudioWorkletProcessor {
  constructor(options) {
    super();
    this.samples = new Float32Array(512);
    this.offset = this.quiet = this.voiced = 0;
    this.floor = .002;
    this.automatic = options.processorOptions?.handsFree;
    this.port.onmessage = ({ data }) => {
      if (data === 'flush') {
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
    for (let i = 0; i < channel.length; i++) {
      const x = channel[i];
      energy += x*x;
      this.samples[this.offset++] = x;
      if (this.offset === this.samples.length) {
        this.port.postMessage(this.samples, [this.samples.buffer]);
        this.samples = new Float32Array(512);
        this.offset = 0;
      }
    }
    if (!this.automatic) return true;
    const rms = Math.sqrt(energy/channel.length);
    if (rms > Math.max(.004, this.floor * 2.8)) {
      this.voiced += channel.length;
      this.quiet = 0;
    } else {
      this.quiet += channel.length;
      if (!this.voiced) this.floor += (Math.min(rms,.025)-this.floor)*.04;
      if (this.quiet >= sampleRate*.32 && this.voiced) {
        if (this.voiced >= sampleRate*.09) {
          this.port.postMessage({endpointMs:this.quiet*1000/sampleRate});
        }
        this.voiced = 0;
      }
    }
    return true;
  }
}
registerProcessor('voice-input', VoiceInput);
