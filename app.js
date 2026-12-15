(function () {
  "use strict";

  const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
  const TranslatorAPI = window.Translator;
  const STORAGE_KEY = "terjemah-live-settings-v1";

  const LANGUAGES = {
    id: { name: "Indonesia", locale: "id-ID", demo: "Selamat datang. Semoga acara hari ini berjalan lancar." },
    en: { name: "Inggris", locale: "en-US", demo: "Welcome. We hope today's event goes smoothly." },
    fa: { name: "Persia", locale: "fa-IR", demo: "خوش آمدید. امیدواریم برنامهٔ امروز به‌خوبی برگزار شود." },
  };
  const LANGUAGE_ORDER = ["fa", "en", "id"];
  const chromeTranslators = new Map();

  const DEFAULT_SETTINGS = {
    direction: "id-en",
    fontSize: 58,
    fontFamily: "default",
    maxLines: 2,
    captionPosition: "bottom",
    keyColor: "green",
    textColor: "white",
    clearDelay: 8,
    showOriginal: true,
    controlsCollapsed: false,
  };

  const dom = {
    liveStatus: document.getElementById("liveStatus"),
    liveStatusText: document.getElementById("liveStatusText"),
    startButton: document.getElementById("startButton"),
    startButtonText: document.getElementById("startButtonText"),
    demoButton: document.getElementById("demoButton"),
    swapButton: document.getElementById("swapButton"),
    obsButton: document.getElementById("obsButton"),
    installButton: document.getElementById("installButton"),
    toggleControlsButton: document.getElementById("toggleControlsButton"),
    toggleControlsText: document.getElementById("toggleControlsText"),
    settingsPanel: document.getElementById("settingsPanel"),
    directionOptions: Array.from(document.querySelectorAll("[data-direction]")),
    languagePair: document.getElementById("languagePair"),
    dualSubtitle: document.getElementById("dualSubtitle"),
    secondaryCaption: document.getElementById("secondaryCaption"),
    directionSummary: document.getElementById("directionSummary"),
    speechIcon: document.getElementById("speechIcon"),
    speechSupport: document.getElementById("speechSupport"),
    translatorIcon: document.getElementById("translatorIcon"),
    translatorSupport: document.getElementById("translatorSupport"),
    fontSize: document.getElementById("fontSize"),
    fontSizeValue: document.getElementById("fontSizeValue"),
    fontFamily: document.getElementById("fontFamily"),
    maxLines: document.getElementById("maxLines"),
    captionPosition: document.getElementById("captionPosition"),
    keyColor: document.getElementById("keyColor"),
    textColor: document.getElementById("textColor"),
    clearDelay: document.getElementById("clearDelay"),
    clearDelayValue: document.getElementById("clearDelayValue"),
    showOriginal: document.getElementById("showOriginal"),
    overlayStage: document.getElementById("overlayStage"),
    captionWrap: document.getElementById("captionWrap"),
    sourceCaption: document.getElementById("sourceCaption"),
    translationCaption: document.getElementById("translationCaption"),
    emptyPreview: document.getElementById("emptyPreview"),
    sourceLanguageLabel: document.getElementById("sourceLanguageLabel"),
    targetLanguageLabel: document.getElementById("targetLanguageLabel"),
    notice: document.getElementById("notice"),
    noticeTitle: document.getElementById("noticeTitle"),
    noticeText: document.getElementById("noticeText"),
    toast: document.getElementById("toast"),
  };

  const state = {
    settings: loadSettings(),
    session: null,
    dualSubtitle: false,
    isStarting: false,
    clearTimer: null,
    toastTimer: null,
    overlayMode: false,
    requestedFullscreen: false,
    installPrompt: null,
  };

  function loadSettings() {
    try {
      const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) || "{}");
      const merged = { ...DEFAULT_SETTINGS, ...saved };
      const allowedPositions = ["bottom", "middle", "top"];
      const allowedKeyColors = ["green", "blue", "black"];
      const allowedTextColors = ["white", "yellow", "magenta"];
      const allowedFonts = ["default", "times", "poppins", "arial"];
      return {
        direction: DEFAULT_SETTINGS.direction,
        fontSize: Math.max(34, Math.min(88, Number(merged.fontSize) || DEFAULT_SETTINGS.fontSize)),
        fontFamily: allowedFonts.includes(merged.fontFamily) ? merged.fontFamily : DEFAULT_SETTINGS.fontFamily,
        maxLines: Math.max(1, Math.min(4, Math.round(Number(merged.maxLines)) || DEFAULT_SETTINGS.maxLines)),
        captionPosition: allowedPositions.includes(merged.captionPosition) ? merged.captionPosition : DEFAULT_SETTINGS.captionPosition,
        keyColor: allowedKeyColors.includes(merged.keyColor) ? merged.keyColor : DEFAULT_SETTINGS.keyColor,
        textColor: allowedTextColors.includes(merged.textColor) ? merged.textColor : DEFAULT_SETTINGS.textColor,
        clearDelay: Math.max(2, Math.min(30, Number(merged.clearDelay) || DEFAULT_SETTINGS.clearDelay)),
        showOriginal: merged.showOriginal !== false,
        controlsCollapsed: merged.controlsCollapsed === true,
      };
    } catch (_error) {
      return { ...DEFAULT_SETTINGS };
    }
  }

  function saveSettings() {
    try {
      const { direction: _direction, ...appearance } = state.settings;
      localStorage.setItem(STORAGE_KEY, JSON.stringify(appearance));
    } catch (_error) {
      // The app remains usable when browser storage is unavailable.
    }
  }

  function setStatus(kind, message) {
    dom.liveStatus.dataset.state = kind;
    dom.liveStatusText.textContent = message;
  }

  function setSupport(icon, label, kind, message) {
    icon.dataset.state = kind;
    label.textContent = message;
  }

  function showNotice(title, message) {
    dom.noticeTitle.textContent = title;
    dom.noticeText.textContent = message;
    dom.notice.hidden = false;
  }

  function hideNotice() {
    dom.notice.hidden = true;
  }

  function showToast(message) {
    window.clearTimeout(state.toastTimer);
    dom.toast.textContent = message;
    dom.toast.classList.add("is-visible");
    state.toastTimer = window.setTimeout(() => {
      dom.toast.classList.remove("is-visible");
    }, 2400);
  }

  function isMobileDevice() {
    return /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent) || window.matchMedia("(max-width: 640px)").matches;
  }

  function applyDirectionUI() {
    const options = sessionOptions();
    const source = LANGUAGES[options.source].name;
    const targets = getTargets(options).map((code) => LANGUAGES[code].name).join(" + ");
    dom.directionOptions.forEach((button) => {
      const active = button.dataset.direction === state.settings.direction;
      button.classList.toggle("is-active", active);
      button.setAttribute("aria-pressed", String(active));
    });
    dom.languagePair.value = state.settings.direction;
    dom.dualSubtitle.checked = state.dualSubtitle;
    dom.directionSummary.textContent = `${source} didengar, ${targets} ditampilkan.`;
    dom.sourceLanguageLabel.textContent = `Mendengar ${source}`;
    dom.targetLanguageLabel.textContent = `Menampilkan ${targets}`;
    dom.overlayStage.classList.toggle("dual-subtitle", state.dualSubtitle);
    if (state.dualSubtitle && dom.captionWrap.lastElementChild !== dom.sourceCaption) {
      dom.captionWrap.append(dom.sourceCaption);
    } else if (!state.dualSubtitle && dom.captionWrap.firstElementChild !== dom.sourceCaption) {
      dom.captionWrap.prepend(dom.sourceCaption);
    }
  }

  function applySettingsUI() {
    const { fontSize, fontFamily, maxLines, captionPosition, keyColor, textColor, clearDelay, showOriginal } = state.settings;
    dom.fontSize.value = String(fontSize);
    dom.fontSizeValue.value = `${fontSize} px`;
    dom.fontFamily.value = fontFamily;
    dom.maxLines.value = String(maxLines);
    dom.captionPosition.value = captionPosition;
    dom.keyColor.value = keyColor;
    dom.textColor.value = textColor;
    dom.clearDelay.value = String(clearDelay);
    dom.clearDelayValue.value = `${clearDelay} detik`;
    dom.showOriginal.checked = Boolean(showOriginal);

    document.documentElement.style.setProperty("--caption-size", `${fontSize}px`);
    const colors = { white: "#ffffff", yellow: "#ffe866", magenta: "#ff72b6" };
    const fonts = {
      default: 'Inter, ui-sans-serif, system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif',
      times: '"Times New Roman", Times, serif',
      poppins: 'Poppins, Arial, sans-serif',
      arial: 'Arial, Helvetica, sans-serif',
    };
    document.documentElement.style.setProperty("--caption-color", colors[textColor] || colors.white);
    document.documentElement.style.setProperty("--caption-font", fonts[fontFamily] || fonts.default);

    dom.overlayStage.classList.remove("position-bottom", "position-middle", "position-top");
    dom.overlayStage.classList.add(`position-${captionPosition}`);
    dom.overlayStage.classList.remove("key-green", "key-blue", "key-black");
    dom.overlayStage.classList.add(`key-${keyColor}`);
    dom.overlayStage.classList.remove("lines-1", "lines-2", "lines-3", "lines-4");
    dom.overlayStage.classList.add(`lines-${maxLines}`);
    dom.overlayStage.classList.toggle("hide-original", !showOriginal);

    document.body.classList.remove("key-blue-body", "key-black-body");
    if (keyColor === "blue") document.body.classList.add("key-blue-body");
    if (keyColor === "black") document.body.classList.add("key-black-body");
    applyControlsUI();
  }

  function applyControlsUI() {
    const collapsed = state.settings.controlsCollapsed;
    document.body.classList.toggle("controls-collapsed", collapsed);
    dom.toggleControlsText.textContent = collapsed ? "Tampilkan kontrol" : "Sembunyikan kontrol";
    dom.toggleControlsButton.setAttribute("aria-expanded", String(!collapsed));
  }

  function updateStartButton() {
    const active = Boolean(state.session);
    dom.startButton.classList.toggle("is-listening", active && !state.isStarting);
    dom.startButtonText.textContent = state.isStarting ? "Batalkan persiapan" : active ? "Berhenti" : "Mulai mikrofon";
    dom.startButton.setAttribute("aria-label", dom.startButtonText.textContent);
  }

  function normalizeCaption(text) {
    return String(text || "").replace(/\s+/g, " ").trim();
  }

  function writeCaption(element, text, language) {
    element.textContent = text;
    element.hidden = !text;
    element.lang = language || "id";
    element.dir = language === "fa" ? "rtl" : "ltr";
  }

  function renderCaption(sourceText = "", language = "", translations = []) {
    const [primary, secondary] = translations;
    writeCaption(dom.sourceCaption, sourceText, language);
    writeCaption(dom.translationCaption, primary?.text || "", primary?.language);
    writeCaption(dom.secondaryCaption, secondary?.text || "", secondary?.language);
    const hasText = Boolean(sourceText || primary?.text);
    dom.captionWrap.classList.toggle("has-text", hasText);
    dom.emptyPreview.hidden = hasText || state.overlayMode;
  }

  function clearCaption() {
    window.clearTimeout(state.clearTimer);
    renderCaption();
  }

  function displaySegment(text, language, translations) {
    window.clearTimeout(state.clearTimer);
    renderCaption(text, language, translations);
    state.clearTimer = window.setTimeout(clearCaption, state.settings.clearDelay * 1000);
  }

  function sessionOptions() {
    const pair = state.settings.direction.split("-");
    return {
      source: pair[0], pair, dual: state.dualSubtitle,
      browserModel: state.dualSubtitle || pair.includes("fa"),
    };
  }

  function getTargets(options) {
    if (options.dual) return LANGUAGE_ORDER.filter((code) => code !== options.source);
    return [options.pair[1]];
  }

  function chromeTranslator(source, target) {
    if (!TranslatorAPI?.create) return Promise.reject(new Error("Penerjemah bawaan Chrome belum tersedia."));
    const key = source + "-" + target;
    if (!chromeTranslators.has(key)) {
      const pending = Promise.resolve(TranslatorAPI.create({
        sourceLanguage: source,
        targetLanguage: target,
        monitor(monitor) {
          monitor.addEventListener("downloadprogress", ({ loaded }) => {
            const run = state.session;
            if (!run || run.options.browserModel || run.options.pair.join("-") !== key || !state.isStarting) return;
            const percentage = Math.round(Math.max(0, Math.min(1, loaded)) * 100);
            setSupport(dom.translatorIcon, dom.translatorSupport, "waiting", `Mengunduh ${percentage}%`);
          });
        },
      })).catch((error) => {
        chromeTranslators.delete(key);
        throw error;
      });
      chromeTranslators.set(key, pending);
    }
    return chromeTranslators.get(key);
  }

  function withTimeout(task, delay, message) {
    return new Promise((resolve, reject) => {
      const timer = window.setTimeout(() => reject(new Error(message)), delay);
      Promise.resolve(task).then(resolve, reject).finally(() => window.clearTimeout(timer));
    });
  }

  function queueCaption(run, value) {
    const text = normalizeCaption(value);
    if (state.session !== run || !text) return;
    run.pending = text;
    if (!run.translating) void drainCaptions(run);
  }

  async function drainCaptions(run) {
    run.translating = true;
    try {
      while (state.session === run && run.pending) {
        const text = run.pending;
        const language = run.options.source;
        run.pending = null;
        const targets = getTargets(run.options);
        try {
          const translations = await run.translate(text, language, targets);
          if (state.session !== run) return;
          displaySegment(text, language, translations);
          if (!run.options.browserModel) setSupport(dom.translatorIcon, dom.translatorSupport, "ready", "Chrome siap");
        } catch (error) {
          if (state.session !== run) return;
          if (run.options.browserModel) {
            void fallBack(run, error);
            return;
          }
          if (state.settings.showOriginal) displaySegment(text, language, []);
          else clearCaption();
          setSupport(dom.translatorIcon, dom.translatorSupport, "error", "Coba mulai ulang");
          showNotice("Terjemahan Chrome terhenti", "Klik Berhenti lalu Mulai mikrofon untuk mencoba kembali.");
        }
      }
    } finally {
      run.translating = false;
    }
  }

  function markListening(run) {
    if (state.session !== run) return;
    state.isStarting = false;
    setStatus("listening", `Mendengar ${LANGUAGES[run.options.source].name}`);
    setSupport(dom.speechIcon, dom.speechSupport, "ready", run.options.source === "fa" ? "Whisper di Chrome aktif" : "Mikrofon aktif");
    updateStartButton();
  }

  function startChromeRecognition(run) {
    if (state.session !== run) return;
    const recognition = new SpeechRecognition();
    run.recognition = recognition;
    recognition.continuous = true;
    recognition.interimResults = false;
    recognition.maxAlternatives = 1;
    recognition.lang = LANGUAGES[run.options.source].locale;
    const isCurrent = () => state.session === run && run.recognition === recognition;
    recognition.onstart = () => {
      if (isCurrent()) {
        run.chromeRetryDelay = 450;
        markListening(run);
      }
    };
    recognition.onresult = (event) => {
      if (!isCurrent()) return;
      const segments = [];
      for (let i = event.resultIndex; i < event.results.length; i += 1) {
        const result = event.results[i];
        if (result.isFinal && result[0]?.transcript) segments.push(result[0].transcript);
      }
      queueCaption(run, segments.join(" "));
    };
    recognition.onerror = ({ error }) => {
      if (!isCurrent()) return;
      if (error === "no-speech" || error === "aborted") return;
      if (error === "network") {
        run.chromeRetryDelay = 1600;
        setStatus("preparing", "Menyambung ulang mikrofon…");
        return;
      }
      if (["not-allowed", "service-not-allowed", "audio-capture", "language-not-supported"].includes(error)) {
        const messages = {
          "not-allowed": "Izinkan mikrofon di pengaturan situs Chrome, lalu coba lagi.",
          "service-not-allowed": "Pengenal suara diblokir oleh browser atau pengaturan perangkat.",
          "audio-capture": "Sambungkan atau pilih ulang mikrofon, lalu coba lagi.",
          "language-not-supported": "Bahasa sumber tidak tersedia di pengenal suara Chrome ini.",
        };
        failStandard(run, new Error(messages[error]));
      }
    };
    recognition.onend = () => {
      if (!isCurrent()) return;
      setStatus("preparing", "Menyambung ulang mikrofon…");
      run.restartTimer = window.setTimeout(() => {
        if (state.session !== run) return;
        try {
          startChromeRecognition(run);
        } catch (error) {
          failStandard(run, error);
        }
      }, run.chromeRetryDelay || 450);
    };
    recognition.start();
  }

  async function startListening(noticeMessage = "") {
    if (state.session) return;
    if (!window.isSecureContext) {
      showNotice("Halaman harus aman", "Buka alamat HTTPS GitHub Pages untuk memakai mikrofon.");
      setStatus("error", "HTTPS diperlukan");
      return;
    }
    const options = sessionOptions();
    const run = { options, controller: new AbortController(), pending: null, translating: false };
    const usesWhisper = options.source === "fa";
    state.session = run;
    state.isStarting = true;
    if (!noticeMessage) hideNotice();
    setStatus("preparing", "Menyiapkan penerjemah…");
    updateStartButton();

    try {
      if (usesWhisper) {
        const Audio = window.AudioContext || window.webkitAudioContext;
        if (!Audio || !window.AudioWorkletNode || !navigator.mediaDevices?.getUserMedia) {
          throw new Error("Gunakan Chrome desktop yang mendukung audio browser untuk ucapan Persia.");
        }
        run.audioContext = new Audio();
        void run.audioContext.resume().catch(() => {});
      } else if (!SpeechRecognition) {
        throw new Error("Gunakan Chrome desktop yang mendukung pengenalan suara.");
      }

      if (options.browserModel) {
        setStatus("preparing", "Memuat model di Chrome…");
        const { createBrowserEngine } = await import("./browser-engine.mjs?v=1.4.0");
        if (state.session !== run) return;
        const engine = createBrowserEngine(run.controller.signal, ({ name, percent }) => {
          if (state.session !== run) return;
          const message = percent === undefined ? `Memuat ${name}…` : `${name} · file ${percent}%`;
          setSupport(dom.translatorIcon, dom.translatorSupport, "waiting", message);
        });
        await engine.prepare(usesWhisper);
        if (state.session !== run) return;
        run.translate = engine.translate;
        setSupport(dom.translatorIcon, dom.translatorSupport, "ready", "Model browser siap");

        if (usesWhisper) {
          setStatus("preparing", "Meminta akses mikrofon…");
          const stream = await navigator.mediaDevices.getUserMedia({
            audio: { echoCancellation: true, noiseSuppression: true },
          });
          if (state.session !== run) {
            stream.getTracks().forEach((track) => track.stop());
            return;
          }
          run.stream = stream;
          stream.getAudioTracks()[0]?.addEventListener("ended", () => {
            if (state.session === run) void fallBack(run, new Error("Sumber mikrofon terputus."));
          }, { once: true });
          await engine.startSpeech({
            stream,
            context: run.audioContext,
            onResult: (text) => queueCaption(run, text),
            onError: (error) => void fallBack(run, error),
          });
          if (state.session === run) markListening(run);
          return;
        }
      } else {
        await withTimeout(chromeTranslator(...options.pair), 120000, "Paket penerjemah Chrome belum selesai disiapkan.");
        run.translate = async (text, _language, [target]) => {
          const pending = chromeTranslator(...options.pair);
          const translator = await withTimeout(pending, 10000, "Penerjemah Chrome belum siap.");
          try {
            const value = await withTimeout(translator.translate(text, { signal: run.controller.signal }), 10000, "Terjemahan Chrome melewati batas waktu.");
            return [{ language: target, text: normalizeCaption(value) }];
          } catch (error) {
            const key = options.pair.join("-");
            if (!run.controller.signal.aborted && chromeTranslators.get(key) === pending) {
              chromeTranslators.delete(key);
              translator.destroy?.();
            }
            throw error;
          }
        };
        if (state.session !== run) return;
        setSupport(dom.translatorIcon, dom.translatorSupport, "ready", "Chrome siap");
      }

      setStatus("preparing", "Meminta akses mikrofon…");
      startChromeRecognition(run);
    } catch (error) {
      if (state.session !== run) return;
      if (options.browserModel) await fallBack(run, error);
      else failStandard(run, error, noticeMessage);
    }
  }

  function failStandard(run, error, message = "") {
    if (state.session !== run) return;
    stopListening({ quiet: true });
    setStatus("error", "Mode standar perlu disiapkan");
    showNotice("Mode standar belum siap", [message, error?.message, "Klik Mulai mikrofon untuk mencoba kembali."].filter(Boolean).join(" "));
  }

  async function fallBack(run, error) {
    if (state.session !== run) return;
    stopListening({ quiet: true });
    clearCaption();
    state.settings.direction = DEFAULT_SETTINGS.direction;
    state.dualSubtitle = false;
    applyDirectionUI();
    const message = `${error?.message || "Layanan tambahan terputus."} Mode standar menggunakan sumber bahasa Indonesia.`;
    showNotice("Kembali ke Indonesia → Inggris", message);
    if (!state.overlayMode) showToast("Kembali ke Indonesia → Inggris");
    await startListening(message);
  }

  function stopListening({ quiet = false } = {}) {
    const run = state.session;
    state.session = null;
    state.isStarting = false;
    if (run) {
      window.clearTimeout(run.restartTimer);
      run.controller.abort();
      try {
        run.recognition?.abort();
      } catch (_error) {
        // The Chrome session may already have stopped.
      }
      if (run.audioContext && run.audioContext.state !== "closed") void run.audioContext.close().catch(() => {});
      run.stream?.getTracks().forEach((track) => track.stop());
    }
    setStatus("idle", "Belum aktif");
    setSupport(dom.speechIcon, dom.speechSupport, SpeechRecognition ? "ready" : "waiting", SpeechRecognition ? "Siap meminta mikrofon" : "Perlu pengenal suara yang didukung");
    updateStartButton();
    if (!quiet) showToast("Mikrofon dihentikan");
  }

  function toggleListening() {
    if (state.session) stopListening();
    else void startListening();
  }

  function changeMode(next) {
    const direction = next.direction ?? state.settings.direction;
    const dual = next.dualSubtitle ?? state.dualSubtitle;
    if (direction === state.settings.direction && dual === state.dualSubtitle) return;
    const wasRunning = Boolean(state.session);
    if (wasRunning) stopListening({ quiet: true });
    state.settings.direction = direction;
    state.dualSubtitle = dual;
    clearCaption();
    hideNotice();
    applyDirectionUI();
    if (wasRunning) void startListening();
    else if (sessionOptions().browserModel) {
      setSupport(dom.translatorIcon, dom.translatorSupport, "waiting", "Model disiapkan saat mulai");
    } else void checkTranslatorAvailability();
  }

  function swapDirection() {
    const [source, target] = state.settings.direction.split("-");
    changeMode({ direction: `${target}-${source}` });
  }

  function showDemo() {
    const options = sessionOptions();
    const language = options.source;
    const translations = getTargets(options).map((code) => ({ language: code, text: LANGUAGES[code].demo }));
    displaySegment(LANGUAGES[language].demo, language, translations);
    showToast("Contoh subtitle ditampilkan");
  }

  async function checkTranslatorAvailability() {
    const direction = state.settings.direction;
    if (!TranslatorAPI?.availability) {
      setSupport(dom.translatorIcon, dom.translatorSupport, "error", isMobileDevice() ? "Mode standar perlu Chrome desktop" : "Perlu Chrome terbaru");
      return;
    }
    const [sourceLanguage, targetLanguage] = direction.split("-");
    let availability;
    try {
      availability = await TranslatorAPI.availability({ sourceLanguage, targetLanguage });
    } catch (_error) {
      availability = null;
    }
    const options = sessionOptions();
    if (state.session || options.browserModel || state.settings.direction !== direction) return;
    if (["available", "readily"].includes(availability)) {
      setSupport(dom.translatorIcon, dom.translatorSupport, "ready", "Paket bahasa tersedia");
    } else if (["downloadable", "downloading", "after-download"].includes(availability)) {
      setSupport(dom.translatorIcon, dom.translatorSupport, "waiting", "Diunduh saat mulai");
    } else {
      setSupport(dom.translatorIcon, dom.translatorSupport, "waiting", "Diperiksa saat mulai");
    }
  }

  function enterOverlayMode() {
    state.overlayMode = true;
    state.requestedFullscreen = false;
    document.body.classList.add("overlay-mode");
    dom.emptyPreview.hidden = true;
    if (document.documentElement.requestFullscreen) {
      state.requestedFullscreen = true;
      document.documentElement.requestFullscreen().catch(() => {
        state.requestedFullscreen = false;
        showToast("Tekan F11 jika layar penuh tidak aktif");
      });
    }
  }

  function exitOverlayMode() {
    if (!state.overlayMode) return;
    state.overlayMode = false;
    document.body.classList.remove("overlay-mode");
    dom.emptyPreview.hidden = Boolean(dom.sourceCaption.textContent || dom.translationCaption.textContent);
    if (document.fullscreenElement && document.exitFullscreen) {
      document.exitFullscreen().catch(() => {});
    }
  }

  function bindSettings() {
    dom.fontSize.addEventListener("input", () => {
      state.settings.fontSize = Number(dom.fontSize.value);
      applySettingsUI();
      saveSettings();
    });
    dom.fontFamily.addEventListener("change", () => {
      state.settings.fontFamily = dom.fontFamily.value;
      applySettingsUI();
      saveSettings();
    });
    dom.maxLines.addEventListener("change", () => {
      state.settings.maxLines = Number(dom.maxLines.value);
      applySettingsUI();
      saveSettings();
    });
    dom.captionPosition.addEventListener("change", () => {
      state.settings.captionPosition = dom.captionPosition.value;
      applySettingsUI();
      saveSettings();
    });
    dom.keyColor.addEventListener("change", () => {
      state.settings.keyColor = dom.keyColor.value;
      applySettingsUI();
      saveSettings();
    });
    dom.textColor.addEventListener("change", () => {
      state.settings.textColor = dom.textColor.value;
      applySettingsUI();
      saveSettings();
    });
    dom.clearDelay.addEventListener("input", () => {
      state.settings.clearDelay = Number(dom.clearDelay.value);
      applySettingsUI();
      saveSettings();
      if (dom.sourceCaption.textContent || dom.translationCaption.textContent) {
        window.clearTimeout(state.clearTimer);
        state.clearTimer = window.setTimeout(clearCaption, state.settings.clearDelay * 1000);
      }
    });
    dom.showOriginal.addEventListener("change", () => {
      state.settings.showOriginal = dom.showOriginal.checked;
      applySettingsUI();
      saveSettings();
    });
  }

  function bindEvents() {
    dom.startButton.addEventListener("click", () => void toggleListening());
    dom.demoButton.addEventListener("click", showDemo);
    dom.swapButton.addEventListener("click", swapDirection);
    dom.obsButton.addEventListener("click", enterOverlayMode);
    dom.toggleControlsButton.addEventListener("click", () => {
      state.settings.controlsCollapsed = !state.settings.controlsCollapsed;
      applyControlsUI();
      saveSettings();
    });
    dom.installButton.addEventListener("click", () => void installApp());
    dom.directionOptions.forEach((button) => {
      button.addEventListener("click", () => changeMode({ direction: button.dataset.direction }));
    });
    dom.languagePair.addEventListener("change", () => changeMode({ direction: dom.languagePair.value }));
    dom.dualSubtitle.addEventListener("change", () => changeMode({ dualSubtitle: dom.dualSubtitle.checked }));

    document.addEventListener("keydown", (event) => {
      if (event.key === "Escape" && state.overlayMode) {
        exitOverlayMode();
        return;
      }
      const target = event.target;
      const interactive =
        target instanceof HTMLInputElement ||
        target instanceof HTMLSelectElement ||
        target instanceof HTMLTextAreaElement ||
        target?.closest?.("button, a, summary");
      if (interactive) return;

      if (event.code === "Space") {
        event.preventDefault();
        swapDirection();
      } else if (event.key.toLowerCase() === "s") {
        event.preventDefault();
        void toggleListening();
      } else if (event.key.toLowerCase() === "o") {
        event.preventDefault();
        if (state.overlayMode) exitOverlayMode();
        else enterOverlayMode();
      }
    });

    document.addEventListener("fullscreenchange", () => {
      if (!document.fullscreenElement && state.overlayMode && state.requestedFullscreen) {
        state.requestedFullscreen = false;
        exitOverlayMode();
      }
    });

    window.addEventListener("beforeunload", () => {
      stopListening({ quiet: true });
      for (const translator of chromeTranslators.values()) {
        void translator.then((instance) => instance.destroy?.()).catch(() => {});
      }
    });

    window.addEventListener("beforeinstallprompt", (event) => {
      event.preventDefault();
      state.installPrompt = event;
      dom.installButton.classList.add("is-ready");
    });

    window.addEventListener("appinstalled", () => {
      state.installPrompt = null;
      dom.installButton.hidden = true;
      showToast("Aplikasi berhasil dipasang");
    });
  }

  async function installApp() {
    const standalone = window.matchMedia("(display-mode: standalone)").matches || window.navigator.standalone === true;
    if (standalone) {
      showToast("Aplikasi sudah terpasang");
      return;
    }

    if (state.installPrompt) {
      state.installPrompt.prompt();
      const choice = await state.installPrompt.userChoice;
      if (choice?.outcome === "accepted") dom.installButton.hidden = true;
      state.installPrompt = null;
      return;
    }

    const isIOS = /iPhone|iPad|iPod/i.test(navigator.userAgent);
    showNotice(
      "Pasang Terjemah Live",
      isIOS
        ? "Di Safari, tekan Bagikan lalu pilih Tambahkan ke Layar Utama."
        : "Buka menu Chrome, lalu pilih Instal Terjemah Live atau Tambahkan ke layar utama.",
    );
  }

  function registerServiceWorker() {
    if (!("serviceWorker" in navigator) || !window.isSecureContext) return;
    navigator.serviceWorker.register("./service-worker.js").catch(() => {
      // The live translator remains usable if offline support cannot register.
    });
  }

  async function initialize() {
    registerServiceWorker();
    if (window.matchMedia("(display-mode: standalone)").matches || window.navigator.standalone === true) {
      dom.installButton.hidden = true;
    }
    applyDirectionUI();
    applySettingsUI();
    bindSettings();
    bindEvents();
    renderCaption();

    if (isMobileDevice()) {
      dom.settingsPanel.open = false;
    }

    if (SpeechRecognition) {
      setSupport(dom.speechIcon, dom.speechSupport, "ready", "Siap meminta mikrofon");
    } else {
      setSupport(dom.speechIcon, dom.speechSupport, "error", "Perlu Chrome desktop");

    }

    await checkTranslatorAvailability();
  }

  void initialize();
})();
