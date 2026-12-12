import express from "express";
import path from "node:path";
import dns from "node:dns/promises";
import net from "node:net";
import multer from "multer";
import pdfParse from "pdf-parse";
import mammoth from "mammoth";

const app = express();
const PORT = process.env.PORT || 10000;
const VERSION = "15.2.0";
const APP_DIR = process.cwd();

app.disable("x-powered-by");
app.use(express.json({ limit: "2mb" }));

// ==========================================
// CONFIGURACION DE PROVEEDORES
// ==========================================
const KEYS = {
  gemini: process.env.GEMINI_API_KEY,
  groq: process.env.GROQ_API_KEY,
  openrouter: process.env.OPENROUTER_API_KEY,
  openai: process.env.OPENAI_API_KEY,
  anthropic: process.env.ANTHROPIC_API_KEY,
  deepseek: process.env.DEEPSEEK_API_KEY,
  mistral: process.env.MISTRAL_API_KEY
};

const MODELS = {
  gemini: process.env.GEMINI_MODEL || "gemini-3.5-flash-lite",
  groq: process.env.GROQ_MODEL || "llama-3.3-70b-versatile",
  openrouter: process.env.OPENROUTER_MODEL || "openrouter/free",
  openai: process.env.OPENAI_MODEL || "gpt-4.1-mini",
  anthropic: process.env.ANTHROPIC_MODEL || "claude-3-5-haiku-latest",
  deepseek: process.env.DEEPSEEK_MODEL || "deepseek-chat",
  mistral: process.env.MISTRAL_MODEL || "mistral-small-latest"
};

const PROVIDER_ORDER = [
  "gemini", "groq", "openai", "openrouter", "deepseek", "mistral", "anthropic"
];

const LABELS = {
  gemini: "Gemini",
  groq: "Groq",
  openai: "OpenAI",
  openrouter: "OpenRouter",
  anthropic: "Claude",
  deepseek: "DeepSeek",
  mistral: "Mistral"
};

// ==========================================
// CORS - WEB Y ANDROID APK
// ==========================================
const allowedOrigins = new Set([
  "https://danielj87.github.io",
  "https://chat-g-nesis-ia-5.onrender.com",
  "capacitor://localhost",
  "http://localhost",
  "https://localhost",
  "ionic://localhost",
  "null"
]);

app.use((req, res, next) => {
  const origin = req.headers.origin;
  if (origin && allowedOrigins.has(origin)) {
    res.setHeader("Access-Control-Allow-Origin", origin);
    res.setHeader("Vary", "Origin");
  }
  res.setHeader("Access-Control-Allow-Methods", "GET, POST, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type, Accept, Authorization");
  res.setHeader("Access-Control-Max-Age", "86400");
  if (req.method === "OPTIONS") return res.sendStatus(204);
  next();
});

// ==========================================
// UTILIDADES
// ==========================================
function configuredProviders() {
  return PROVIDER_ORDER.filter(name => Boolean(KEYS[name]) && Boolean(MODELS[name]));
}

function providerLabel(name) {
  return LABELS[name] || name;
}

function cleanMessages(input) {
  if (!Array.isArray(input)) return [];
  return input
    .filter(item => item && ["user", "assistant"].includes(item.role) && typeof item.content === "string")
    .slice(-20)
    .map(item => ({ role: item.role, content: item.content.trim().slice(0, 8000) }))
    .filter(item => item.content.length > 0);
}

function argentinaDateTime() {
  const now = new Date();
  const date = new Intl.DateTimeFormat("es-AR", {
    timeZone: "America/Argentina/Cordoba", dateStyle: "full"
  }).format(now);
  const time = new Intl.DateTimeFormat("es-AR", {
    timeZone: "America/Argentina/Cordoba", timeStyle: "medium"
  }).format(now);
  return `${date}, ${time}`;
}

function systemPrompt(searchContext = "") {
  let prompt = [
    "Sos GENESIS IA, un asistente personal inteligente.",
    "No afirmes que generaste, adjuntaste o reprodujiste imágenes, stickers, videos o música si una herramienta real no lo hizo. Si la función no está conectada, explicá claramente que todavía no está habilitada.",
    "No inventes el nombre de canciones, autores, fuentes, enlaces ni acciones que no hayas realizado.",
    "Respondé en español claro, natural y respetuoso.",
    "Ayudá con explicaciones útiles, detalladas y ordenadas.",
    "Adaptá las respuestas al contexto de la conversación.",
    "No inventes datos, resultados ni capacidades.",
    "Si no sabés algo, explicalo con honestidad.",
    `Fecha y hora actual de Argentina: ${argentinaDateTime()}.`,
    "Usá esta fecha y hora cuando sea relevante."
  ].join(" ");

  if (searchContext) {
    prompt += "\n\nINFORMACION OBTENIDA MEDIANTE BUSQUEDA WEB:\n" +
      searchContext +
      "\n\nUsá los resultados como fuentes. No inventes información no respaldada. " +
      "Cuando corresponda, mencioná los enlaces. Si las fuentes se contradicen, aclaralo.";
  }
  return prompt;
}

