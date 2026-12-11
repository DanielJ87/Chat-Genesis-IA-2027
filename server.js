import express from "express";
import cors from "cors";
import dotenv from "dotenv";
import path from "path";
import { fileURLToPath } from "url";
import { GoogleGenAI } from "@google/genai";
import { buildZuriSystemPrompt } from "./prompts/zuriIdentity.js";
import { SAFE_PROJECT_FILES, createV5Engine } from "./modules/toolRunner.js";

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
const PORT = process.env.PORT || 3000;
const APP_ENV = process.env.APP_ENV || "development";
const FLASH_MODEL = process.env.GEMINI_MODEL || "gemini-2.5-flash";
const PRO_MODEL = process.env.GEMINI_PRO_MODEL || "gemini-2.5-pro";

const engine = createV5Engine(__dirname);

function getClient() {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey === "tu_clave_api_aqui") return null;
  return new GoogleGenAI({ apiKey });
}

function resolveModel(requested) {
  if (requested === "pro") return PRO_MODEL;
  if (requested === "flash") return FLASH_MODEL;
  return requested || FLASH_MODEL;
}

function buildContents(history = [], message = "", attachment = null, inspectFileName = "") {
  const contents = [];
  if (Array.isArray(history)) {
    for (const m of history.slice(-30)) {
      if (!m || typeof m.text !== "string" || !m.text.trim()) continue;
      const role = m.role === "assistant" || m.role === "model" ? "model" : "user";
      contents.push({ role, parts: [{ text: m.text }] });
    }
  }

  let promptText = message.trim();
  if (inspectFileName && SAFE_PROJECT_FILES.has(inspectFileName)) {
    try {
      const inspected = engine.inspectFile(inspectFileName);
      promptText += `\n\n[Contexto del archivo ${inspectFileName} (${inspected.lines} lineas)]:\n${inspected.content.slice(0, 16000)}`;
    } catch {}
  }

  const parts = [{ text: promptText }];
  if (attachment && attachment.base64 && attachment.mimeType) {
    parts.push({
      inlineData: {
        data: attachment.base64,
        mimeType: attachment.mimeType
      }
    });
  }

  contents.push({ role: "user", parts });
  return contents;
}

app.use(cors());
app.use(express.json({ limit: "15mb" }));
app.use(express.static(__dirname));

app.get("/api/health", (req, res) => {
  const configured = Boolean(process.env.GEMINI_API_KEY && process.env.GEMINI_API_KEY !== "tu_clave_api_aqui");
  res.json({
    ok: true,
    version: "5.0.0",
    assistant: "ZURI IA v5.0",
    environment: APP_ENV,
    models: { flash: FLASH_MODEL, pro: PRO_MODEL },
    geminiConfigured: configured,
    backups: engine.listBackups(),
    audit: engine.getAudit().slice(0, 20),
    allowedFiles: Array.from(SAFE_PROJECT_FILES)
  });
});

app.post("/api/chat", async (req, res) => {
  try {
    const { message, history = [], profile = "arquitecto", depth = "equilibrado", customPrompt = "", attachment = null, inspectFileName = "", modelTier = "flash" } = req.body || {};
    if (!message || typeof message !== "string" || !message.trim()) {
      return res.status(400).json({ error: "Escribe un mensaje para ZURI IA v5.0." });
    }
    const ai = getClient();
    if (!ai) {
      return res.status(503).json({
        error: "GEMINI_API_KEY no configurada.",
        details: "Configura GEMINI_API_KEY en tu archivo .env."
      });
    }

    const modelName = resolveModel(modelTier);
    const response = await ai.models.generateContent({
      model: modelName,
      contents: buildContents(history, message, attachment, inspectFileName),
      config: {
        systemInstruction: buildZuriSystemPrompt({ profile, depth, customPrompt }),
        temperature: depth === "profundo" ? 0.45 : profile === "creativo" ? 0.9 : 0.7
      }
    });

    return res.json({
      assistant: "ZURI IA v5.0",
      model: modelName,
      reply: response?.text || "No pude generar respuesta."
    });
  } catch (err) {
    console.error("Error en /api/chat:", err);
    return res.status(500).json({ error: "Error en ZURI IA v5.0.", details: err?.message });
  }
});

