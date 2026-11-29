class SpotDeckMicProcessor extends AudioWorkletProcessor {
  constructor() {
    super();
    this.buffer = new Float32Array(1024);
    this.used = 0;
    this.port.onmessage = ({data}) => {
      if (data !== "flush") return;
      this.sendSamples();
      this.port.postMessage("flushed");
    };
  }

  sendSamples() {
    if (!this.used) return;
    const samples = this.used === this.buffer.length ? this.buffer : this.buffer.slice(0, this.used);
    this.port.postMessage(samples, [samples.buffer]);
    this.buffer = new Float32Array(1024);
    this.used = 0;
  }

  process(inputs) {
    const channel = inputs[0]?.[0];
    if (!channel) return true;
    for (const sample of channel) {
      this.buffer[this.used++] = sample;
      if (this.used === this.buffer.length) this.sendSamples();
    }
    return true;
  }
}

registerProcessor("spotdeck-mic", SpotDeckMicProcessor);