async function fetchWithTimeout(url, options = {}, ms = 45000) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), ms);
  try {
    return await fetch(url, { ...options, signal: controller.signal });
  } catch (error) {
    if (error.name === "AbortError") {
      throw new Error("Tiempo de espera agotado. Intentá nuevamente.");
    }
    throw error;
  } finally {
    clearTimeout(timeout);
  }
}

async function readJson(response, provider) {
  const raw = await response.text();
  let data = {};
  try {
    data = raw ? JSON.parse(raw) : {};
  } catch {
    throw new Error(`${providerLabel(provider)} devolvió una respuesta inválida.`);
  }
  if (!response.ok) {
    const message = data?.error?.message || data?.error?.type || data?.message || `Error HTTP ${response.status}`;
    throw new Error(`${providerLabel(provider)}: ${message}`);
  }
  return data;
}

// ==========================================
// BUSQUEDA WEB - TAVILY
// ==========================================
function shouldSearchWeb(query) {
  const text = String(query || "").toLowerCase();
  const patterns = [
    /\b(busca|buscá|buscar|buscame)\b/,
    /\b(investiga|investigá|investigar)\b/,
    /\b(internet|en la web|en internet|web)\b/,
    /\b(actual|actualidad|actualizado|actualizada)\b/,
    /\b(hoy|ahora|último|última|ultimos|ultimas)\b/,
    /\b(reciente|recientes|noticias|noticia)\b/,
    /\b(precio actual|cotización|cotizacion|valor actual)\b/,
    /\b(clima|pronóstico|pronostico)\b/,
    /\b(quién es|quien es|dónde queda|donde queda)\b/,
    /\b(2026|2027)\b/
  ];
  return patterns.some(pattern => pattern.test(text));
}

async function searchTavily(query) {
  const apiKey = process.env.TAVILY_API_KEY;
  if (!apiKey) throw new Error("No está configurada la variable TAVILY_API_KEY en Render.");

  const response = await fetchWithTimeout("https://api.tavily.com/search", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "Authorization": `Bearer ${apiKey}`
    },
    body: JSON.stringify({
      query: String(query).slice(0, 400),
      search_depth: "basic",
      topic: "general",
      max_results: 5,
      include_answer: false,
      include_raw_content: false
    })
  }, 20000);

  const data = await readJson(response, "Tavily");
  const results = Array.isArray(data.results) ? data.results : [];
  if (!results.length) throw new Error("Tavily no encontró resultados.");

  const context = results.map((item, index) => {
    const title = item.title || "Sin título";
    const url = item.url || "";
    const content = item.content || "";
    const date = item.published_date || "";
    return [
      `FUENTE ${index + 1}: ${title}`,
      date ? `Fecha: ${date}` : "",
      `URL: ${url}`,
      `Información: ${content.slice(0, 1800)}`
    ].filter(Boolean).join("\n");
  }).join("\n\n");
  return { context, results: results.length };
}

// ==========================================
// PROVEEDORES DE IA
// ==========================================
async function callGemini(messages, searchContext = "") {
  const contents = messages.map(item => ({
    role: item.role === "assistant" ? "model" : "user",
    parts: [{ text: item.content }]
  }));
  const url = "https://generativelanguage.googleapis.com/v1beta/models/" +
    encodeURIComponent(MODELS.gemini) + ":generateContent?key=" + encodeURIComponent(KEYS.gemini);
  const response = await fetchWithTimeout(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      systemInstruction: { parts: [{ text: systemPrompt(searchContext) }] },
      contents,
      generationConfig: { temperature: 0.7, maxOutputTokens: 2048 }
    })
  });
  const data = await readJson(response, "gemini");
  const reply = (data.candidates?.[0]?.content?.parts || [])
    .map(part => part.text || "").join("").trim();
  if (!reply) throw new Error("Gemini no devolvió texto.");
  return reply;
}

async function callCompatible(name, messages, searchContext = "") {
  const endpoints = {
    groq: "https://api.groq.com/openai/v1/chat/completions",
    openrouter: "https://openrouter.ai/api/v1/chat/completions",
    openai: "https://api.openai.com/v1/chat/completions",
    deepseek: "https://api.deepseek.com/chat/completions",
    mistral: "https://api.mistral.ai/v1/chat/completions"
  };
  if (!endpoints[name]) throw new Error("Proveedor no compatible.");

  const headers = {
    "Content-Type": "application/json",
    "Authorization": `Bearer ${KEYS[name]}`
  };
  if (name === "openrouter") {
    headers["HTTP-Referer"] = process.env.APP_URL || "https://danielj87.github.io";
    headers["X-Title"] = "GENESIS IA";
  }

  const response = await fetchWithTimeout(endpoints[name], {
    method: "POST",
    headers,
    body: JSON.stringify({
      model: MODELS[name],
      messages: [{ role: "system", content: systemPrompt(searchContext) }, ...messages],
      temperature: 0.7,
      max_tokens: 2048,
      stream: false
    })
  });
  const data = await readJson(response, name);
  const reply = data.choices?.[0]?.message?.content;
  if (typeof reply === "string" && reply.trim()) return reply.trim();
  if (Array.isArray(reply)) {
    const text = reply.filter(part => part.type === "text").map(part => part.text || "").join("").trim();
    if (text) return text;
  }
  throw new Error(`${providerLabel(name)} no devolvió texto.`);
}

