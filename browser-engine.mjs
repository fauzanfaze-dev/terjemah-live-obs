const WORKER_MODULE = new URL("./browser-worker.mjs?v=1.4.0", import.meta.url);
const CAPTURE_MODULE = new URL("./capture-processor.js?v=1.4.0", import.meta.url);

export function createBrowserEngine(signal, onProgress) {
  signal.throwIfAborted();
  const worker = new Worker(WORKER_MODULE, { type: "module", name: "terjemah-browser" });
  let sequence = 0;
  let closed = false;
  const calls = new Map();

  function finishCall(id, error, result) {
    const call = calls.get(id);
    if (!call) return;
    clearTimeout(call.timer);
    calls.delete(id);
    if (error) call.reject(error);
    else call.resolve(result);
  }

  function close(error = new Error("Sesi model browser sudah ditutup.")) {
    if (closed) return;
    closed = true;
    signal.removeEventListener("abort", onAbort);
    worker.terminate();
    for (const id of calls.keys()) finishCall(id, error);
  }

  function onAbort() {
    close();
  }

  signal.addEventListener("abort", onAbort, { once: true });
  worker.addEventListener("message", ({ data }) => {
    if (closed) return;
    if (data.progress) onProgress(data.progress);
    else finishCall(data.id, data.error ? new Error(data.error) : null, data.value);
  });
  worker.addEventListener("error", (event) => {
    event.preventDefault();
    close(new Error("Model browser berhenti. Periksa dukungan Chrome dan memori perangkat."));
  });

  function request(operation, data, timeout, transfer = []) {
    if (closed) return Promise.reject(new Error("Model browser sudah berhenti."));
    return new Promise((resolve, reject) => {
      const id = ++sequence;
      const timer = setTimeout(() => {
        close(new Error(operation === "prepare"
          ? "Unduhan atau pemuatan model melewati batas waktu."
          : "Pemrosesan model browser melewati batas waktu."));
      }, timeout);
      calls.set(id, { timer, resolve, reject });
      try {
        worker.postMessage({ id, operation, data }, transfer);
      } catch (error) {
        finishCall(id, error);
      }
    });
  }

  async function prepare(needsSpeech) {
    await request("prepare", { needsSpeech }, 20 * 60 * 1000);
  }

  function translate(text, from, targets) {
    return request("translate", { text, from, targets }, 45000);
  }

  async function startSpeech({ stream, context, onResult, onError }) {
    let active = true;
    let microphone;
    let recorder;
    let silent;
    let processing = false;
    let pending;
    let timer;

    function closeCapture() {
      if (!active) return;
      active = false;
      pending = undefined;
      signal.removeEventListener("abort", closeCapture);
      if (recorder) recorder.port.onmessage = null;
      microphone?.disconnect();
      recorder?.disconnect();
      silent?.disconnect();
    }

    async function transcribe() {
      processing = true;
      try {
        while (active && pending) {
          const pcm = pending;
          pending = undefined;
          const text = await request("speech", { pcm, sampleRate: context.sampleRate }, 45000, [pcm]);
          if (active && text) onResult(text);
        }
      } catch (error) {
        if (active && !signal.aborted) onError(error);
      } finally {
        processing = false;
      }
    }

    signal.addEventListener("abort", closeCapture, { once: true });
    try {
      signal.throwIfAborted();
      await context.audioWorklet.addModule(CAPTURE_MODULE);
      signal.throwIfAborted();
      microphone = context.createMediaStreamSource(stream);
      recorder = new window.AudioWorkletNode(context, "terjemah-speech-capture");
      silent = context.createGain();
      silent.gain.value = 0;
      recorder.port.onmessage = ({ data }) => {
        if (!active || !data.pcm) return;
        pending = data.pcm;
        if (!processing) void transcribe();
      };
      microphone.connect(recorder);
      recorder.connect(silent);
      silent.connect(context.destination);
      await Promise.race([
        context.resume(),
        new Promise((_, reject) => {
          timer = setTimeout(() => reject(new Error("Chrome belum memulai audio Persia.")), 5000);
        }),
      ]);
      signal.throwIfAborted();
      return closeCapture;
    } catch (error) {
      closeCapture();
      throw error;
    } finally {
      clearTimeout(timer);
    }
  }

  return { prepare, translate, startSpeech };
}
