import express from "express";
import helmet from "helmet";
import multer from "multer";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const app = express();
const PORT = Number(process.env.PORT || 10000);
const API_KEY = process.env.GEMINI_API_KEY;
const OPENAI_API_KEY = process.env.OPENAI_API_KEY;
const OPENAI_IMAGE_MODEL = process.env.OPENAI_IMAGE_MODEL || "gpt-image-2.6-flare";
const MODEL = process.env.GEMINI_MODEL || "gemini-3.5-flash-lite";
const IMAGE_MODEL = process.env.GEMINI_IMAGE_MODEL || "gemini-2.0-flash-preview-image-generation";

app.disable("x-powered-by");
app.use(helmet({ contentSecurityPolicy: false }));
app.use(express.json({ limit: "15mb" }));


const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 12 * 1024 * 1024, files: 1 }
});

app.get("/health", (_req, res) => res.json({
  status: "ok", app: "CHAT GENESIS IA", version: "3.0.0",
  aiConfigured: Boolean(API_KEY), imageGenerationConfigured: Boolean(OPENAI_API_KEY)
}));

function requireKey(res) {
  if (!API_KEY) {
    res.status(503).json({ error: "Falta configurar GEMINI_API_KEY en las variables de entorno de Render." });
    return false;
  }
  return true;
}
async function geminiGenerate({ model = MODEL, contents, tools }) {
  const response = await fetch(
    `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(API_KEY)}`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        contents,
        ...(tools?.length ? { tools } : {}),
        generationConfig: { temperature: 0.7, maxOutputTokens: 8192 }
      })
    }
  );
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data?.error?.message || `Google AI respondió HTTP ${response.status}`);
  return data;
}
function extractText(data) {
  return (data?.candidates?.[0]?.content?.parts || [])
    .filter(p => typeof p.text === "string")
    .map(p => p.text).join("\n").trim();
}

function extractGrounding(data) {
  const metadata = data?.candidates?.[0]?.groundingMetadata || null;
  const sources = (metadata?.groundingChunks || [])
    .map(chunk => chunk?.web)
    .filter(source => source?.uri)
    .map(source => ({
      title: source.title || source.domain || "Fuente web",
      url: source.uri,
      domain: source.domain || ""
    }));
  const searchQueries = metadata?.webSearchQueries || metadata?.searchQueries || [];
  return { grounding: metadata, sources, searchQueries };
}

app.post("/api/chat", async (req, res) => {
  if (!requireKey(res)) return;
  try {
    const incoming = Array.isArray(req.body?.messages) ? req.body.messages : [];
    const contents = incoming.slice(-30).map(m => ({
      role: m?.role === "assistant" || m?.role === "model" ? "model" : "user",
      parts: [{ text: String(m?.content || "").slice(0, 12000) }]
    })).filter(m => m.parts[0].text.trim());
    if (!contents.length || contents.at(-1).role !== "user")
      return res.status(400).json({ error: "Escribí un mensaje antes de enviar." });

    const webSearch = req.body?.webSearch === true;
    if (webSearch) {
      const lastUserPart = contents.at(-1)?.parts?.[0];
      if (lastUserPart) lastUserPart.text += "\n\nRespondé con información actual consultando Google Search. Indicá fechas concretas y diferenciá hechos confirmados de datos no verificados.";
    }
    const data = await geminiGenerate({
      contents,
      ...(webSearch ? { tools: [{ google_search: {} }] } : {})
    });
    const reply = extractText(data);
    if (!reply) return res.status(502).json({ error: "El modelo no devolvió texto." });
    const web = webSearch ? extractGrounding(data) : { grounding: null, sources: [], searchQueries: [] };
    res.json({ reply, model: MODEL, webSearch, searchedAt: webSearch ? new Date().toISOString() : null, ...web });
  } catch (e) {
    console.error("chat:", e);
    res.status(502).json({ error: e.message || "No se pudo completar el chat." });
  }
});