async function callClaude(messages, searchContext = "") {
  const response = await fetchWithTimeout("https://api.anthropic.com/v1/messages", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "x-api-key": KEYS.anthropic,
      "anthropic-version": "2023-06-01"
    },
    body: JSON.stringify({
      model: MODELS.anthropic,
      max_tokens: 2048,
      system: systemPrompt(searchContext),
      messages
    })
  });
  const data = await readJson(response, "anthropic");
  const reply = (data.content || []).filter(part => part.type === "text")
    .map(part => part.text || "").join("").trim();
  if (!reply) throw new Error("Claude no devolvió texto.");
  return reply;
}

async function runProvider(name, messages, searchContext = "") {
  if (!KEYS[name]) throw new Error(`${providerLabel(name)} no tiene clave configurada.`);
  if (name === "gemini") return callGemini(messages, searchContext);
  if (name === "anthropic") return callClaude(messages, searchContext);
  return callCompatible(name, messages, searchContext);
}

// ==========================================
// RUTAS DE GENESIS IA
// ==========================================
app.get("/", (_req, res) => {
  res.sendFile(path.join(APP_DIR, "index.html"), error => {
    if (error && !res.headersSent) {
      res.status(404).send("GENESIS IA: No se encontró index.html. Verificá que esté en la carpeta principal del proyecto.");
    }
  });
});

app.get("/health", (_req, res) => {
  const providers = configuredProviders();
  res.json({
    status: "ok",
    service: "GENESIS IA",
    version: VERSION,
    message: "Servidor funcionando",
    online: true,
    aiConfigured: providers.length > 0,
    mediaConfigured: Boolean(process.env.RUNWAYML_API_SECRET),
    providers
  });
});

app.get("/api/providers", (_req, res) => {
  const configured = configuredProviders();
  res.json({
    default: configured.includes("gemini") ? "gemini" : configured[0] || "offline",
    providers: [
      { id: "auto", name: "Automático", available: configured.length > 0 },
      ...PROVIDER_ORDER.map(id => ({ id, name: providerLabel(id), available: configured.includes(id) }))
    ]
  });
});

app.get("/api/date", (_req, res) => {
  const now = new Date();
  res.json({
    iso: now.toISOString(),
    date: new Intl.DateTimeFormat("es-AR", { timeZone: "America/Argentina/Cordoba", dateStyle: "full" }).format(now),
    time: new Intl.DateTimeFormat("es-AR", { timeZone: "America/Argentina/Cordoba", timeStyle: "medium" }).format(now)
  });
});

app.get("/api/capabilities", (_req, res) => {
  res.json({
    service: "GENESIS IA",
    version: VERSION,
    chat: { status: configuredProviders().length ? "configured" : "needs_api_key" },
    providers: configuredProviders(),
    webSearch: { available: Boolean(process.env.TAVILY_API_KEY), provider: "Tavily" },
    dateTime: { available: true, timezone: "America/Argentina/Cordoba" },
    offline: { status: "local_history_and_basic_interface" },
    voice: {
      input: "browser_speech_recognition_when_supported",
      output: "browser_speech_synthesis_when_supported"
    },
    memory: { status: "supabase_frontend_integration" },
    images: { status: process.env.RUNWAYML_API_SECRET ? "configured" : "needs_api_key", provider: "Runway" },
    stickers: { status: process.env.RUNWAYML_API_SECRET ? "configured" : "needs_api_key", provider: "Runway (imagen base; diseño tipo sticker mediante prompt)" },
    video: { status: process.env.RUNWAYML_API_SECRET ? "configured" : "needs_api_key", provider: "Runway" },
    documents: { available: true, formats: ["pdf", "docx", "txt", "md", "csv", "json", "html", "xml", "code"], maxUploadBytes: 10485760 },
    linkReader: { available: true, protocols: ["http", "https"], publicPagesOnly: true },
    subscriptions: { status: "not_enabled", plans: ["basico", "plus_avanzado"], billing: "not_configured" }
  });
});

