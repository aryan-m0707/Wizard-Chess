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
    this.onset = 0;
    this.span = 0;
    // Estimate the speech envelope separately from the permissive onset
    // gate. Never trim samples sent to Kaldi. Quiet lead-in and room tone
    // otherwise look like missing words in the final coverage check.
    this.firstStrong = this.lastStrong = this.strong = 0;
    this.windowSamples = 0;
    this.low = Infinity;
    this.high = 0;
    this.accum = 0;
    this.accumCount = 0;
    this.floor = 0.001;
    this.streaming = !this.silenceGate;
    this.sentReady = false;
    this.finished = false;
    this.hangoverSamples = Math.round(sampleRate * 0.05);
    this.shortSpeechSamples = sampleRate * .7;
    this.shortWaitSamples = sampleRate * .92;
    this.longWaitSamples = sampleRate * .54;
    this.minVoicedSamples = sampleRate * .06;
    // Defer quiet audio after the decoder has enough trailing context.
    // Replay it in order if speech resumes, discard only at a true endpoint.
    this.pause = new Float32Array(Math.ceil(this.outRate * 1.05));
    this.pauseCount = 0;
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
    // A sustained noise floor can start after capture begins. Track its
    // lower envelope even while streaming, without learning speech peaks.
    this.low = Math.min(this.low, rms);
    this.high = Math.max(this.high, rms);
    this.windowSamples += len;
    if (this.windowSamples >= sampleRate * .32) {
      if (this.high < this.low * 2.5 || this.low < this.floor) {
        this.floor = Math.max(.0004, this.low * 1.15);
      }
      this.low = Infinity;
      this.high = this.windowSamples = 0;
    }
    const speechNow = rms > (this.streaming ? Math.max(.0016, this.floor * 1.65)
      : Math.max(.0022, this.floor * 2.1));
    if (!this.streaming) {
      this.onset = speechNow ? this.onset + len : 0;
      if (this.onset >= sampleRate * .016) {
        this.streaming = true;
        this.onset = this.quiet = this.voiced = 0;
        this.flushPreRoll();
      }
    }
    const defer = this.automatic && this.streaming && !speechNow && this.quiet > sampleRate * .28;
    // Send the partial block while the pause is still being evaluated.
    // The worker can decode the final consonant before the endpoint.
    if (defer && !this.pauseCount) this.flushPartialActive();
    if (speechNow && this.pauseCount) {
      for (let i = 0; i < this.pauseCount; ++i) this.pushActive(this.pause[i]);
      this.pauseCount = 0;
    }

    const k = this.downsample;
    const scale = this.scale;
    for (let i = 0; i < len; i++) {
      this.accum += channel[i];
      if (++this.accumCount < k) continue;
      const sample = (this.accum / k) * scale;
      this.accumCount = this.accum = 0;
      if (!this.streaming) this.pushPreRoll(sample);
      else if (defer) this.pause[this.pauseCount++] = sample;
      else this.pushActive(sample);
    }
    if (!this.streaming) return true;
    if (!this.automatic) return true;

    this.span += len;
    if (speechNow) {
      if (rms > .055) {
        if (!this.strong) this.firstStrong = this.span - len;
        this.lastStrong = this.span;
        this.strong += len;
      }
      this.voiced += len;
      this.hangover = this.hangoverSamples;
      this.quiet = 0;
    } else if (this.hangover > 0) {
      this.hangover -= len;
    } else {
      this.quiet += len;
      const wait = this.voiced < this.shortSpeechSamples ? this.shortWaitSamples : this.longWaitSamples;
      if (this.quiet >= wait) {
        // Even a short false onset needs a decoder reset. Otherwise its
        // samples contaminate the next command. Do not send post-final silence.
        this.flushPartialActive();
        let span = Math.max(0, this.span - this.quiet - this.hangoverSamples);
        // Only compensate for bounded soft margins around sustained loud
        // speech. Keep every internal pause and the full span for quiet talk.
        if (this.strong >= sampleRate * .1) {
          const limit = sampleRate * .15;
          span -= Math.min(limit, this.firstStrong) + Math.min(limit, Math.max(0, span - this.lastStrong));
        }
        this.port.postMessage({endpointMs: this.quiet * 1000 / sampleRate,
          spanMs: span * 1000 / sampleRate,
          discard: this.voiced < this.minVoicedSamples});
        this.firstStrong = this.lastStrong = this.strong = 0;
        this.span = this.voiced = this.quiet = this.pauseCount = 0;
        this.streaming = !this.silenceGate;
      }
    }
    return true;
  }
}
registerProcessor('voice-input', VoiceInput);
