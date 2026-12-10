import express from "express";
import path from "node:path";
import os from "node:os";

const app = express();

const PORT = Number(process.env.PORT) || 10000;
const VERSION = "5.0.1";
const APP_DIR = process.cwd();
const STARTED_AT = Date.now();

app.disable("x-powered-by");
app.set("trust proxy", 1);
app.use(express.json({ limit: "2mb" }));

// ==========================================
// CONFIGURACION DE GENESIS IA 5.0.0
// ==========================================

const KEYS = {
  gemini: process.env.GEMINI_API_KEY,
  groq: process.env.GROQ_API_KEY,
  openai: process.env.OPENAI_API_KEY,
  openrouter: process.env.OPENROUTER_API_KEY,
  deepseek: process.env.DEEPSEEK_API_KEY,
  mistral: process.env.MISTRAL_API_KEY,
  anthropic: process.env.ANTHROPIC_API_KEY
};

const MODELS = {
  gemini: process.env.GEMINI_MODEL || "gemini-3.5-flash-lite",
  groq: process.env.GROQ_MODEL || "openai/gpt-oss-20b",
  openai: process.env.OPENAI_MODEL || "gpt-4.1-mini",
  openrouter: process.env.OPENROUTER_MODEL || "openrouter/free",
  deepseek: process.env.DEEPSEEK_MODEL || "deepseek-chat",
  mistral: process.env.MISTRAL_MODEL || "mistral-small-latest",
  anthropic: process.env.ANTHROPIC_MODEL || "claude-3-5-haiku-latest"
};

const AUTO_PROVIDER_ORDER = ["gemini", "groq", "openrouter"];

const PROVIDER_ORDER = [
  "gemini",
  "groq",
  "openai",
  "openrouter",
  "deepseek",
  "mistral",
  "anthropic"
];

const LABELS = {
  gemini: "Gemini",
  groq: "Groq",
  openai: "OpenAI",
  openrouter: "OpenRouter",
  deepseek: "DeepSeek",
  mistral: "Mistral",
  anthropic: "Claude"
};

// ==========================================
// SEGURIDAD Y CORS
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

  res.setHeader(
    "Access-Control-Allow-Methods",
    "GET, POST, OPTIONS"
  );

  res.setHeader(
    "Access-Control-Allow-Headers",
    "Content-Type, Accept, Authorization"
  );

  res.setHeader("Access-Control-Max-Age", "86400");

  if (req.method === "OPTIONS") {
    return res.sendStatus(204);
  }

  next();
});

// ==========================================
// LIMITADOR BASICO DE SOLICITUDES
// ==========================================

const requestCounts = new Map();

const RATE_WINDOW = 60000;
const RATE_LIMIT = 40;

app.use((req, res, next) => {
  if (
    req.path === "/health" ||
    req.path === "/api/date"
  ) {
    return next();
  }

  const ip = req.ip || req.socket.remoteAddress || "unknown";
  const now = Date.now();

  let record = requestCounts.get(ip);

  if (!record || now - record.start > RATE_WINDOW) {
    record = {
      start: now,
      count: 0
    };
  }

  record.count++;
  requestCounts.set(ip, record);

  if (record.count > RATE_LIMIT) {
    return res.status(429).json({
      success: false,
      error: "Demasiadas solicitudes. Esperá un minuto."
    });
  }

  next();
});

// Limpieza periódica de registros vencidos.
const cleanupInterval = setInterval(() => {
  const now = Date.now();

  for (const [ip, record] of requestCounts) {
    if (now - record.start > RATE_WINDOW * 2) {
      requestCounts.delete(ip);
    }
  }
}, 300000);

cleanupInterval.unref();

// ==========================================
// ESTADO Y UTILIDADES
// ==========================================

function configuredProviders() {
  return PROVIDER_ORDER.filter(
    name => Boolean(KEYS[name]) && Boolean(MODELS[name])
  );
}

function providerLabel(name) {
  return LABELS[name] || name;
}

function cleanMessages(input) {
  if (!Array.isArray(input)) return [];

  return input
    .filter(item =>
      item &&
      ["user", "assistant"].includes(item.role) &&
      typeof item.content === "string"
    )
    .slice(-20)
    .map(item => ({
      role: item.role,
      content: item.content.trim().slice(0, 8000)
    }))
    .filter(item => item.content.length > 0);
}