app.post("/api/chat", async (req, res) => {
  const messages = cleanMessages(req.body?.messages);
  const requested = String(req.body?.provider || "auto").toLowerCase();
  if (!messages.length) {
    return res.status(400).json({ success: false, error: "No recibí un mensaje válido." });
  }

  const lastUserMessage = [...messages].reverse().find(item => item.role === "user");
  const userQuery = lastUserMessage?.content || "";
  const wantsWebSearch = req.body?.webSearch === true || shouldSearchWeb(userQuery);
  let searchContext = "";
  let webSearchStatus = { requested: wantsWebSearch, used: false, results: 0 };

  if (wantsWebSearch) {
    try {
      const search = await searchTavily(userQuery);
      searchContext = search.context;
      webSearchStatus = { requested: true, used: true, results: search.results };
      console.log(`GENESIS IA: Tavily encontró ${search.results} resultados.`);
    } catch (error) {
      webSearchStatus = { requested: true, used: false, results: 0, error: error.message };
      searchContext = "La búsqueda web fue solicitada, pero no pudo completarse. No afirmes que consultaste internet ni inventes datos actuales.";
      console.error("GENESIS IA - Tavily:", error.message);
    }
  }

  const configured = configuredProviders();
  if (!configured.length) {
    return res.status(503).json({
      success: false,
      error: "No hay proveedores de IA configurados en Render. Revisá las variables de entorno.",
      webSearch: webSearchStatus
    });
  }

  let order = [];
  if (requested === "auto") {
    order = configured;
  } else {
    if (!PROVIDER_ORDER.includes(requested)) {
      return res.status(400).json({ success: false, error: "El proveedor solicitado no es válido." });
    }
    if (!configured.includes(requested)) {
      return res.status(400).json({
        success: false,
        error: `${providerLabel(requested)} no está configurado. Elegí Automático o configurá su clave en Render.`
      });
    }
    order = [requested, ...configured.filter(name => name !== requested)];
  }

  const errors = [];
  for (const provider of order) {
    try {
      console.log(`GENESIS IA: intentando conectar con ${providerLabel(provider)}`);
      const reply = await runProvider(provider, messages, searchContext);
      console.log(`GENESIS IA: respuesta recibida de ${providerLabel(provider)}`);
      return res.json({
        success: true,
        reply,
        provider,
        providerName: providerLabel(provider),
        model: MODELS[provider],
        fallback: provider !== order[0],
        webSearch: webSearchStatus
      });
    } catch (error) {
      console.error(`GENESIS IA - ${providerLabel(provider)}:`, error.message);
      errors.push(`${providerLabel(provider)}: ${error.message}`);
    }
  }

  return res.status(502).json({
    success: false,
    error: "GENESIS IA no pudo obtener respuesta de los proveedores configurados.",
    details: errors,
    webSearch: webSearchStatus
  });
});

// ==========================================

// ==========================================
// IMAGENES Y VIDEOS - RUNWAY
// La clave permanece exclusivamente en Render.
// ==========================================
const RUNWAY_BASE = "https://api.dev.runwayml.com/v1";
const RUNWAY_VERSION = "2024-11-06";

async function runwayRequest(endpoint, options = {}) {
  if (!process.env.RUNWAYML_API_SECRET) {
    const error = new Error("Falta configurar RUNWAYML_API_SECRET en Render.");
    error.status = 503;
    throw error;
  }

  const response = await fetchWithTimeout(`${RUNWAY_BASE}${endpoint}`, {
    ...options,
    headers: {
      Authorization: `Bearer ${process.env.RUNWAYML_API_SECRET}`,
      "X-Runway-Version": RUNWAY_VERSION,
      "Content-Type": "application/json",
      ...(options.headers || {})
    }
  }, 30000);

  const raw = await response.text();
  let data = {};
  try {
    data = raw ? JSON.parse(raw) : {};
  } catch {
    throw new Error("Runway devolvió una respuesta inválida.");
  }

  if (!response.ok) {
    const detail = data?.error?.message || data?.message ||
      data?.error || `Error HTTP ${response.status}`;

    let message = `Runway: ${detail}`;
    if (/credit|balance|payment|quota|insufficient/i.test(String(detail))) {
      message = "Runway no tiene créditos disponibles suficientes o tu plan no permite esta generación. Revisá tu cuenta y saldo.";
    }

    const error = new Error(message);
    error.status = response.status;
    throw error;
  }

  return data;
}

function mediaPrompt(value) {
  return typeof value === "string" ? value.trim().slice(0, 1000) : "";
}

function runwayTaskResponse(task, type) {
  const taskId = task?.id || task?.taskId;
  if (!taskId) throw new Error("Runway no devolvió el identificador de la tarea.");

  return {
    success: true,
    taskId,
    type,
    status: task.status || "PENDING",
    estimatedCost: task.estimatedCost || null,
    provider: "Runway"
  };
}

// Crear imagen
app.post("/api/media/image", async (req, res) => {
  try {
    const promptText = mediaPrompt(req.body?.prompt);
    if (!promptText) {
      return res.status(400).json({
        success: false,
        error: "Escribí una descripción para la imagen."
      });
    }

    const ratios = {
      "1:1": "960:960",
      "16:9": "1280:720",
      "9:16": "720:1280"
    };

    const task = await runwayRequest("/text_to_image", {
      method: "POST",
      body: JSON.stringify({
        model: process.env.RUNWAY_IMAGE_MODEL || "gen4_image",
        promptText,
        ratio: ratios[req.body?.ratio] || "960:960"
      })
    });

    return res.json(runwayTaskResponse(task, "image"));
  } catch (error) {
    console.error("Runway imagen:", error.message);
    return res.status(error.status || 502).json({
      success: false,
      error: error.message
    });
  }
});

// Crear video desde texto
app.post("/api/media/video", async (req, res) => {
  try {
    const promptText = mediaPrompt(req.body?.prompt);
    if (!promptText) {
      return res.status(400).json({
        success: false,
        error: "Escribí una descripción para el video."
      });
    }

    const duration = Number(req.body?.duration);
    if (![5, 10].includes(duration)) {
      return res.status(400).json({
        success: false,
        error: "La duración debe ser de 5 o 10 segundos."
      });
    }

    const ratios = {
      "1:1": "960:960",
      "16:9": "1280:720",
      "9:16": "720:1280"
    };

    const task = await runwayRequest("/text_to_video", {
      method: "POST",
      body: JSON.stringify({
        model: process.env.RUNWAY_VIDEO_MODEL || "seedance2_5",
        promptText,
        ratio: ratios[req.body?.ratio] || "1280:720",
        duration
      })
    });

    return res.json(runwayTaskResponse(task, "video"));
  } catch (error) {
    console.error("Runway video:", error.message);
    return res.status(error.status || 502).json({
      success: false,
      error: error.message
    });
  }
});