app.post("/api/search", async (req, res) => {
  if (!requireKey(res)) return;
  try {
    const query = String(req.body?.query || "").trim().slice(0, 4000);
    if (!query) return res.status(400).json({ error: "Escribí qué querés buscar." });
    const data = await geminiGenerate({
      contents: [{ role: "user", parts: [{ text:
        `Buscá información actual en Internet sobre lo siguiente. Resumí los hallazgos, indicá fechas y enlazá fuentes cuando estén disponibles: ${query}`
      }]}],
      tools: [{ google_search: {} }]
    });
    const web = extractGrounding(data);
    res.json({ reply: extractText(data), searchedAt: new Date().toISOString(), ...web });
  } catch (e) {
    console.error("search:", e);
    res.status(502).json({ error: e.message || "No se pudo realizar la búsqueda web." });
  }
});

app.post("/api/analyze-file", upload.single("file"), async (req, res) => {
  if (!requireKey(res)) return;
  try {
    if (!req.file) return res.status(400).json({ error: "Adjuntá una foto o un PDF." });
    const mime = req.file.mimetype;
    if (!mime.startsWith("image/") && mime !== "application/pdf")
      return res.status(415).json({ error: "Formato no admitido. Usá una imagen o un PDF." });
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
    res.json({ reply: extractText(data), fileName: req.file.originalname });
  } catch (e) {
    console.error("file analysis:", e);
    res.status(502).json({ error: e.message || "No se pudo analizar el archivo." });
  }
});

app.post("/api/generate-image", async (req, res) => {
  if (!OPENAI_API_KEY) {
    return res.status(503).json({ error: "Falta configurar OPENAI_API_KEY en Render. Agregala en Environment para activar la generación de imágenes." });
  }
  try {
    const prompt = String(req.body?.prompt || "").trim().slice(0, 4000);
    if (!prompt) return res.status(400).json({ error: "Describí la imagen que querés crear." });

    const response = await fetch("https://api.openai.com/v1/images/generations", {
      method: "POST",
      headers: {
        "Authorization": `Bearer ${OPENAI_API_KEY}`,
        "Content-Type": "application/json"
      },
      body: JSON.stringify({
        model: OPENAI_IMAGE_MODEL,
        prompt,
        size: "1024x1024",
        quality: "medium",
        output_format: "png",
        n: 1
      })
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) {
      const message = data?.error?.message || `OpenAI respondió HTTP ${response.status}`;
      throw new Error(message);
    }
    const image = data?.data?.[0]?.b64_json;
    if (!image) throw new Error("OpenAI no devolvió una imagen. Revisá el acceso y la facturación de tu cuenta API.");
    res.json({ image, mimeType: "image/png", model: OPENAI_IMAGE_MODEL });
  } catch (e) {
    console.error("image generation:", e);
    res.status(502).json({ error: e.message || "No se pudo generar la imagen." });
  }
});

app.get("/api/capabilities", (_req, res) => res.json({
  chat: "server_gemini",
  webSearch: "google_search_grounding_enabled_for_chat_and_search",
  realTimeSearch: "on_demand_current_web_search_per_request",
  imageAnalysis: "gemini_multimodal",
  pdfAnalysis: "gemini_multimodal_pdf",
  imageGeneration: OPENAI_API_KEY ? "openai_images_api_ready" : "requires_OPENAI_API_KEY_in_render",
  voiceInput: "browser_speech_recognition_if_supported",
  voiceOutput: "browser_speech_synthesis_if_supported",
  memory: "browser_local_storage",
  codeGeneration: "through_chat",
  accountsAndBilling: "not_configured"
}));

app.get("/", (_req, res) => res.sendFile(path.join(__dirname, "index.html")));
app.use((_req, res) => res.status(404).json({ error: "Ruta no encontrada." }));

app.listen(PORT, "0.0.0.0", () => console.log(`CHAT GENESIS IA escuchando en ${PORT}`));
