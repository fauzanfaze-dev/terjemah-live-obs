import { env, pipeline } from "./vendor/transformers.min.js";

const TRANSLATOR = {
  id: "Xenova/m2m100_418M",
  revision: "9c374f0b7aca709787cea97b047bfbbd1559d177",
};
const WHISPER = {
  id: "Xenova/whisper-base",
  revision: "64da57285918e20ea79ea5c88eed7197933abaa8",
};

env.allowLocalModels = false;
env.useBrowserCache = true;
// Pages works without cross-origin isolation at a single WASM thread.
env.backends.onnx.wasm.numThreads = 1;
env.backends.onnx.wasm.proxy = false;
env.backends.onnx.wasm.wasmPaths = new URL("./vendor/", import.meta.url).href;

let translator;
let whisper;
let queue = Promise.resolve();

function modelProgress(name) {
  let lastKey;
  return (event) => {
    if (event.status !== "progress" || !Number.isFinite(event.progress)) return;
    const percent = Math.max(0, Math.min(100, Math.floor(event.progress)));
    const key = event.file + ":" + percent;
    if (lastKey === key) return;
    lastKey = key;
    self.postMessage({ progress: { name, percent } });
  };
}

function loadModel(task, model, name) {
  self.postMessage({ progress: { name } });
  return pipeline(task, model.id, {
    revision: model.revision,
    device: "wasm",
    dtype: "q8",
    progress_callback: modelProgress(name),
  });
}

async function prepare(needsSpeech) {
  translator ??= await loadModel("translation", TRANSLATOR, "Penerjemah Persia");
  if (needsSpeech) whisper ??= await loadModel("automatic-speech-recognition", WHISPER, "Pengenal suara Persia");
}

function resampleAudio(pcm, inputRate) {
  const audio = new Int16Array(pcm);
  const ratio = inputRate / 16000;
  const normalized = new Float32Array(Math.floor(audio.length / ratio));
  for (let i = 0; i < normalized.length; i += 1) {
    // Average the input interval before reducing the sample rate.
    const start = i * ratio;
    const end = (i + 1) * ratio;
    let sum = 0;
    for (let j = Math.floor(start); j < Math.min(audio.length, Math.ceil(end)); j += 1) {
      const weight = Math.min(end, j + 1) - Math.max(start, j);
      sum += audio[j] * weight;
    }
    normalized[i] = sum / (ratio * 32768);
  }
  return normalized;
}

async function transcribe({ pcm, sampleRate }) {
  if (!whisper) throw new Error("Pengenal suara Persia belum siap.");
  if (!Number.isFinite(sampleRate) || sampleRate < 16000 || sampleRate > 96000) {
    throw new Error("Frekuensi mikrofon perlu berada di antara 16 dan 96 kHz.");
  }
  const input = resampleAudio(pcm, sampleRate);
  if (input.length < 4800) return "";
  const { text } = await whisper(input, {
    language: "persian",
    task: "transcribe",
    return_timestamps: false,
    max_new_tokens: 80,
    num_beams: 1,
  });
  return typeof text === "string" ? text.trim() : "";
}

async function translate({ text, from, targets }) {
  if (!translator) throw new Error("Penerjemah browser belum siap.");
  const translations = [];
  for (const language of targets) {
    const [result] = await translator(text, {
      src_lang: from,
      tgt_lang: language,
      max_new_tokens: 160,
      num_beams: 1,
    });
    if (!result?.translation_text?.trim()) throw new Error("Model browser mengembalikan terjemahan kosong.");
    translations.push({ language, text: result.translation_text.trim() });
  }
  return translations;
}

async function handle({ id, operation, data }) {
  try {
    let value;
    switch (operation) {
      case "prepare":
        await prepare(data.needsSpeech);
        break;
      case "translate":
        value = await translate(data);
        break;
      case "speech":
        value = await transcribe(data);
        break;
      default:
        throw new Error("Operasi model tidak tersedia.");
    }
    self.postMessage({ id, value });
  } catch (error) {
    console.error("Terjemah Live Worker:", error);
    const message = operation === "prepare"
      ? "Model browser gagal disiapkan. Periksa koneksi unduhan pertama dan ruang penyimpanan Chrome."
      : "Model browser tidak bisa menyelesaikan pemrosesan.";
    self.postMessage({ id, error: message });
  }
}

self.addEventListener("message", ({ data }) => {
  queue = queue.then(() => handle(data));
});