// Consultar el estado y resultado de una tarea
app.get("/api/media/tasks/:id", async (req, res) => {
  try {
    const id = String(req.params.id || "");

    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(id)) {
      return res.status(400).json({
        success: false,
        error: "Identificador de tarea inválido."
      });
    }

    const task = await runwayRequest(`/tasks/${encodeURIComponent(id)}`, {
      method: "GET"
    });

    const output = Array.isArray(task.output) ? task.output[0] : task.output;
    const outputUrl = typeof output === "string"
      ? output
      : output?.url || output?.uri || task.outputUrl || null;

    return res.json({
      success: true,
      id: task.id,
      status: task.status || "UNKNOWN",
      outputUrl,
      failure: task.failure || task.error || null,
      estimatedCost: task.estimatedCost || null
    });
  } catch (error) {
    console.error("Runway consulta:", error.message);
    return res.status(error.status || 502).json({
      success: false,
      error: error.message
    });
  }
});

// ==========================================
// LECTURA DE ARCHIVOS Y DOCUMENTOS
// ==========================================
const uploadDocument = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 10 * 1024 * 1024, files: 1 }
});

function htmlToText(html) {
  return String(html || "")
    .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, " ")
    .replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, " ")
    .replace(/<\/(p|div|h[1-6]|li|tr|br|section|article)>/gi, "\n")
    .replace(/<[^>]*>/g, " ")
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/[ \t]+/g, " ")
    .replace(/\n\s*\n\s*\n/g, "\n\n")
    .trim();
}

async function extractDocumentText(buffer, filename, contentType = "") {
  const ext = path.extname(filename || "").toLowerCase();

  if (ext === ".pdf" || contentType.includes("application/pdf")) {
    const parsed = await pdfParse(buffer);
    return parsed.text || "";
  }

  if (ext === ".docx" ||
      contentType.includes("wordprocessingml")) {
    const parsed = await mammoth.extractRawText({ buffer });
    return parsed.value || "";
  }

  if ([
    ".txt", ".md", ".csv", ".json", ".html", ".htm",
    ".xml", ".js", ".css", ".py", ".java", ".ts",
    ".jsx", ".tsx", ".sql", ".log"
  ].includes(ext) ||
      contentType.startsWith("text/") ||
      contentType.includes("json") ||
      contentType.includes("xml")) {
    const text = buffer.toString("utf8");
    return ext === ".html" || ext === ".htm" ||
      contentType.includes("html") ? htmlToText(text) : text;
  }

  throw new Error("Formato no compatible. Usá PDF, DOCX, TXT, MD, CSV, JSON, HTML, XML o código de texto.");
}

app.post("/api/files/read", (req, res) => {
  uploadDocument.single("file")(req, res, async error => {
    try {
      if (error) {
        const status = error.code === "LIMIT_FILE_SIZE" ? 413 : 400;
        return res.status(status).json({
          success: false,
          error: error.code === "LIMIT_FILE_SIZE"
            ? "El archivo supera el límite de 10 MB."
            : error.message
        });
      }

      if (!req.file) {
        return res.status(400).json({
          success: false,
          error: "No se recibió ningún archivo."
        });
      }

      const extracted = await extractDocumentText(
        req.file.buffer,
        req.file.originalname,
        req.file.mimetype || ""
      );

      const content = extracted.trim();
      if (!content) {
        return res.status(422).json({
          success: false,
          error: "No se encontró texto legible. Si es un PDF escaneado, necesita OCR."
        });
      }

      return res.json({
        success: true,
        name: req.file.originalname,
        content: content.slice(0, 50000),
        truncated: content.length > 50000
      });
    } catch (err) {
      console.error("Lectura de archivo:", err.message);
      return res.status(422).json({
        success: false,
        error: err.message || "No se pudo leer el archivo."
      });
    }
  });
});

// ==========================================
// LECTURA SEGURA DE ENLACES PUBLICOS
// ==========================================
function isPrivateAddress(address) {
  const ipVersion = net.isIP(address);

  if (ipVersion === 4) {
    const p = address.split(".").map(Number);
    return p[0] === 10 ||
      p[0] === 127 ||
      (p[0] === 169 && p[1] === 254) ||
      (p[0] === 172 && p[1] >= 16 && p[1] <= 31) ||
      (p[0] === 192 && p[1] === 168) ||
      p[0] === 0;
  }

  if (ipVersion === 6) {
    const a = address.toLowerCase();
    return a === "::1" || a === "::" ||
      a.startsWith("fc") || a.startsWith("fd") ||
      a.startsWith("fe80:") || a.startsWith("::ffff:127.") ||
      a.startsWith("::ffff:10.") ||
      a.startsWith("::ffff:192.168.");
  }

  return true;
}

