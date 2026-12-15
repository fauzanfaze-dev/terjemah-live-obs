import { createHash, timingSafeEqual } from "node:crypto";
import { readFile, stat } from "node:fs/promises";
import { createServer } from "node:http";
import { fileURLToPath } from "node:url";

const root = new URL("../", import.meta.url);
const host = process.env.HOST || "127.0.0.1";
const port = Number(process.env.PORT || 8787);
const operatorCode = process.env.OPERATOR_CODE || "";
const speechKey = process.env.AZURE_SPEECH_KEY || "";
const speechRegion = process.env.AZURE_SPEECH_REGION?.trim() || "";
const translatorKey = process.env.AZURE_TRANSLATOR_KEY || "";
const translatorRegion = process.env.AZURE_TRANSLATOR_REGION?.trim() || "";
const speechConfigured = Boolean(speechKey && /^[a-z0-9-]+$/.test(speechRegion));
const languages = new Set(["id", "en", "fa"]);

if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error("PORT harus 1–65535.");
if (operatorCode && !/^[\x21-\x7e]{16,256}$/.test(operatorCode)) {
  throw new Error("OPERATOR_CODE harus berisi 16–256 karakter ASCII tanpa spasi.");
}
if (!["localhost", "127.0.0.1", "::1"].includes(host) && !operatorCode) {
  throw new Error("Isi OPERATOR_CODE ketika server tersedia di luar localhost.");
}

const files = new Map([
  ["/", "index.html"],
  ["/index.html", "index.html"],
  ["/styles.css", "styles.css"],
  ["/app.js", "app.js"],
  ["/enhanced.mjs", "enhanced.mjs"],
  ["/manifest.webmanifest", "manifest.webmanifest"],
  ["/service-worker.js", "service-worker.js"],
  ["/icons/app-icon.svg", "icons/app-icon.svg"],
  ["/icons/icon-192.png", "icons/icon-192.png"],
  ["/icons/icon-512.png", "icons/icon-512.png"],
  ["/icons/icon-maskable-512.png", "icons/icon-maskable-512.png"],
  ["/icons/apple-touch-icon.png", "icons/apple-touch-icon.png"],
]);
const mime = {
  html: "text/html; charset=utf-8", css: "text/css; charset=utf-8",
  js: "text/javascript; charset=utf-8", mjs: "text/javascript; charset=utf-8",
  webmanifest: "application/manifest+json", png: "image/png", svg: "image/svg+xml",
};
let cachedToken;
let tokenRequest;

class ApiError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

function json(response, status, body) {
  response.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store",
    "X-Content-Type-Options": "nosniff",
  });
  response.end(JSON.stringify(body));
}

function authorized(header) {
  if (!operatorCode) return true;
  const digest = (value) => createHash("sha256").update(value).digest();
  return timingSafeEqual(digest(header || ""), digest(`Bearer ${operatorCode}`));
}

async function readJson(request) {
  if (!request.headers["content-type"]?.toLowerCase().startsWith("application/json")) {
    throw new ApiError(415, "Gunakan application/json.");
  }
  const limit = 16000;
  const chunks = [];
  let length = 0;
  for await (const chunk of request.iterator({ destroyOnReturn: false })) {
    length += chunk.length;
    if (length > limit) {
      request.resume();
      throw new ApiError(413, "Data permintaan terlalu besar.");
    }
    chunks.push(chunk);
  }
  try {
    const result = JSON.parse(Buffer.concat(chunks).toString("utf8"));
    if (!result || typeof result !== "object" || Array.isArray(result)) throw new Error();
    return result;
  } catch (_error) {
    throw new ApiError(400, "Permintaan JSON tidak valid.");
  }
}

async function getToken() {
  if (!speechConfigured) throw new ApiError(503, "Azure Speech belum dikonfigurasi.");
  if (cachedToken && cachedToken.exp > Date.now()) return cachedToken.data;
  if (!tokenRequest) {
    tokenRequest = (async () => {
      const result = await fetch(`https://${speechRegion}.api.cognitive.microsoft.com/sts/v1.0/issueToken`, {
        method: "POST",
        headers: { "Ocp-Apim-Subscription-Key": speechKey },
        signal: AbortSignal.timeout(6500),
      });
      if (!result.ok) throw new ApiError(502, "Azure Speech menolak kunci atau wilayah yang dikonfigurasi.");
      const token = (await result.text()).trim();
      if (!token) throw new ApiError(502, "Azure Speech tidak mengembalikan token.");
      const data = { region: speechRegion, token };
      cachedToken = { data, exp: Date.now() + 2 * 60 * 1000 };
      return data;
    })().finally(() => {
      tokenRequest = undefined;
    });
  }
  return tokenRequest;
}