function argentinaDateTime() {
  const now = new Date();

  const date = new Intl.DateTimeFormat("es-AR", {
    timeZone: "America/Argentina/Cordoba",
    dateStyle: "full"
  }).format(now);

  const time = new Intl.DateTimeFormat("es-AR", {
    timeZone: "America/Argentina/Cordoba",
    timeStyle: "medium"
  }).format(now);

  return `${date}, ${time}`;
}

// ==========================================
// SISTEMA DE INSTRUCCIONES
// ==========================================

function systemPrompt(searchContext = "") {
  let prompt = [
    "Sos GENESIS IA 5.0.0, un asistente personal inteligente.",
    "Respondé en español claro, natural y respetuoso.",
    "Ayudá con explicaciones útiles, detalladas y ordenadas.",
    "Adaptá tus respuestas al contexto de la conversación.",
    "No inventes datos, resultados ni capacidades.",
    "Si no sabés algo, explicalo con honestidad.",
    `Fecha y hora de Argentina: ${argentinaDateTime()}.`,
    "Utilizá la fecha actual cuando sea relevante.",
    "Protegé la información privada del usuario."
  ].join(" ");

  if (searchContext) {
    prompt +=
      "\n\nINFORMACION DE BUSQUEDA WEB:\n" +
      searchContext +
      "\nUtilizá los resultados como fuentes y no inventes datos.";
  }

  return prompt;
}

// ==========================================
// CONEXIONES Y TIEMPOS DE ESPERA
// ==========================================