async function validatePublicUrl(value) {
  let url;
  try {
    url = new URL(value);
  } catch {
    throw new Error("El enlace no es válido.");
  }

  if (!["http:", "https:"].includes(url.protocol) ||
      url.username || url.password) {
    throw new Error("Solo se permiten enlaces HTTP o HTTPS públicos.");
  }

  const host = url.hostname.toLowerCase();
  if (host === "localhost" || host.endsWith(".localhost") ||
      host.endsWith(".local")) {
    throw new Error("No se permiten direcciones locales.");
  }

  const addresses = net.isIP(host)
    ? [{ address: host }]
    : await dns.lookup(host, { all: true });

  if (!addresses.length || addresses.some(item => isPrivateAddress(item.address))) {
    throw new Error("El enlace apunta a una dirección privada o no permitida.");
  }

  return url;
}

async function readLimitedResponse(response, maxBytes) {
  const chunks = [];
  let total = 0;

  for await (const chunk of response.body) {
    total += chunk.length;
    if (total > maxBytes) {
      throw new Error("El contenido del enlace supera el límite permitido.");
    }
    chunks.push(chunk);
  }

  return Buffer.concat(chunks);
}

async function fetchPublicDocument(value) {
  let current = value;

  for (let attempt = 0; attempt < 4; attempt++) {
    const url = await validatePublicUrl(current);

    const response = await fetchWithTimeout(url.toString(), {
      method: "GET",
      redirect: "manual",
      headers: {
        "User-Agent": "GENESIS-IA-Document-Reader/1.0",
        Accept: "text/html,text/plain,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
      }
    }, 25000);

    if ([301, 302, 303, 307, 308].includes(response.status)) {
      const location = response.headers.get("location");
      if (!location) throw new Error("El enlace redirigió sin indicar destino.");
      current = new URL(location, url).toString();
      continue;
    }

    if (!response.ok) {
      throw new Error(`No se pudo abrir el enlace. Error HTTP ${response.status}.`);
    }

    const declaredSize = Number(response.headers.get("content-length") || 0);
    if (declaredSize > 5 * 1024 * 1024) {
      throw new Error("El archivo enlazado supera el límite de 5 MB.");
    }

    const buffer = await readLimitedResponse(response, 5 * 1024 * 1024);
    const type = (response.headers.get("content-type") || "").toLowerCase();

    let content;
    if (type.includes("pdf")) {
      content = await extractDocumentText(buffer, "enlace.pdf", type);
    } else if (type.includes("wordprocessingml")) {
      content = await extractDocumentText(buffer, "enlace.docx", type);
    } else if (type.includes("html")) {
      const html = buffer.toString("utf8");
      content = htmlToText(html);
    } else if (type.startsWith("text/") || type.includes("json") || type.includes("xml")) {
      content = buffer.toString("utf8");
    } else {
      throw new Error("El enlace no contiene una página o documento compatible.");
    }

    const clean = String(content || "").trim();
    if (!clean) throw new Error("El enlace no contiene texto legible.");

    return {
      content: clean.slice(0, 50000),
      truncated: clean.length > 50000,
      title: url.hostname,
      url: url.toString()
    };
  }

  throw new Error("El enlace tiene demasiadas redirecciones.");
}

// Mantener este nombre porque coincide con index.html
app.post("/api/files/read-link", async (req, res) => {
  try {
    const value = String(req.body?.url || "").trim();
    if (!value) {
      return res.status(400).json({
        success: false,
        error: "Pegá un enlace público."
      });
    }

    const result = await fetchPublicDocument(value);
    return res.json({ success: true, ...result });
  } catch (error) {
    console.error("Lectura de enlace:", error.message);
    return res.status(422).json({
      success: false,
      error: error.message
    });
  }
});

// ==========================================
// EDICION DE DOCUMENTOS CON IA
// ==========================================
app.post("/api/files/edit", async (req, res) => {
  try {
    const content = String(req.body?.content || "").trim();
    const instruction = String(req.body?.instruction || "").trim();
    const requested = String(req.body?.provider || "auto").toLowerCase();

    if (!content || !instruction) {
      return res.status(400).json({
        success: false,
        error: "Falta el documento o la instrucción de edición."
      });
    }

    if (content.length > 30000 || instruction.length > 2000) {
      return res.status(413).json({
        success: false,
        error: "El documento o la instrucción supera el límite permitido."
      });
    }

    const configured = configuredProviders();
    if (!configured.length) {
      return res.status(503).json({
        success: false,
        error: "No hay proveedores de IA configurados."
      });
    }

    let order = configured;
    if (requested !== "auto") {
      if (!PROVIDER_ORDER.includes(requested)) {
        return res.status(400).json({
          success: false,
          error: "El proveedor solicitado no es válido."
        });
      }
      if (!configured.includes(requested)) {
        return res.status(400).json({
          success: false,
          error: `${providerLabel(requested)} no está configurado.`
        });
      }
      order = [requested, ...configured.filter(name => name !== requested)];
    }

    const messages = [{
      role: "user",
      content:
        "Editá el siguiente documento siguiendo las instrucciones. " +
        "Devolvé solamente el documento completo modificado, sin comentarios antes ni después.\n\n" +
        "INSTRUCCIONES:\n" + instruction +
        "\n\nDOCUMENTO:\n" + content
    }];

    const errors = [];
    for (const name of order) {
      try {
        const edited = await runProvider(name, messages);
        return res.json({
          success: true,
          content: edited,
          provider: name,
          providerName: providerLabel(name)
        });
      } catch (error) {
        errors.push(`${providerLabel(name)}: ${error.message}`);
      }
    }

    return res.status(502).json({
      success: false,
      error: "No se pudo editar el documento con los proveedores disponibles.",
      details: errors
    });
  } catch (error) {
    console.error("Edición de documento:", error.message);
    return res.status(500).json({
      success: false,
      error: error.message
    });
  }
});



