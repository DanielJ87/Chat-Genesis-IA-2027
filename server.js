import express from "express";
import helmet from "helmet";
import multer from "multer";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const app = express();
const PORT = Number(process.env.PORT || 10000);
const API_KEY = process.env.GEMINI_API_KEY;
const MODEL = process.env.GEMINI_MODEL || "gemini-3.5-flash-lite";
const IMAGE_MODEL = process.env.GEMINI_IMAGE_MODEL || "gemini-3.1-flash-image";
const APP_VERSION = "3.1.0";

app.disable("x-powered-by");
app.use(helmet({ contentSecurityPolicy: false }));
app.use(express.json({ limit: "15mb" }));

const allowedOrigins = new Set([
  "https://chat-g-nesis-ia-5.onrender.com",
  "https://localhost",
  "http://localhost",
  "capacitor://localhost",
  process.env.APP_ORIGIN
].filter(Boolean));

app.use((req, res, next) => {
  const origin = req.headers.origin;
  if (origin && allowedOrigins.has(origin)) {
    res.setHeader("Access-Control-Allow-Origin", origin);
    res.setHeader("Vary", "Origin");
    res.setHeader("Access-Control-Allow-Methods", "GET, POST, OPTIONS");
    res.setHeader("Access-Control-Allow-Headers", "Content-Type, Authorization");
  }
  if (req.method === "OPTIONS") return res.sendStatus(204);
  next();
});

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 12 * 1024 * 1024, files: 1 },
  fileFilter: (_req, file, callback) => {
    const mime = String(file.mimetype || "");
    if (mime.startsWith("image/") || mime === "application/pdf") return callback(null, true);
    callback(new Error("Formato no admitido. Usá una imagen o un PDF."));
  }
});

app.get("/health", (_req, res) => res.json({
  status: "ok",
  app: "CHAT GENESIS IA",
  version: APP_VERSION,
  aiConfigured: Boolean(API_KEY),
  model: MODEL
}));

function requireKey(res) {
  if (!API_KEY) {
    res.status(503).json({ error: "Falta configurar GEMINI_API_KEY en las variables de entorno de Render." });
    return false;
  }
  return true;
}

async function geminiGenerate({ model = MODEL, contents, tools, systemInstruction, generationConfig }) {
  const body = {
    contents,
    ...(tools?.length ? { tools } : {}),
    ...(systemInstruction ? { systemInstruction } : {}),
    generationConfig: generationConfig || { temperature: 0.7, maxOutputTokens: 8192 }
  };
  let response;
  try {
    response = await fetch(
      "https://generativelanguage.googleapis.com/v1beta/models/" +
        encodeURIComponent(model) + ":generateContent?key=" + encodeURIComponent(API_KEY),
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(90000)
      }
    );
  } catch (error) {
    if (error?.name === "TimeoutError" || error?.name === "AbortError") {
      const timeout = new Error("Google AI tardó demasiado en responder. Intentá nuevamente.");
      timeout.status = 504;
      throw timeout;
    }
    throw error;
  }

  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    const error = new Error(data?.error?.message || "Google AI respondió HTTP " + response.status);
    error.status = response.status;
    throw error;
  }
  return data;
}

function extractText(data) {
  return (data?.candidates?.[0]?.content?.parts || [])
    .filter(part => typeof part.text === "string")
    .map(part => part.text)
    .join("\n")
    .trim();
}

function apiError(res, error, label) {
  console.error(label + ":", error);
  const status = Number.isInteger(error?.status) && error.status >= 400 && error.status <= 599
    ? error.status
    : 502;
  res.status(status).json({ error: error?.message || "No se pudo completar la solicitud." });
}

app.post("/api/chat", async (req, res) => {
  if (!requireKey(res)) return;
  try {
    const incoming = Array.isArray(req.body?.messages) ? req.body.messages : [];
    const contents = incoming.slice(-30).map(message => ({
      role: message?.role === "assistant" || message?.role === "model" ? "model" : "user",
      parts: [{ text: String(message?.content || "").slice(0, 12000) }]
    })).filter(message => message.parts[0].text.trim());

    if (!contents.length || contents.at(-1).role !== "user") {
      return res.status(400).json({ error: "Escribí un mensaje antes de enviar." });
    }

    const data = await geminiGenerate({
      contents,
      systemInstruction: {
        parts: [{
          text: "Sos GENESIS IA, un asistente virtual creado para esta aplicación. Respondé en el idioma del usuario, con claridad y honestidad. No afirmes ser ChatGPT, OpenAI ni Google. Podés explicar que el motor de lenguaje se conecta mediante la API de Google Gemini. No digas que tenés acceso al servidor, archivos privados, cuentas o herramientas que no se hayan conectado. No afirmes que podés modificarte o actualizarte sola: cualquier cambio de código requiere autorización del propietario y una implementación técnica."
        }]
      }
    });

    const reply = extractText(data);
    if (!reply) return res.status(502).json({ error: "El modelo no devolvió texto." });
    res.json({ reply, model: MODEL });
  } catch (error) {
    apiError(res, error, "chat");
  }
});

