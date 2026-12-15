class SpeechCapture extends AudioWorkletProcessor {
  constructor() {
    super();
    this.frameSize = Math.round(sampleRate * 0.02);
    this.frame = new Int16Array(this.frameSize);
    this.offset = 0;
    this.energy = 0;
    this.lead = [];
    this.segment = null;
    this.voiced = 0;
    this.hangover = 0;
    this.consecutive = 0;
  }

  process(inputs) {
    const channel = inputs[0]?.[0];
    if (!channel?.length) return true;
    for (const sample of channel) {
      const clamped = Math.min(1, Math.max(-1, sample));
      this.frame[this.offset++] = Math.round(clamped * 32767);
      this.energy += clamped * clamped;
      if (this.offset >= this.frameSize) {
        this.acceptFrame(this.frame, this.energy);
        this.frame = new Int16Array(this.frameSize);
        this.offset = 0;
        this.energy = 0;
      }
    }
    return true;
  }

  acceptFrame(frame, energy) {
    const voiced = energy / this.frameSize >= 0.000081;
    if (!this.segment) {
      this.lead.push(frame);
      if (this.lead.length > 11) this.lead.shift();
      this.consecutive = voiced ? this.consecutive + 1 : 0;
      if (this.consecutive < 3) return;
      this.segment = this.lead;
      this.lead = [];
      this.voiced = this.consecutive;
      this.hangover = 0;
      return;
    }

    this.segment.push(frame);
    if (voiced) this.voiced += 1;
    this.hangover = voiced ? 0 : this.hangover + 1;
    if (this.hangover < 28 && this.segment.length < 265) return;

    if (this.voiced >= 15) {
      const frames = this.segment.length - Math.max(0, this.hangover - 10);
      const pcm = new Int16Array(frames * this.frameSize);
      for (let i = 0; i < frames; i += 1) pcm.set(this.segment[i], i * this.frameSize);
      this.port.postMessage({ pcm: pcm.buffer }, [pcm.buffer]);
    }
    this.segment = null;
    this.consecutive = 0;
    this.hangover = 0;
    this.voiced = 0;
  }
}

registerProcessor("terjemah-speech-capture", SpeechCapture);