// La clave permanece exclusivamente en Render.
// La generación puede consumir créditos del proveedor.
// ==========================================
const RUNWAY_BASE = "https://api.dev.runwayml.com/v1";
const RUNWAY_VERSION = "2024-11-06";
D
Daniel's workspace



d
Projects


Chat-G-nesis-IA-5

Logs

Your free instance will spin down with inactivity, which can delay requests by 50 seconds or more.
Upgrade now
Newer logs may be unavailable because a recent deploy failed. View recent events.

Application logs
Search
Search logs


Last hour



10:37:12 AM
==> Detected service running on port 10000
Menu
10:37:12 AM
==> Docs on specifying a port: https://render.com/docs/web-services#port-binding
10:58:01 AM
npm error path /app
10:58:01 AM
npm error command failed
10:58:01 AM
npm error signal SIGTERM
10:58:01 AM
npm error command sh -c node server.js
10:58:01 AM
npm error A complete log of this run can be found in: /root/.npm/_logs/2026-12-12T13_32_03_694Z-debug-0.log
10:59:34 AM
==> Deploying...
10:59:34 AM
==> Setting WEB_CONCURRENCY=1 by default, based on available CPUs in the instance
10:59:40 AM
10:59:40 AM
> genesis-ia@15.2.0 start
10:59:40 AM
> node server.js
10:59:40 AM
10:59:40 AM
file:///app/server.js:1012
10:59:40 AM
const RUNWAY_BASE = "https://api.dev.runwayml.com/v1";
10:59:40 AM
      ^
10:59:40 AM
10:59:40 AM
SyntaxError: Identifier 'RUNWAY_BASE' has already been declared
10:59:40 AM
    at compileSourceTextModule (node:internal/modules/esm/utils:346:16)
10:59:40 AM
    at ModuleLoader.moduleStrategy (node:internal/modules/esm/translators:146:18)
10:59:40 AM
    at #translate (node:internal/modules/esm/loader:497:12)
10:59:40 AM
    at ModuleLoader.loadAndTranslate (node:internal/modules/esm/loader:544:27)
10:59:40 AM
    at async ModuleJob._link (node:internal/modules/esm/module_job:148:19)
10:59:40 AM
10:59:40 AM
Node.js v20.20.2
10:59:42 AM
==> Exited with status 1
10:59:42 AM
==> Common ways to troubleshoot your deploy: https://render.com/docs/troubleshooting-deploys
10:59:42 AM
==> Instance srv-dc7jje15efls739rrefg-szzxc restarted
10:59:43 AM
10:59:43 AM
> genesis-ia@15.2.0 start
10:59:43 AM
> node server.js
10:59:43 AM
10:59:43 AM
file:///app/server.js:1012
10:59:43 AM
const RUNWAY_BASE = "https://api.dev.runwayml.com/v1";
10:59:43 AM
      ^
10:59:43 AM
10:59:43 AM
SyntaxError: Identifier 'RUNWAY_BASE' has already been declared
10:59:43 AM
    at compileSourceTextModule (node:internal/modules/esm/utils:346:16)
10:59:43 AM
    at ModuleLoader.moduleStrategy (node:internal/modules/esm/translators:146:18)
10:59:43 AM
    at #translate (node:internal/modules/esm/loader:497:12)
10:59:43 AM
    at ModuleLoader.loadAndTranslate (node:internal/modules/esm/loader:544:27)
10:59:43 AM
    at async ModuleJob._link (node:internal/modules/esm/module_job:148:19)
10:59:43 AM
10:59:43 AM
Node.js v20.20.2
10:59:47 AM
10:59:47 AM
> genesis-ia@15.2.0 start
10:59:47 AM
> node server.js
10:59:47 AM
10:59:49 AM
GENESIS IA 15.2.0 funcionando en el puerto 10000
11:14:37 AM
==> Port scan timeout reached, no open ports detected. Bind your service to at least one port. If you don't need to receive traffic on any port, create a background worker instead.
11:14:37 AM
==> Docs on specifying a port: https://render.com/docs/web-services#port-binding
11:22:16 AM
npm error path /app
11:22:16 AM
npm error command failed
11:22:16 AM
npm error signal SIGTERM
11:22:16 AM
npm error command sh -c node server.js
11:22:16 AM
npm error A complete log of this run can be found in: /root/.npm/_logs/2026-12-12T13_59_46_790Z-debug-0.log
11:24:04 AM
==> Deploying...
11:24:04 AM
==> Setting WEB_CONCURRENCY=1 by default, based on available CPUs in the instance
11:24:10 AM
11:24:10 AM
SyntaxError: Identifier 'RUNWAY_BASE' has already been declared
11:24:10 AM
    at compileSourceTextModule (node:internal/modules/esm/utils:346:16)