app.post("/api/chat/stream", async (req, res) => {
  res.setHeader("Content-Type", "text/event-stream");
  res.setHeader("Cache-Control", "no-cache");
  res.setHeader("Connection", "keep-alive");

  const emit = (obj) => res.write(`data: ${JSON.stringify(obj)}\n\n`);

  try {
    const { message, history = [], profile = "arquitecto", depth = "equilibrado", customPrompt = "", attachment = null, inspectFileName = "", modelTier = "flash" } = req.body || {};
    if (!message || typeof message !== "string" || !message.trim()) {
      emit({ type: "error", error: "Mensaje vacio." });
      return res.end();
    }

    const ai = getClient();
    if (!ai) {
      emit({ type: "error", error: "Configura GEMINI_API_KEY en .env para activar ZURI IA v5.0." });
      return res.end();
    }

    const modelName = resolveModel(modelTier);
    const stream = await ai.models.generateContentStream({
      model: modelName,
      contents: buildContents(history, message, attachment, inspectFileName),
      config: {
        systemInstruction: buildZuriSystemPrompt({ profile, depth, customPrompt }),
        temperature: depth === "profundo" ? 0.45 : profile === "creativo" ? 0.9 : 0.7
      }
    });

    let fullText = "";
    for await (const chunk of stream) {
      const piece = chunk?.text || "";
      if (piece) {
        fullText += piece;
        emit({ type: "delta", text: piece });
      }
    }

    emit({ type: "done", fullText, model: modelName });
    res.end();
  } catch (err) {
    console.error("Error en /api/chat/stream:", err);
    emit({ type: "error", error: err?.message || "Error durante el streaming." });
    res.end();
  }
});

app.post("/api/repair/diagnose", async (req, res) => {
  try {
    const { targetFile = "index.html", issue = "", context = "", modelTier = "pro" } = req.body || {};
    const current = engine.inspectFile(targetFile);

    let diagnosis = `Analisis sobre '${targetFile}': ${issue || "revision tecnica solicitada"}.`;
    let changeSummary = "Propuesta de mejora con respaldo automatico previo.";
    let proposedContent = current.content;

    const ai = getClient();
    if (ai) {
      const prompt = `
Eres el motor de reparacion segura de ZURI IA v5.0.
Analiza '${targetFile}' y devuelve EXCLUSIVAMENTE un objeto JSON valido (sin markdown):
{
  "diagnosis": "diagnostico claro del problema o mejora",
  "changeSummary": "resumen concreto de los cambios",
  "proposedContent": "codigo completo y funcional del archivo"
}

Problema o mejora:
${issue || "Mejorar estabilidad, claridad y manejo de errores"}

Contexto adicional:
${context || "Ninguno"}

Contenido actual de ${targetFile}:
${current.content.slice(0, 30000)}
`.trim();

      const resp = await ai.models.generateContent({
        model: resolveModel(modelTier),
        contents: prompt,
        config: { systemInstruction: "Responde unicamente con JSON valido.", temperature: 0.2 }
      });

      const match = (resp?.text || "").trim().match(/\{[\s\S]*\}/);
      if (match) {
        const parsed = JSON.parse(match[0]);
        if (parsed.diagnosis) diagnosis = parsed.diagnosis;
        if (parsed.changeSummary) changeSummary = parsed.changeSummary;
        if (typeof parsed.proposedContent === "string" && parsed.proposedContent.trim().length > 0) {
          proposedContent = parsed.proposedContent;
        }
      }
    }

    const proposal = engine.createRepairProposal({
      targetFile,
      diagnosis,
      changeSummary,
      proposedContent
    });

    return res.json(proposal);
  } catch (err) {
    console.error("Error en /api/repair/diagnose:", err);
    return res.status(400).json({ error: err?.message || "No se pudo diagnosticar." });
  }
});

app.post("/api/repair/permission", (req, res) => {
  try {
    const { patchId, granted = false } = req.body || {};
    const result = engine.decideRepair({ patchId, granted: Boolean(granted), appEnv: APP_ENV });
    return res.json(result);
  } catch (err) {
    return res.status(400).json({ applied: false, error: err?.message || "No se pudo procesar el permiso." });
  }
});

app.post("/api/repair/restore", (req, res) => {
  try {
    const { targetFile, backupFile } = req.body || {};
    const result = engine.restoreBackup({ targetFile, backupFile });
    return res.json(result);
  } catch (err) {
    return res.status(400).json({ restored: false, error: err?.message || "No se pudo restaurar." });
  }
});

app.listen(PORT, () => {
  console.log(`ZURI IA v5.0 activa en http://localhost:${PORT} (flash: ${FLASH_MODEL}, pro: ${PRO_MODEL}, env: ${APP_ENV})`);
});
