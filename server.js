import "dotenv/config";
import express from "express";
import OpenAI from "openai";
import multer from "multer";
import pdf from "pdf-parse";
import mammoth from "mammoth";
import path from "path";
import { fileURLToPath } from "url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const app = express();
app.disable("x-powered-by");
app.use(express.json({ limit: "20mb" }));
app.use(express.static(path.join(__dirname, "public")));

const apiKey = process.env.OPENAI_API_KEY;
const ai = apiKey && apiKey !== "PEGA_TU_CLAVE_API_AQUI" ? new OpenAI({ apiKey }) : null;
const maxMb = Number(process.env.MAX_UPLOAD_MB || 15);
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: maxMb * 1024 * 1024, files: 1 }
});

const CHAT_MODEL = process.env.OPENAI_MODEL || "gpt-6.3-astra";
const IMAGE_MODEL = process.env.OPENAI_IMAGE_MODEL || "gpt-image-2.6-sunburst";
const instructions = `Eres GEMINI EXTRA IA, un asistente digital útil, amable y preciso.
Responde en español salvo que el usuario pida otro idioma. Adapta el nivel de detalle.
No inventes hechos, enlaces, fuentes ni capacidades. Si no sabes algo, dilo.
Cuando uses búsqueda web, resume los hallazgos y cita las fuentes o enlaces que el modelo proporcione.
Ayuda con escritura, estudio, programación, análisis y creatividad.`;

function requireAI(res) {
  if (!ai) {
    res.status(503).json({ error: "Falta configurar OPENAI_API_KEY en el archivo .env. Lee INSTRUCCIONES.txt." });
    return false;
  }
  return true;
}

app.get("/api/status", (_req, res) => {
  res.json({
    configured: Boolean(ai),
    model: CHAT_MODEL,
    features: { chat: true, webSearch: true, imageGeneration: true, fileAnalysis: true }
  });
});

app.post("/api/chat", async (req, res) => {
  if (!requireAI(res)) return;
  try {
    const { messages, webSearch = false } = req.body || {};
    if (!Array.isArray(messages) || messages.length < 1 || messages.length > 30) {
      return res.status(400).json({ error: "El historial no es válido (máximo 30 mensajes)." });
    }

    const input = messages.map((m) => {
      if (!["user", "assistant"].includes(m.role)) throw new Error("Rol de mensaje inválido.");
      if (typeof m.content === "string") {
        return { role: m.role, content: m.content.slice(0, 20000) };
      }
      if (m.role !== "user" || !Array.isArray(m.content)) throw new Error("Contenido multimodal inválido.");
      const content = m.content.slice(0, 6).map(part => {
        if (part.type === "input_text" && typeof part.text === "string") {
          return { type: "input_text", text: part.text.slice(0, 20000) };
        }
        if (part.type === "input_image" && typeof part.image_url === "string" &&
            /^data:image\/(png|jpeg|webp|gif);base64,/.test(part.image_url)) {
          return { type: "input_image", image_url: part.image_url, detail: "auto" };
        }
        throw new Error("Adjunto no válido.");
      });
      return { role: "user", content };
    });

    const payload = {
      model: CHAT_MODEL,
      instructions,
      input
    };
    if (webSearch) payload.tools = [{ type: "web_search" }];

    const response = await ai.responses.create(payload);
    res.json({ reply: response.output_text || "No pude generar una respuesta.", responseId: response.id || null });
  } catch (error) {
    console.error("Chat error:", error?.message || error);
    const status = error?.status === 401 ? 401 : 500;
    res.status(status).json({
      error: status === 401
        ? "La clave API no es válida. Revisa OPENAI_API_KEY."
        : (error?.message?.includes("model") ? "El modelo configurado no está disponible para tu cuenta. Revisa OPENAI_MODEL en .env." : "No se pudo completar la consulta. Revisa la conexión y la configuración de API.")
    });
  }
});

app.post("/api/image", async (req, res) => {
  if (!requireAI(res)) return;
  try {
    const prompt = String(req.body?.prompt || "").trim();
    if (!prompt || prompt.length > 4000) return res.status(400).json({ error: "Escribe una descripción de imagen (máximo 4000 caracteres)." });
    const result = await ai.images.generate({
      model: IMAGE_MODEL,
      prompt,
      size: "1024x1024"
    });
    const b64 = result.data?.[0]?.b64_json;
    if (!b64) throw new Error("El proveedor no devolvió la imagen.");
    res.json({ image: `data:image/png;base64,${b64}` });
  } catch (error) {
    console.error("Image error:", error?.message || error);
    res.status(500).json({ error: "No se pudo generar la imagen. Comprueba el acceso al modelo de imágenes y la facturación de API." });
  }
});

app.post("/api/extract", upload.single("file"), async (req, res) => {
  try {
    if (!req.file) return res.status(400).json({ error: "No se recibió ningún archivo." });
    const name = req.file.originalname || "archivo";
    const ext = path.extname(name).toLowerCase();
    let text = "";
    if (ext === ".txt" || ext === ".md" || ext === ".csv" || ext === ".json") {
      text = req.file.buffer.toString("utf8");
    } else if (ext === ".pdf") {
      const parsed = await pdf(req.file.buffer);
      text = parsed.text || "";
    } else if (ext === ".docx") {
      const parsed = await mammoth.extractRawText({ buffer: req.file.buffer });
      text = parsed.value || "";
    } else {
      return res.status(415).json({ error: "Formato no admitido. Usa PDF, DOCX, TXT, MD, CSV o JSON. Para imágenes, adjúntalas directamente al chat." });
    }
    text = text.trim().slice(0, 45000);
    if (!text) return res.status(422).json({ error: "No se pudo extraer texto del archivo. Si es un PDF escaneado, conviértelo a texto primero." });
    res.json({ name, text, truncated: text.length >= 45000 });
  } catch (error) {
    console.error("Extract error:", error?.message || error);
    res.status(500).json({ error: "No se pudo leer el archivo. Comprueba que no esté dañado o protegido." });
  }
});

app.get("*", (_req, res) => res.sendFile(path.join(__dirname, "public", "index.html")));

const port = Number(process.env.PORT || 3000);
app.listen(port, "0.0.0.0", () => console.log(`GEMINI EXTRA IA disponible en http://localhost:${port}`));