async function translate({ text, from, targets }) {
  if (!translatorKey) throw new ApiError(503, "Azure Translator belum dikonfigurasi.");
  if (typeof text !== "string" || !text.trim() || text.length > 4500
    || !languages.has(from) || !Array.isArray(targets) || targets.length < 1 || targets.length > 2
    || new Set(targets).size !== targets.length || targets.some((code) => code === from || !languages.has(code))) {
    throw new ApiError(400, "Teks atau pasangan bahasa di luar batas yang didukung.");
  }
  const url = new URL("https://api.cognitive.microsofttranslator.com/translate");
  url.searchParams.set("api-version", "3.0");
  url.searchParams.set("from", from);
  for (const target of targets) url.searchParams.append("to", target);
  const result = await fetch(url, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "Ocp-Apim-Subscription-Key": translatorKey,
      ...(translatorRegion ? { "Ocp-Apim-Subscription-Region": translatorRegion } : {}),
    },
    body: JSON.stringify([{ Text: text }]),
    signal: AbortSignal.timeout(6500),
  });
  if (!result.ok) throw new ApiError(502, "Azure Translator menolak permintaan. Periksa kunci, wilayah, dan kuota.");
  const [entry] = await result.json();
  const translations = targets.map((language) => {
    const translated = entry?.translations?.find(({ to }) => to === language);
    if (typeof translated?.text !== "string" || !translated.text.trim()) {
      throw new ApiError(502, "Azure Translator mengembalikan hasil tidak lengkap.");
    }
    return { language, text: translated.text };
  });
  return { translations };
}

async function api(request, response, path) {
  if (request.method !== "POST") throw new ApiError(405, "Metode tidak didukung.");
  if (request.headers["x-terjemah-client"] !== "1" || !authorized(request.headers.authorization)) {
    throw new ApiError(401, "Kode operator belum benar. Isi kode pada Mode lanjutan.");
  }
  const payload = await readJson(request);
  switch (path) {
    case "/api/status":
      if (payload.translate && !translatorKey) throw new ApiError(503, "Azure Translator belum dikonfigurasi.");
      if (payload.speech && !speechConfigured) throw new ApiError(503, "Azure Speech belum dikonfigurasi.");
      json(response, 200, { ok: true });
      return;
    case "/api/speech-token":
      json(response, 200, await getToken());
      return;
    case "/api/translate":
      json(response, 200, await translate(payload));
      return;
    default:
      throw new ApiError(404, "Rute tidak ditemukan.");
  }
}

const server = createServer(async (request, response) => {
  try {
    const path = new URL(request.url, "http://localhost").pathname;
    if (path.startsWith("/api/")) {
      await api(request, response, path);
      return;
    }
    const file = files.get(path);
    if (!file || !["GET", "HEAD"].includes(request.method)) throw new ApiError(404, "Halaman tidak ditemukan.");
    const location = fileURLToPath(new URL(file, root));
    const body = request.method === "HEAD" ? null : await readFile(location);
    response.writeHead(200, {
      "Content-Type": mime[file.split(".").pop()],
      "Content-Length": body?.length ?? (await stat(location)).size,
      "Cache-Control": "no-cache",
      "X-Content-Type-Options": "nosniff",
    });
    response.end(body);
  } catch (error) {
    if (!response.headersSent && !response.destroyed) {
      json(response, error instanceof ApiError ? error.status : 502,
        { error: error instanceof ApiError ? error.message : "Layanan tidak dapat dihubungi." });
    }
  }
});
server.requestTimeout = 15000;
server.headersTimeout = 10000;
server.listen(port, host, () => console.log(`Terjemah Live aktif di http://${host.includes(":") ? `[${host}]` : host}:${port}`));
