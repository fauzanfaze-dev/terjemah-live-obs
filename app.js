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
    autoDetect: document.getElementById("autoDetect"),
    dualSubtitle: document.getElementById("dualSubtitle"),
    useAzureSpeech: document.getElementById("useAzureSpeech"),
    phraseList: document.getElementById("phraseList"),
    operatorCode: document.getElementById("operatorCode"),
    testAudioButton: document.getElementById("testAudioButton"),
    audioDevice: document.getElementById("audioDevice"),
    audioLevel: document.getElementById("audioLevel"),
    audioStatus: document.getElementById("audioStatus"),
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
    autoDetect: false,
    dualSubtitle: false,
    useAzureSpeech: false,
    detectedLanguage: "",
    isStarting: false,
    clearTimer: null,
    toastTimer: null,
    audioDevice: "",
    audioTest: null,
    audioTesting: false,
    audioTestId: 0,
    meter: null,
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
    const current = options.source || state.detectedLanguage;
    const targets = current ? getTargets(options, current).map((code) => LANGUAGES[code].name).join(" + ") : "";
    dom.directionOptions.forEach((button) => {
      const active = !state.autoDetect && button.dataset.direction === state.settings.direction;
      button.classList.toggle("is-active", active);
      button.setAttribute("aria-pressed", String(active));
    });
    dom.languagePair.value = state.settings.direction;
    dom.autoDetect.checked = state.autoDetect;
    dom.dualSubtitle.checked = state.dualSubtitle;
    dom.useAzureSpeech.checked = state.useAzureSpeech;
    dom.directionSummary.textContent = state.autoDetect
      ? "Auto Detect · Indonesia, Inggris, Persia."
      : `${LANGUAGES[current].name} didengar, ${targets} ditampilkan.`;
    dom.sourceLanguageLabel.textContent = current
      ? `${state.autoDetect ? "Terdeteksi" : "Mendengar"} ${LANGUAGES[current].name}`
      : "Menunggu deteksi bahasa";
    dom.targetLanguageLabel.textContent = targets ? `Menampilkan ${targets}` : "Terjemahan mengikuti bahasa yang terdeteksi";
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
    dom.testAudioButton.disabled = active;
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
    const source = state.autoDetect ? "" : pair[0];
    return {
      source, pair, dual: state.dualSubtitle,
      azureSpeech: state.autoDetect || source === "fa" || state.useAzureSpeech,
      azureTranslate: state.autoDetect || state.dualSubtitle || pair.includes("fa"),
    };
  }

  function getTargets(options, language) {
    if (options.dual) return LANGUAGE_ORDER.filter((code) => code !== language);
    const preferred = options.pair[1];
    return [preferred === language ? options.pair[0] : preferred];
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
            if (!run || run.options.azureTranslate || run.options.pair.join("-") !== key || !state.isStarting) return;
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

  function prepareDefaultTranslator() {
    try {
      // A user gesture can be needed when the Chrome pair is not installed yet.
      void chromeTranslator("id", "en").catch(() => {});
    } catch (_error) {
      // The standard start path can retry on the next microphone click.
    }
  }

  function withTimeout(task, delay, message) {
    return new Promise((resolve, reject) => {
      const timer = window.setTimeout(() => reject(new Error(message)), delay);
      Promise.resolve(task).then(resolve, reject).finally(() => window.clearTimeout(timer));
    });
  }

  function queueCaption(run, value, language) {
    const text = normalizeCaption(value);
    if (state.session !== run || !text || !Object.hasOwn(LANGUAGES, language)) return;
    if (!run.options.source && state.detectedLanguage !== language) {
      state.detectedLanguage = language;
      applyDirectionUI();
      setStatus("listening", `Terdeteksi ${LANGUAGES[language].name}`);
    }
    run.pending = { text, language };
    if (!run.translating) void drainCaptions(run);
  }

  async function drainCaptions(run) {
    run.translating = true;
    try {
      while (state.session === run && run.pending) {
        const { text, language } = run.pending;
        run.pending = null;
        const targets = getTargets(run.options, language);
        try {
          const translations = await run.translate(text, language, targets);
          if (state.session !== run) return;
          if (!run.options.source && state.detectedLanguage !== language) continue;
          displaySegment(text, language, translations);
          if (!run.options.azureTranslate) setSupport(dom.translatorIcon, dom.translatorSupport, "ready", "Chrome siap");
        } catch (error) {
          if (state.session !== run) return;
          if (run.options.azureTranslate || run.options.azureSpeech) {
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

  async function refreshDevices() {
    if (!navigator.mediaDevices?.enumerateDevices) return;
    const devices = await navigator.mediaDevices.enumerateDevices();
    const options = [new Option("Default Chrome", "")];
    for (const device of devices.filter((entry) => entry.kind === "audioinput" && entry.deviceId && entry.deviceId !== "default")) {
      options.push(new Option(device.label || `Mikrofon ${options.length}`, device.deviceId));
    }
    dom.audioDevice.replaceChildren(...options);
    if (!options.some((option) => option.value === state.audioDevice)) state.audioDevice = "";
    dom.audioDevice.value = state.audioDevice;
  }

  async function openAudio(deviceId) {
    if (!navigator.mediaDevices?.getUserMedia) throw new Error("Akses audio tidak tersedia di browser ini.");
    return navigator.mediaDevices.getUserMedia({
      audio: {
        ...(deviceId ? { deviceId: { exact: deviceId } } : {}),
        echoCancellation: true,
        noiseSuppression: true,
      },
    });
  }

  function stopMeter() {
    if (!state.meter) return;
    const { context, timer } = state.meter;
    state.meter = null;
    window.clearInterval(timer);
    void context.close().catch(() => {});
    dom.audioLevel.value = 0;
  }

  function startMeter(stream) {
    stopMeter();
    try {
      const AudioContext = window.AudioContext || window.webkitAudioContext;
      if (!AudioContext) return;
      const context = new AudioContext();
      const analyser = context.createAnalyser();
      analyser.fftSize = 512;
      context.createMediaStreamSource(stream).connect(analyser);
      const samples = new Float32Array(analyser.fftSize);
      const timer = window.setInterval(() => {
        analyser.getFloatTimeDomainData(samples);
        let peak = 0;
        for (const sample of samples) peak = Math.max(peak, Math.abs(sample));
        dom.audioLevel.value = Math.round(peak * 100);
      }, 110);
      state.meter = { context, timer };
      void context.resume().catch(() => {});
    } catch (_error) {
      dom.audioStatus.textContent = "Meter level tidak tersedia di browser ini.";
    }
  }

  function stopStream(stream) {
    stream?.getTracks().forEach((track) => track.stop());
  }

  function stopAudioTest() {
    state.audioTestId += 1;
    if (!state.audioTest && !state.audioTesting) return;
    stopStream(state.audioTest);
    state.audioTest = null;
    state.audioTesting = false;
    stopMeter();
    dom.testAudioButton.textContent = "Uji mikrofon";
    dom.audioStatus.textContent = "Tes mikrofon dihentikan.";
  }

  async function toggleAudioTest() {
    if (state.audioTest || state.audioTesting) {
      stopAudioTest();
      return;
    }
    if (state.session) return;
    const testId = ++state.audioTestId;
    state.audioTesting = true;
    dom.testAudioButton.textContent = "Batalkan tes";
    dom.audioStatus.textContent = "Meminta akses mikrofon…";
    try {
      const stream = await openAudio(state.audioDevice);
      if (testId !== state.audioTestId || state.session) {
        stopStream(stream);
        return;
      }
      state.audioTest = stream;
      startMeter(stream);
      dom.audioStatus.textContent = "Tes aktif. Bicara untuk melihat level input.";
      void refreshDevices().catch(() => {});
    } catch (_error) {
      if (testId === state.audioTestId) dom.audioStatus.textContent = "Input gagal dibuka. Periksa izin atau pilih Default Chrome.";
    } finally {
      if (testId === state.audioTestId) {
        state.audioTesting = false;
        dom.testAudioButton.textContent = state.audioTest ? "Hentikan tes" : "Uji mikrofon";
      }
    }
  }

  async function prepareStream(run, mandatory) {
    const stream = await openAudio(state.audioDevice);
    if (state.session !== run) {
      stopStream(stream);
      return false;
    }
    run.stream = stream;
    startMeter(stream);
    dom.audioStatus.textContent = "Input terpilih sedang dipakai.";
    void refreshDevices().catch(() => {});
    stream.getAudioTracks()[0]?.addEventListener("ended", () => {
      if (state.session !== run) return;
      if (mandatory) void fallBack(run, new Error("Sumber suara terputus."));
      else restartOnDefaultDevice(run);
    }, { once: true });
    return true;
  }

  function markListening(run) {
    if (state.session !== run) return;
    state.isStarting = false;
    const source = run.options.source;
    setStatus("listening", source ? `Mendengar ${LANGUAGES[source].name}` : "Mendeteksi bahasa…");
    setSupport(dom.speechIcon, dom.speechSupport, "ready", run.options.azureSpeech ? "Azure Speech aktif" : "Mikrofon aktif");
    updateStartButton();
  }

  function restartOnDefaultDevice(run) {
    if (state.session !== run) return;
    if (run.options.azureTranslate) {
      void fallBack(run, new Error("Input audio terpilih tidak tersedia."));
      return;
    }
    state.audioDevice = "";
    dom.audioDevice.value = "";
    stopListening({ quiet: true });
    void startListening("Input terpilih tidak tersedia. Mikrofon default Chrome digunakan.");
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
      queueCaption(run, segments.join(" "), run.options.source);
    };
    recognition.onerror = ({ error }) => {
      if (!isCurrent()) return;
      if (error === "no-speech" || error === "aborted") return;
      if (error === "audio-capture" && run.stream) {
        restartOnDefaultDevice(run);
        return;
      }
      if (error === "network") {
        if (run.options.azureTranslate) {
          void fallBack(run, new Error("Pengenalan suara kehilangan koneksi."));
          return;
        }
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
        if (run.options.azureTranslate) void fallBack(run, new Error(messages[error]));
        else failStandard(run, new Error(messages[error]));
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
          if (run.stream) restartOnDefaultDevice(run);
          else if (run.options.azureTranslate) void fallBack(run, new Error("Mikrofon gagal disambungkan kembali."));
          else failStandard(run, error);
        }
      }, run.chromeRetryDelay || 450);
    };
    const track = run.stream?.getAudioTracks()[0];
    if (track) recognition.start(track);
    else recognition.start();
  }

  async function startListening(noticeMessage = "") {
    if (state.session) return;
    if (!window.isSecureContext) {
      showNotice("Halaman harus aman", "Buka aplikasi melalui HTTPS atau localhost untuk memakai mikrofon.");
      setStatus("error", "HTTPS diperlukan");
      return;
    }
    const options = sessionOptions();
    const enhanced = options.azureSpeech || options.azureTranslate;
    const run = { options, controller: new AbortController(), pending: null, translating: false };
    state.session = run;
    state.isStarting = true;
    state.detectedLanguage = "";
    stopAudioTest();
    if (!noticeMessage) hideNotice();
    setStatus("preparing", "Menyiapkan penerjemah…");
    updateStartButton();
    if (enhanced) prepareDefaultTranslator();
    try {
      if (!options.azureSpeech && !SpeechRecognition) throw new Error("Gunakan Chrome desktop yang mendukung pengenalan suara.");
      if (!options.azureTranslate) {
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
      }
      let cloud;
      if (enhanced && state.session === run) {
        const { createCloud } = await import("./enhanced.mjs?v=1.2.0");
        if (state.session !== run) return;
        cloud = createCloud(dom.operatorCode.value.trim(), run.controller.signal);
        await cloud.prepare(options.azureSpeech, options.azureTranslate);
        if (options.azureTranslate) run.translate = cloud.translate;
      }
      if (state.session !== run) return;
      setSupport(dom.translatorIcon, dom.translatorSupport, "ready", options.azureTranslate ? "Azure Translator siap" : "Chrome siap");
      if (options.azureSpeech) {
        if (!await prepareStream(run, true)) return;
        const phrases = dom.phraseList.value.split(/[\n,]/).map((value) => value.trim()).filter(Boolean).slice(0, 40);
        const speech = await cloud.startSpeech({
          source: options.source, locales: LANGUAGES, stream: run.stream, phrases,
          onResult: (text, language) => queueCaption(run, text, language),
          onError: (error) => void fallBack(run, error),
        });
        if (state.session !== run) {
          speech.close();
          return;
        }
        run.closeSpeech = speech.close;
        markListening(run);
        return;
      }
      setStatus("preparing", "Meminta akses mikrofon…");
      if (state.audioDevice && supportsChromeTrack()) {
        try {
          if (!await prepareStream(run, false)) return;
          startChromeRecognition(run);
        } catch (_error) {
          restartOnDefaultDevice(run);
        }
      } else {
        if (state.audioDevice) dom.audioStatus.textContent = "Browser menggunakan perangkat default Chrome.";
        startChromeRecognition(run);
      }
    } catch (error) {
      if (state.session !== run) return;
      if (enhanced) await fallBack(run, error);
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
    state.autoDetect = false;
    state.dualSubtitle = false;
    state.useAzureSpeech = false;
    state.audioDevice = "";
    dom.audioDevice.value = "";
    applyDirectionUI();
    const message = `${error?.message || "Layanan tambahan terputus."} Sekarang mendengarkan bahasa Indonesia.`;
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
      run.closeSpeech?.();
      stopStream(run.stream);
      if (run.stream) {
        stopMeter();
        dom.audioStatus.textContent = "Input audio dihentikan.";
      }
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
    const hasChange = (next.direction && next.direction !== state.settings.direction)
      || ["autoDetect", "dualSubtitle", "useAzureSpeech"].some((key) => typeof next[key] === "boolean" && next[key] !== state[key]);
    if (!hasChange) return;
    const wasRunning = Boolean(state.session);
    if (wasRunning) stopListening({ quiet: true });
    if (next.direction) state.settings.direction = next.direction;
    if (typeof next.autoDetect === "boolean") state.autoDetect = next.autoDetect;
    if (typeof next.dualSubtitle === "boolean") state.dualSubtitle = next.dualSubtitle;
    if (typeof next.useAzureSpeech === "boolean") state.useAzureSpeech = next.useAzureSpeech;
    state.detectedLanguage = "";
    clearCaption();
    hideNotice();
    applyDirectionUI();
    if (wasRunning) void startListening();
    else if (sessionOptions().azureSpeech || sessionOptions().azureTranslate) {
      setSupport(dom.translatorIcon, dom.translatorSupport, "waiting", "Diperiksa saat mulai");
    } else void checkTranslatorAvailability();
  }

  function swapDirection() {
    const [source, target] = state.settings.direction.split("-");
    changeMode({ direction: `${target}-${source}`, autoDetect: false });
  }

  function showDemo() {
    const options = sessionOptions();
    const language = options.source || state.detectedLanguage || options.pair[0];
    const translations = getTargets(options, language).map((code) => ({ language: code, text: LANGUAGES[code].demo }));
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
    if (state.session || options.azureSpeech || options.azureTranslate || state.settings.direction !== direction) return;
    if (["available", "readily"].includes(availability)) {
      setSupport(dom.translatorIcon, dom.translatorSupport, "ready", "Paket bahasa tersedia");
    } else if (["downloadable", "downloading", "after-download"].includes(availability)) {
      setSupport(dom.translatorIcon, dom.translatorSupport, "waiting", "Diunduh saat mulai");
    } else {
      setSupport(dom.translatorIcon, dom.translatorSupport, "waiting", "Diperiksa saat mulai");
    }
  }

  function supportsChromeTrack() {
    const major = navigator.userAgent.match(/Chrom(?:e|ium)\/(\d+)/);
    return Boolean(major && Number(major[1]) >= 135);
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
      button.addEventListener("click", () => changeMode({ direction: button.dataset.direction, autoDetect: false }));
    });
    dom.languagePair.addEventListener("change", () => changeMode({ direction: dom.languagePair.value, autoDetect: false }));
    dom.autoDetect.addEventListener("change", () => changeMode({ autoDetect: dom.autoDetect.checked }));
    dom.dualSubtitle.addEventListener("change", () => changeMode({ dualSubtitle: dom.dualSubtitle.checked }));
    dom.useAzureSpeech.addEventListener("change", () => changeMode({ useAzureSpeech: dom.useAzureSpeech.checked }));
    dom.testAudioButton.addEventListener("click", () => void toggleAudioTest());
    dom.audioDevice.addEventListener("change", () => {
      state.audioDevice = dom.audioDevice.value;
      if (state.audioTest || state.audioTesting) {
        stopAudioTest();
        void toggleAudioTest();
      } else if (state.session) {
        stopListening({ quiet: true });
        void startListening();
      }
    });
    navigator.mediaDevices?.addEventListener?.("devicechange", () => void refreshDevices().catch(() => {}));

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
      stopAudioTest();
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
    void refreshDevices().catch(() => {});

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