app.post("/api/search", async (req, res) => {
  if (!requireKey(res)) return;
  try {
    const query = String(req.body?.query || "").trim().slice(0, 4000);
    if (!query) return res.status(400).json({ error: "Escribí qué querés buscar." });

    const data = await geminiGenerate({
      contents: [{
        role: "user",
        parts: [{
          text: "Buscá información actual en Internet sobre lo siguiente. Resumí los hallazgos, indicá fechas y mencioná las fuentes disponibles: " + query
        }]
      }],
      tools: [{ google_search: {} }]
    });

    res.json({
      reply: extractText(data),
      grounding: data.candidates?.[0]?.groundingMetadata || null
    });
  } catch (error) {
    apiError(res, error, "search");
  }
});

app.post("/api/analyze-file", upload.single("file"), async (req, res) => {
  if (!requireKey(res)) return;
  try {
    if (!req.file) return res.status(400).json({ error: "Adjuntá una foto o un PDF." });

    const mime = String(req.file.mimetype || "");
    if (!mime.startsWith("image/") && mime !== "application/pdf") {
      return res.status(415).json({ error: "Formato no admitido. Usá una imagen o un PDF." });
    }

    const question = String(req.body?.question || "Analizá el archivo en español y explicá su contenido.").slice(0, 3000);
    const data = await geminiGenerate({
      contents: [{
        role: "user",
        parts: [
          { text: question },
          { inline_data: { mime_type: mime, data: req.file.buffer.toString("base64") } }
        ]
      }]
    });

    const reply = extractText(data);
    if (!reply) return res.status(502).json({ error: "El modelo no pudo analizar el archivo." });
    res.json({ reply, fileName: req.file.originalname });
  } catch (error) {
    apiError(res, error, "file analysis");
  }
});

app.post("/api/generate-image", async (req, res) => {
  if (!requireKey(res)) return;
  try {
    const prompt = String(req.body?.prompt || "").trim().slice(0, 2000);
    if (!prompt) return res.status(400).json({ error: "Describí la imagen que querés crear." });

    const data = await geminiGenerate({
      model: IMAGE_MODEL,
      contents: [{ role: "user", parts: [{ text: prompt }] }],
      generationConfig: { responseModalities: ["TEXT", "IMAGE"] }
    });

    const parts = data?.candidates?.[0]?.content?.parts || [];
    const imagePart = parts.find(part => part.inline_data?.data || part.inlineData?.data);
    const image = imagePart?.inline_data || imagePart?.inlineData;
    if (!image?.data) {
      const reason = data?.candidates?.[0]?.finishReason;
      throw new Error("El modelo no devolvió una imagen" + (reason ? " (motivo: " + reason + ")" : "") +
        ". Verificá el acceso y la cuota de GEMINI_IMAGE_MODEL en Google AI Studio.");
    }

    res.json({
      image: image.data,
      mimeType: image.mime_type || image.mimeType || "image/png"
    });
  } catch (error) {
    apiError(res, error, "image");
  }
});

app.get("/api/capabilities", (_req, res) => res.json({
  chat: "gemini_api",
  chatModel: MODEL,
  webSearch: "google_search_grounding",
  imageAnalysis: "gemini_multimodal",
  pdfAnalysis: "gemini_multimodal_pdf",
  imageGeneration: "gemini_api",
  imageModel: IMAGE_MODEL,
  voiceInput: "browser_speech_recognition_if_supported",
  voiceOutput: "browser_speech_synthesis_if_supported",
  memory: "browser_local_storage_only",
  codeGeneration: "through_chat",
  accountsAndBilling: "not_configured"
}));

app.get("/", (_req, res) => res.sendFile(path.join(__dirname, "index.html")));
app.use((_req, res) => res.status(404).json({ error: "Ruta no encontrada." }));

app.use((error, _req, res, _next) => {
  if (res.headersSent) return;
  if (error instanceof multer.MulterError && error.code === "LIMIT_FILE_SIZE") {
    return res.status(413).json({ error: "El archivo supera el límite de 12 MB." });
  }
  if (error?.message?.startsWith("Formato no admitido")) {
    return res.status(415).json({ error: error.message });
  }
  console.error("request:", error);
  res.status(500).json({ error: "Ocurrió un error interno al procesar la solicitud." });
});

app.listen(PORT, "0.0.0.0", () => {
  console.log("CHAT GENESIS IA " + APP_VERSION + " escuchando en " + PORT);
});