11:24:10 AM
    at ModuleLoader.moduleStrategy (node:internal/modules/esm/translators:146:18)
11:24:10 AM
    at #translate (node:internal/modules/esm/loader:497:12)
11:24:10 AM
    at ModuleLoader.loadAndTranslate (node:internal/modules/esm/loader:544:27)
11:24:10 AM
    at async ModuleJob._link (node:internal/modules/esm/module_job:148:19)
11:24:10 AM
11:24:10 AM
Node.js v20.20.2
11:24:12 AM
==> Exited with status 1
11:24:12 AM
==> Common ways to troubleshoot your deploy: https://render.com/docs/troubleshooting-deploys
11:24:12 AM
==> Instance srv-dc7jje15efls739rrefg-blz98 restarted
11:24:13 AM
11:24:13 AM
> genesis-ia@15.2.0 start
11:24:13 AM
> node server.js
11:24:13 AM
11:24:13 AM
file:///app/server.js:1007
11:24:13 AM
const RUNWAY_BASE = "https://api.dev.runwayml.com/v1";
11:24:13 AM
      ^
11:24:13 AM
11:24:13 AM
SyntaxError: Identifier 'RUNWAY_BASE' has already been declared
11:24:13 AM
    at compileSourceTextModule (node:internal/modules/esm/utils:346:16)
11:24:13 AM
    at ModuleLoader.moduleStrategy (node:internal/modules/esm/translators:146:18)
11:24:13 AM
    at #translate (node:internal/modules/esm/loader:497:12)
11:24:13 AM
    at ModuleLoader.loadAndTranslate (node:internal/modules/esm/loader:544:27)
11:24:13 AM
    at async ModuleJob._link (node:internal/modules/esm/module_job:148:19)
11:24:13 AM
11:24:13 AM
Node.js v20.20.2
11:24:18 AM
11:24:18 AM
> genesis-ia@15.2.0 start
11:24:18 AM
> node server.js
11:24:18 AM
11:24:19 AM
GENESIS IA 15.2.0 funcionando en el puerto 10000
/

Overview
Build Logs
Linked Services
Menu
Build not found
This build may have been deleted, or the link may be incorrect.
0 services selected:

Move

  
const mediaRequests = new Map();
const MEDIA_LIMIT_PER_HOUR = 8;

function mediaClientIp(req) {
  return String(req.headers["x-forwarded-for"] || req.socket.remoteAddress || "unknown").split(",")[0].trim();
}
function checkMediaLimit(req) {
  const key = mediaClientIp(req);
  const now = Date.now();
  const recent = (mediaRequests.get(key) || []).filter(t => now - t < 60 * 60 * 1000);
  if (recent.length >= MEDIA_LIMIT_PER_HOUR) return false;
  recent.push(now);
  mediaRequests.set(key, recent);
  return true;
}
async function runwayRequest(endpoint, options = {}) {
  if (!process.env.RUNWAYML_API_SECRET) {
    const error = new Error("Falta configurar RUNWAYML_API_SECRET en las variables privadas de Render.");
    error.status = 503;
    throw error;
  }
  const response = await fetchWithTimeout(`${RUNWAY_BASE}${endpoint}`, {
    ...options,
    headers: {
      "Authorization": `Bearer ${process.env.RUNWAYML_API_SECRET}`,
      "X-Runway-Version": RUNWAY_VERSION,
      "Content-Type": "application/json",
      ...(options.headers || {})
    }
  }, 30000);
  const raw = await response.text();
  let data = {};
  try { data = raw ? JSON.parse(raw) : {}; }
  catch { throw new Error("Runway devolvió una respuesta inválida."); }
  if (!response.ok) {
    const message = data?.error?.message || data?.message || data?.error || `Error HTTP ${response.status}`;
    const error = new Error(`Runway: ${message}`);
    error.status = response.status;
    throw error;
  }
  return data;
}
function mediaPrompt(value) {
  if (typeof value !== "string") return "";
  return value.trim().slice(0, 1000);
}
app.post("/api/media/image", async (req, res) => {
  try {
    if (!checkMediaLimit(req)) {
      return res.status(429).json({
        success: false,
        error: "Se alcanzó el límite de 8 generaciones por hora. Probá más tarde."
      });
    }
    const task = await runwayRequest("/text_to_image", {
      method: "POST",
      body: JSON.stringify({
        model: process.env.RUNWAY_IMAGE_MODEL || "seedream5_flash",
        promptText,
        ratio: req.body?.ratio === "9:16" ? "800:1424" : req.body?.ratio === "16:9" ? "1424:800" : "1024:1024"
      })
    });
    const taskId = task.id || task.taskId;
    if (!taskId) throw new Error("Runway no devolvió el identificador de la tarea.");
    res.json({ success: true, taskId, type: "image", status: task.status || "PENDING", provider: "Runway" });
  } catch (error) {
    console.error("GENESIS IA - Runway imagen:", error.message);
        res.status(error.status || 502).json({ success: false, error: error.message });
  }
});

app.listen(PORT, "0.0.0.0", () => {
  console.log(`GENESIS IA ${VERSION} funcionando en el puerto ${PORT}`);
});