async function fetchWithTimeout(url, options = {}, ms = 45000) {
  const controller = new AbortController();

  const timeout = setTimeout(
    () => controller.abort(),
    ms
  );

  try {
    return await fetch(url, {
      ...options,
      signal: controller.signal
    });
  } catch (error) {
    if (error.name === "AbortError") {
      throw new Error("Tiempo de espera agotado.");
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
    throw new Error(
      `${providerLabel(provider)} devolvió una respuesta inválida.`
    );
  }

  if (!response.ok) {
    const message =
      data?.error?.message ||
      data?.error?.type ||
      data?.message ||
      `Error HTTP ${response.status}`;

    throw new Error(
      `${providerLabel(provider)}: ${message}`
    );
  }

  return data;
}

// ==========================================
// BUSQUEDA WEB TAVILY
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

  if (!apiKey) {
    throw new Error("TAVILY_API_KEY no está configurada.");
  }

  const response = await fetchWithTimeout(
    "https://api.tavily.com/search",
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${apiKey}`
      },
      body: JSON.stringify({
        query: String(query).slice(0, 400),
        search_depth: "basic",
        topic: "general",
        max_results: 5,
        include_answer: false,
        include_raw_content: false
      })
    },
    20000
  );

  const data = await readJson(response, "Tavily");

  const results = Array.isArray(data.results)
    ? data.results
    : [];

  if (!results.length) {
    throw new Error("No se encontraron resultados.");
  }

  const context = results.map((item, index) => {
    return [
      `FUENTE ${index + 1}: ${item.title || "Sin título"}`,
      `URL: ${item.url || ""}`,
      `Información: ${(item.content || "").slice(0, 1800)}`
    ].join("\n");
  }).join("\n\n");

  return {
    context,
    results: results.length
  };
}

// ==========================================
// PROVEEDOR GEMINI
// ==========================================

async function callGemini(messages, searchContext = "") {
  const contents = messages.map(item => ({
    role: item.role === "assistant" ? "model" : "user",
    parts: [{ text: item.content }]
  }));

  const url =
    "https://generativelanguage.googleapis.com/v1beta/models/" +
    encodeURIComponent(MODELS.gemini) +
    ":generateContent?key=" +
    encodeURIComponent(KEYS.gemini);

  const response = await fetchWithTimeout(url, {
    method: "POST",
    headers: {
      "Content-Type": "application/json"
    },
    body: JSON.stringify({
      systemInstruction: {
        parts: [{ text: systemPrompt(searchContext) }]
      },
      contents,
      generationConfig: {
        temperature: 0.7,
        maxOutputTokens: 2048
      }
    })
  });

  const data = await readJson(response, "gemini");

  const reply = (data.candidates?.[0]?.content?.parts || [])
    .map(part => part.text || "")
    .join("")
    .trim();

  if (!reply) {
    throw new Error("Gemini no devolvió texto.");
  }

  return reply;
}

// ==========================================
// PROVEEDORES COMPATIBLES CON OPENAI API
// ==========================================

async function callCompatible(name, messages, searchContext = "") {
  const endpoints = {
    groq: "https://api.groq.com/openai/v1/chat/completions",
    openai: "https://api.openai.com/v1/chat/completions",
    openrouter: "https://openrouter.ai/api/v1/chat/completions",
    deepseek: "https://api.deepseek.com/chat/completions",
    mistral: "https://api.mistral.ai/v1/chat/completions"
  };

  if (!endpoints[name]) {
    throw new Error("Proveedor no compatible.");
  }

  const headers = {
    "Content-Type": "application/json",
    Authorization: `Bearer ${KEYS[name]}`
  };

  if (name === "openrouter") {
    headers["HTTP-Referer"] =
      process.env.APP_URL ||
      "https://danielj87.github.io";

    headers["X-Title"] = "GENESIS IA";
  }

  const response = await fetchWithTimeout(
    endpoints[name],
    {
      method: "POST",
      headers,
      body: JSON.stringify({
        model: MODELS[name],
        messages: [
          {
            role: "system",
            content: systemPrompt(searchContext)
          },
          ...messages
        ],
        temperature: 0.7,
        max_tokens: 2048,
        stream: false
      })
    }
  );

  const data = await readJson(response, name);

  const reply = data.choices?.[0]?.message?.content;

  if (typeof reply === "string" && reply.trim()) {
    return reply.trim();
  }

  if (Array.isArray(reply)) {
    const text = reply
      .filter(part => part.type === "text")
      .map(part => part.text || "")
      .join("")
      .trim();

    if (text) return text;
  }

  throw new Error(
    `${providerLabel(name)} no devolvió texto.`
  );
}

// ==========================================
// PROVEEDOR ANTHROPIC
// ==========================================

async function callClaude(messages, searchContext = "") {
  const response = await fetchWithTimeout(
    "https://api.anthropic.com/v1/messages",
    {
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
    }
  );

  const data = await readJson(response, "anthropic");

  const reply = (data.content || [])
    .filter(part => part.type === "text")
    .map(part => part.text || "")
    .join("")
    .trim();

  if (!reply) {
    throw new Error("Claude no devolvió texto.");
  }

  return reply;
  }

// ==========================================
// MOTOR INTELIGENTE DE PROVEEDORES
// ==========================================

async function callProvider(name, messages, searchContext = "") {
  if (!KEYS[name]) {
    throw new Error(`${providerLabel(name)} no tiene API KEY configurada.`);
  }

  if (name === "gemini") {
    return callGemini(messages, searchContext);
  }

  if (name === "anthropic") {
    return callClaude(messages, searchContext);
  }

  return callCompatible(name, messages, searchContext);
}

// ==========================================
// SELECCION Y RESPALDO AUTOMATICO
// ==========================================

async function generateAnswer(messages, requestedProvider = "auto", searchContext = "") {
  const requested = String(requestedProvider || "auto").toLowerCase();

  if (requested !== "auto" && !PROVIDER_ORDER.includes(requested)) {
    throw new Error("El proveedor seleccionado no es válido.");
  }

  const available = configuredProviders();

  if (!available.length) {
    throw new Error("No hay proveedores de IA configurados.");
  }

  let order;

  if (requested === "auto") {
    order = [
      ...AUTO_PROVIDER_ORDER,
      ...PROVIDER_ORDER
    ].filter((name, index, array) =>
      array.indexOf(name) === index && available.includes(name)
    );
  } else {
    order = [
      requested,
      ...AUTO_PROVIDER_ORDER,
      ...PROVIDER_ORDER
    ].filter((name, index, array) =>
      array.indexOf(name) === index && available.includes(name)
    );
  }

  const errors = [];

  for (const provider of order) {
    try {
      const answer = await callProvider(
        provider,
        messages,
        searchContext
      );

      return {
        answer,
        provider,
        providerLabel: providerLabel(provider),
        fallback: provider !== requested && requested !== "auto"
      };
    } catch (error) {
      console.error(
        `[GENESIS] Error en ${provider}:`,
        error.message
      );

      errors.push(`${providerLabel(provider)}: ${error.message}`);
    }
  }

  throw new Error(
    "Todos los proveedores fallaron. " +
    errors.join(" | ").slice(0, 1200)
  );
}

// ==========================================
// RUTAS DE ESTADO Y SALUD
// ==========================================

app.get("/health", (req, res) => {
  res.json({
    status: "ok",
    service: "GENESIS IA",
    version: VERSION,
    uptime: Math.floor((Date.now() - STARTED_AT) / 1000),
    aiConfigured: configuredProviders().length > 0,
    providers: configuredProviders(),
    timestamp: new Date().toISOString()
  });
});

app.get("/api/providers", (req, res) => {
  res.json({
    success: true,
    version: VERSION,
    defaultProvider: "auto",
    providers: [
      {
        id: "auto",
        name: "Automático",
        available: configuredProviders().length > 0
      },
      ...PROVIDER_ORDER.map(name => ({
        id: name,
        name: providerLabel(name),
        available: Boolean(KEYS[name])
      }))
    ]
  });
});

app.get("/api/date", (req, res) => {
  res.json({
    success: true,
    date: argentinaDateTime(),
    timezone: "America/Argentina/Cordoba",
    iso: new Date().toISOString()
  });
});

// ==========================================
// BUSQUEDA WEB MANUAL
// ==========================================

app.post("/api/search", async (req, res) => {
  try {
    const query = String(req.body?.query || "").trim();

    if (!query) {
      return res.status(400).json({
        success: false,
        error: "Escribí qué querés buscar."
      });
    }

    const result = await searchTavily(query);

    res.json({
      success: true,
      query,
      results: result.results,
      context: result.context
    });

  } catch (error) {
    res.status(500).json({
      success: false,
      error: error.message
    });
  }
});

// ==========================================
// CHAT PRINCIPAL
// ==========================================

app.post("/api/chat", async (req, res) => {
  try {
    const messages = cleanMessages(req.body?.messages);

    if (!messages.length) {
      return res.status(400).json({
        success: false,
        error: "No hay mensajes para procesar."
      });
    }

    const lastMessage = messages[messages.length - 1];

    const requestedProvider =
      req.body?.provider ||
      req.body?.model ||
      "auto";

    let searchContext = "";
    let webSearch = false;

    if (
      req.body?.webSearch === true ||
      req.body?.search === true ||
      shouldSearchWeb(lastMessage.content)
    ) {
      try {
        const result = await searchTavily(lastMessage.content);
        searchContext = result.context;
        webSearch = true;
      } catch (searchError) {
        console.error(
          "[GENESIS] Búsqueda web:",
          searchError.message
        );
      }
    }

    const result = await generateAnswer(
      messages,
      requestedProvider,
      searchContext
    );

    res.json({
      success: true,
      version: VERSION,
      answer: result.answer,
      response: result.answer,
      provider: result.provider,
      providerName: result.providerLabel,
      fallback: result.fallback,
      webSearch,
      timestamp: new Date().toISOString()
    });

  } catch (error) {
    console.error("[GENESIS CHAT]", error.message);

    res.status(500).json({
      success: false,
      error: error.message || "Error interno de GENESIS IA."
    });
  }
});

// ==========================================
// ARCHIVOS ESTATICOS Y APLICACION WEB
// ==========================================

app.use(express.static(APP_DIR, {
  index: "index.html",
  maxAge: "1h"
}));

app.get("/", (req, res) => {
  res.sendFile(path.join(APP_DIR, "index.html"));
});

// ==========================================
// RUTA DE CONTROL
// ==========================================

app.get("/api/status", (req, res) => {
  res.json({
    success: true,
    service: "GENESIS IA",
    version: VERSION,
    status: "online",
    uptime: Math.floor((Date.now() - STARTED_AT) / 1000),
    operatingSystem: os.platform(),
    architecture: os.arch(),
    providers: configuredProviders(),
    webSearch: Boolean(process.env.TAVILY_API_KEY),
    memoryConfigured: Boolean(
      process.env.SUPABASE_URL &&
      process.env.SUPABASE_ANON_KEY
    )
  });
});

// ==========================================
// ERRORES Y RUTAS INEXISTENTES
// ==========================================

app.use((req, res) => {
  res.status(404).json({
    success: false,
    error: "Ruta no encontrada.",
    path: req.path
  });
});

app.use((error, req, res, next) => {
  console.error("[GENESIS ERROR]", error);

  if (res.headersSent) {
    return next(error);
  }

  res.status(500).json({
    success: false,
    error: "Error interno del servidor."
  });
});

// ==========================================
// INICIO DEL SERVIDOR
// ==========================================

app.listen(PORT, "0.0.0.0", () => {
  console.log("==================================");
  console.log("       GENESIS IA " + VERSION);
  console.log("==================================");
  console.log("Servidor activo en puerto:", PORT);
  console.log("Proveedores:", configuredProviders().join(", "));
  console.log("Búsqueda web:", Boolean(process.env.TAVILY_API_KEY));
  console.log("Memoria Supabase:", Boolean(
    process.env.SUPABASE_URL &&
    process.env.SUPABASE_ANON_KEY
  ));
  console.log("==================================");
});
