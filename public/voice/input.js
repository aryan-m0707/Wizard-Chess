// Mono transport with anti-aliased decimation to ~16 kHz, pre-roll silence
// gating (zero IPC/WASM load during silence with zero onset clipping), optional
// in-worklet int16-range scaling (eliminates main-thread buffer.map copy),
// batched chunking, and Phase 12F adaptive endpoint hints.
class VoiceInput extends AudioWorkletProcessor {
  constructor(options) {
    super();
    const opts = options?.processorOptions || {};
    this.downsample = Math.max(1, Math.floor(sampleRate / 16000));
    this.outRate = Math.round(sampleRate / this.downsample);
    this.scale = opts.prescaled ? 32768 : 1;
    this.chunkSize = Math.max(512, Math.min(4096, Math.round(opts.chunkSamples || 2048)));
    this.automatic = !!opts.handsFree;
    this.silenceGate = opts.silenceGate !== false;
    // Keep ~384 ms of pre-roll audio in a single reused ring buffer so soft
    // initial consonants (f, s, h, b, d, p, t) are never clipped when waking.
    const preRollMs = typeof opts.preRollMs === 'number' ? opts.preRollMs : 384;
    const preRollCap = Math.max(this.chunkSize, Math.round(this.outRate * (preRollMs / 1000)));
    this.preRoll = this.silenceGate ? new Float32Array(preRollCap) : null;
    this.preWrite = 0;
    this.preCount = 0;
    this.samples = new Float32Array(this.chunkSize);
    this.offset = 0;
    this.quiet = 0;
    this.voiced = 0;
    this.hangover = 0;
    this.cooldown = 0;
    this.accum = 0;
    this.accumCount = 0;
    this.floor = 0.002;
    this.streaming = !this.silenceGate;
    this.sentReady = false;
    this.finished = false;
    this.hangoverSamples = Math.round(sampleRate * 0.05);
    this.cooldownSamples = Math.round(sampleRate * 0.25);
    this.shortSpeechSamples = sampleRate * 0.70;
    this.shortWaitSamples = sampleRate * 0.76;
    this.longWaitSamples = sampleRate * 0.54;
    this.minVoicedSamples = sampleRate * 0.09;
    this.port.postMessage({ sampleRate: this.outRate });
    this.port.onmessage = ({ data }) => {
      if (data === 'flush') {
        if (this.accumCount) {
          this.pushActive((this.accum / this.accumCount) * this.scale);
          this.accum = 0;
          this.accumCount = 0;
        }
        if (this.streaming && this.offset > 0) {
          const tail = this.samples.slice(0, this.offset);
          this.port.postMessage(tail, [tail.buffer]);
          this.offset = 0;
        }
        this.port.postMessage('flushed');
      }
      this.finished = true;
    };
  }

  flushPreRoll() {
    const count = this.preCount;
    if (!count || !this.preRoll) return;
    const out = new Float32Array(count);
    const cap = this.preRoll.length;
    const start = count < cap ? 0 : this.preWrite;
    if (start === 0) {
      out.set(this.preRoll.subarray(0, count));
    } else {
      const firstLen = cap - start;
      out.set(this.preRoll.subarray(start, cap), 0);
      out.set(this.preRoll.subarray(0, this.preWrite), firstLen);
    }
    this.preWrite = 0;
    this.preCount = 0;
    this.port.postMessage(out, [out.buffer]);
  }

  flushPartialActive() {
    if (this.offset <= 0) return;
    const tail = this.samples.slice(0, this.offset);
    this.port.postMessage(tail, [tail.buffer]);
    this.offset = 0;
  }

  pushPreRoll(scaled) {
    const buf = this.preRoll;
    buf[this.preWrite] = scaled;
    this.preWrite = (this.preWrite + 1) % buf.length;
    if (this.preCount < buf.length) this.preCount++;
  }

