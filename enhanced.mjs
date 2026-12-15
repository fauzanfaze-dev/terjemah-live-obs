const SPEECH_SDK_URL = "https://cdn.jsdelivr.net/npm/microsoft-cognitiveservices-speech-sdk@1.52.0/distrib/browser/microsoft.cognitiveservices.speech.sdk.bundle-min.js";
let sdkLoading;

function loadSpeechSDK() {
  if (window.SpeechSDK?.SpeechRecognizer) return Promise.resolve(window.SpeechSDK);
  if (!sdkLoading) {
    sdkLoading = new Promise((resolve, reject) => {
      const script = document.createElement("script");
      script.src = SPEECH_SDK_URL;
      const timer = window.setTimeout(fail, 9000);
      function fail() {
        window.clearTimeout(timer);
        script.remove();
        reject(new Error("SDK Azure Speech gagal dimuat."));
      }
      script.addEventListener("error", fail, { once: true });
      script.addEventListener("load", () => {
        window.clearTimeout(timer);
        if (window.SpeechSDK?.SpeechRecognizer) resolve(window.SpeechSDK);
        else fail();
      }, { once: true });
      document.head.append(script);
    }).catch((error) => {
      sdkLoading = undefined;
      throw error;
    });
  }
  return sdkLoading;
}

export function createCloud(operatorCode, signal) {
  async function request(path, payload = {}) {
    let response;
    try {
      response = await fetch(new URL(`./api/${path}`, import.meta.url), {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "X-Terjemah-Client": "1",
          ...(operatorCode ? { Authorization: `Bearer ${operatorCode}` } : {}),
        },
        body: JSON.stringify(payload),
        cache: "no-store",
        signal: AbortSignal.any([signal, AbortSignal.timeout(8500)]),
      });
    } catch (error) {
      if (signal.aborted) throw error;
      throw new Error("Server penerjemah tidak dapat dijangkau.");
    }
    if (response.status === 404 || response.status === 405) {
      throw new Error("Server Azure belum tersedia di alamat aplikasi ini.");
    }
    const result = await response.json().catch(() => null);
    if (!response.ok || !result) throw new Error(result?.error || "Layanan Azure tidak dapat digunakan.");
    return result;
  }

  async function prepare(speech, translate) {
    await request("status", { speech, translate });
  }

  async function translate(text, from, targets) {
    const result = await request("translate", { text, from, targets });
    if (!Array.isArray(result.translations)) throw new Error("Hasil terjemahan Azure kosong.");
    return targets.map((language) => {
      const entry = result.translations.find((item) => item.language === language);
      if (!entry || typeof entry.text !== "string" || !entry.text.trim()) {
        throw new Error("Hasil terjemahan Azure belum lengkap.");
      }
      return { language, text: entry.text };
    });
  }

  async function startSpeech({ source, locales, stream, phrases, onResult, onError }) {
    const [sdk, auth] = await Promise.all([loadSpeechSDK(), request("speech-token")]);
    signal.throwIfAborted();

    const endpoint = new URL(`wss://${auth.region}.stt.speech.microsoft.com/speech/universal/v2`);
    const config = source
      ? sdk.SpeechConfig.fromAuthorizationToken(auth.token, auth.region)
      : sdk.SpeechConfig.fromEndpoint(endpoint, "");
    config.authorizationToken = auth.token;
    if (source) config.speechRecognitionLanguage = locales[source].locale;
    else config.setProperty(sdk.PropertyId.SpeechServiceConnection_LanguageIdMode, "Continuous");

    const audio = sdk.AudioConfig.fromStreamInput(stream);
    let recognizer;
    let refreshTimer;
    let closed = false;
    let started = false;
    const close = () => {
      if (closed) return;
      closed = true;
      window.clearTimeout(refreshTimer);
      signal.removeEventListener("abort", close);
      try {
        recognizer?.close();
      } catch (_error) {
        // The SDK may have already disposed the session.
      }
      try {
        audio.close();
      } catch (_error) {
        // The browser owns the input stream and closes it separately.
      }
    };
    signal.addEventListener("abort", close, { once: true });

    function refreshAuth() {
      refreshTimer = window.setTimeout(async () => {
        try {
          const refreshed = await request("speech-token");
          if (closed || signal.aborted) return;
          recognizer.authorizationToken = refreshed.token;
          refreshAuth();
        } catch (error) {
          if (!closed && !signal.aborted) onError(error);
        }
      }, 6 * 60 * 1000);
    }

    try {
      const languageConfig = source ? null : sdk.AutoDetectSourceLanguageConfig.fromLanguages(
        Object.values(locales).map(({ locale }) => locale),
      );
      recognizer = source
        ? new sdk.SpeechRecognizer(config, audio)
        : sdk.SpeechRecognizer.FromConfig(config, languageConfig, audio);
      if (["id", "en"].includes(source) && phrases.length && sdk.PhraseListGrammar) {
        const grammar = sdk.PhraseListGrammar.fromRecognizer(recognizer);
        for (const phrase of phrases) grammar.addPhrase(phrase);
      }
      const languageCodes = new Map(Object.entries(locales).map(([code, { locale }]) => [locale.toLowerCase(), code]));
      recognizer.recognized = (_sender, { result }) => {
        if (closed || result.reason !== sdk.ResultReason.RecognizedSpeech || !result.text) return;
        const locale = source ? "" : sdk.AutoDetectSourceLanguageResult.fromResult(result).language;
        const language = source || languageCodes.get(locale?.toLowerCase());
        if (language) onResult(result.text, language);
      };
      await new Promise((resolve, reject) => {
        const timer = window.setTimeout(() => finish(new Error("Azure Speech tidak siap dalam 12 detik.")), 12000);
        const abort = () => finish(new Error("Persiapan Azure Speech dibatalkan."));
        function finish(error) {
          window.clearTimeout(timer);
          signal.removeEventListener("abort", abort);
          if (error) reject(error);
          else resolve();
        }
        function report(error) {
          if (closed) return;
          if (started) onError(error);
          else finish(error);
        }
        signal.addEventListener("abort", abort, { once: true });
        recognizer.sessionStarted = () => {
          if (closed) return;
          started = true;
          finish();
        };
        recognizer.canceled = () => report(new Error("Azure Speech terputus atau menolak sesi."));
        recognizer.sessionStopped = () => report(new Error("Sesi Azure Speech berhenti."));
        try {
          recognizer.startContinuousRecognitionAsync(undefined, () => report(new Error("Azure Speech gagal mulai.")));
        } catch (_error) {
          report(new Error("Azure Speech gagal mulai."));
        }
      });
      signal.throwIfAborted();
      refreshAuth();
      return { close };
    } catch (error) {
      close();
      throw error;
    }
  }

  return { prepare, translate, startSpeech };
}