  pushActive(scaled) {
    this.samples[this.offset++] = scaled;
    if (this.offset === this.chunkSize) {
      this.port.postMessage(this.samples, [this.samples.buffer]);
      this.samples = new Float32Array(this.chunkSize);
      this.offset = 0;
    }
  }

  process(inputs) {
    if (this.finished) return false;
    const channel = inputs[0]?.[0];
    if (!channel) return true;
    if (!this.sentReady) {
      this.sentReady = true;
      this.port.postMessage({ ready: true, sampleRate: this.outRate });
    }

    const len = channel.length;
    let energy = 0;
    for (let i = 0; i < len; i++) {
      const x = channel[i];
      energy += x * x;
    }
    const rms = Math.sqrt(energy / len);
    // Wake slightly earlier than endpoint threshold so soft initial consonants
    // never get clipped when exiting silence-gated mode.
    const onsetThreshold = Math.max(0.0032, this.floor * 2.1);
    const holdThreshold = Math.max(0.0042, this.floor * 2.6);
    const speechNow = this.streaming ? rms > holdThreshold : rms > onsetThreshold;

    if (this.silenceGate && !this.streaming) {
      if (speechNow) {
        this.streaming = true;
        this.cooldown = 0;
        this.quiet = 0;
        this.voiced = 0;
        this.hangover = this.hangoverSamples;
        this.flushPreRoll();
      } else {
        this.floor += (Math.min(rms, 0.025) - this.floor) * 0.04;
      }
    }

    const k = this.downsample;
    const scale = this.scale;
    if (this.streaming) {
      if (k === 1) {
        for (let i = 0; i < len; i++) this.pushActive(channel[i] * scale);
      } else {
        for (let i = 0; i < len; i++) {
          this.accum += channel[i];
          this.accumCount++;
          if (this.accumCount === k) {
            this.pushActive((this.accum / k) * scale);
            this.accum = 0;
            this.accumCount = 0;
          }
        }
      }
    } else {
      if (k === 1) {
        for (let i = 0; i < len; i++) this.pushPreRoll(channel[i] * scale);
      } else {
        for (let i = 0; i < len; i++) {
          this.accum += channel[i];
          this.accumCount++;
          if (this.accumCount === k) {
            this.pushPreRoll((this.accum / k) * scale);
            this.accum = 0;
            this.accumCount = 0;
          }
        }
      }
      return true;
    }

    if (!this.automatic) return true;

    if (speechNow) {
      this.voiced += len;
      this.hangover = this.hangoverSamples;
      this.quiet = 0;
      this.cooldown = 0;
    } else if (this.hangover > 0) {
      this.hangover -= len;
    } else if (this.voiced > 0) {
      this.quiet += len;
      // Preserve Phase 12F adaptive pause windows: short 1-2 word bursts (<700 ms)
      // get 760 ms vs 540 ms so natural pauses stay in one utterance.
      const waitSamples = this.voiced < this.shortSpeechSamples
        ? this.shortWaitSamples : this.longWaitSamples;
      if (this.quiet >= waitSamples) {
        if (this.voiced >= this.minVoicedSamples) {
          // Deliver the last buffered samples before signaling endpointMs so
          // retrieveFinalResult() always sees the final consonant.
          this.flushPartialActive();
          this.port.postMessage({ endpointMs: (this.quiet * 1000) / sampleRate });
        }
        this.voiced = 0;
        if (this.silenceGate) {
          this.cooldown = this.cooldownSamples;
        }
      }
    } else {
      this.floor += (Math.min(rms, 0.025) - this.floor) * 0.04;
      if (this.silenceGate) {
        if (this.cooldown > 0) {
          this.cooldown -= len;
          if (this.cooldown <= 0) {
            // Re-enter silence-gated mode once the short post-endpoint tail ends.
            this.flushPartialActive();
            this.streaming = false;
            this.preWrite = 0;
            this.preCount = 0;
            this.quiet = 0;
          }
        }
      }
    }
    return true;
  }
}
registerProcessor('voice-input', VoiceInput);
