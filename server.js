
import express from "express";
import path from "node:path";

const app = express();
const PORT = process.env.PORT || 10000;
const VERSION = "4.4.0";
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
// FUNCIONES GENERALES
// ==========================================

function configuredProviders() {
  return PROVIDER_ORDER.filter(name =>
    Boolean(KEYS[name]) && Boolean(MODELS[name])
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

function systemPrompt() {
  return [
    "Sos GENESIS IA, un asistente personal inteligente.",
    "Respondé en español claro, natural y respetuoso.",
    "Ayudá con explicaciones útiles, detalladas y ordenadas.",
    "Adaptá las respuestas al contexto de la conversación.",
    "No inventes datos, resultados ni capacidades.",
    "Si no sabés algo, explicalo con honestidad."
  ].join(" ");
}

async function fetchWithTimeout(url, options = {}) {
  const controller = new AbortController();

  const timeout = setTimeout(
    () => controller.abort(),
    45000
  );

  try {
    return await fetch(url, {
      ...options,
      signal: controller.signal
    });
  } catch (error) {
    if (error.name === "AbortError") {
      throw new Error(
        "Tiempo de espera agotado. Intentá nuevamente."
      );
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
// GEMINI
// ==========================================

async function callGemini(messages) {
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
        parts: [{ text: systemPrompt() }]
      },
      contents,
      generationConfig: {
        temperature: 0.7,
        maxOutputTokens: 2048
      }
    })
  });

  const data = await readJson(response, "gemini");

  const reply = (
    data.candidates?.[0]?.content?.parts || []
  )
    .map(part => part.text || "")
    .join("")
    .trim();

  if (!reply) {
    throw new Error("Gemini no devolvió texto.");
  }

  return reply;
}

// ==========================================
// OPENAI, GROQ Y PROVEEDORES COMPATIBLES
// ==========================================

async function callCompatible(name, messages) {
  const endpoints = {
    groq: "https://api.groq.com/openai/v1/chat/completions",
    openrouter: "https://openrouter.ai/api/v1/chat/completions",
    openai: "https://api.openai.com/v1/chat/completions",
    deepseek: "https://api.deepseek.com/chat/completions",
    mistral: "https://api.mistral.ai/v1/chat/completions"
  };

  const headers = {
    "Content-Type": "application/json",
    "Authorization": `Bearer ${KEYS[name]}`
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
            content: systemPrompt()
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
// CLAUDE
// ==========================================

async function callClaude(messages) {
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
        system: systemPrompt(),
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
// EJECUTAR PROVEEDOR
// ==========================================

async function runProvider(name, messages) {
  if (!KEYS[name]) {
    throw new Error(
      `${providerLabel(name)} no tiene clave configurada.`
    );
  }

  if (name === "gemini") {
    return callGemini(messages);
  }

  if (name === "anthropic") {
    return callClaude(messages);
  }

  return callCompatible(name, messages);
}

// ==========================================
// PAGINA PRINCIPAL - GENESIS IA
// ==========================================

app.get("/", (_req, res) => {
  res.sendFile(
    path.join(APP_DIR, "index.html"),
    error => {
      if (error && !res.headersSent) {
        res.status(404).send(
          "GENESIS IA: No se encontró index.html. " +
          "Verificá que esté en la carpeta principal del proyecto."
        );
      }
    }
  );
});

// ==========================================
// SALUD DEL SERVIDOR
// ==========================================

app.get("/health", (_req, res) => {
  const providers = configuredProviders();

  res.json({
    status: "ok",
    service: "GENESIS IA",
    version: VERSION,
    aiConfigured: providers.length > 0,
    providers
  });
});

// ==========================================
// PROVEEDORES DISPONIBLES
// ==========================================

app.get("/api/providers", (_req, res) => {
  const configured = configuredProviders();

  res.json({
    default: configured.includes("gemini")
      ? "gemini"
      : configured[0] || "offline",

    providers: [
      {
        id: "auto",
        name: "Automático",
        available: configured.length > 0
      },

      ...PROVIDER_ORDER.map(id => ({
        id,
        name: providerLabel(id),
        available: configured.includes(id)
      }))
    ]
  });
});

// ==========================================
// FECHA Y HORA
// ==========================================

app.get("/api/date", (_req, res) => {
  const now = new Date();

  res.json({
    iso: now.toISOString(),

    date: new Intl.DateTimeFormat("es-AR", {
      timeZone: "America/Argentina/Cordoba",
      dateStyle: "full"
    }).format(now),

    time: new Intl.DateTimeFormat("es-AR", {
      timeZone: "America/Argentina/Cordoba",
      timeStyle: "medium"
    }).format(now)
  });
});

// ==========================================
// CAPACIDADES DEL SISTEMA
// ==========================================

app.get("/api/capabilities", (_req, res) => {
  res.json({
    service: "GENESIS IA",
    version: VERSION,

    chat: {
      status: configuredProviders().length
        ? "configured"
        : "needs_api_key"
    },

    providers: configuredProviders(),

    offline: {
      status: "local_history_and_basic_interface"
    },

    voice: {
      input: "browser_speech_recognition_when_supported",
      output: "browser_speech_synthesis_when_supported"
    },

    memory: {
      status: "supabase_frontend_integration"
    },

    images: {
      status: "not_enabled"
    }
  });
});

// ==========================================
// CHAT - RESPUESTA Y RESPALDO AUTOMATICO
// ==========================================

app.post("/api/chat", async (req, res) => {
  const messages = cleanMessages(req.body?.messages);

  const requested = String(
    req.body?.provider || "auto"
  ).toLowerCase();

  if (!messages.length) {
    return res.status(400).json({
      success: false,
      error: "No recibí un mensaje válido."
    });
  }

  const configured = configuredProviders();

  if (!configured.length) {
    return res.status(503).json({
      success: false,
      error:
        "No hay proveedores de IA configurados en Render. " +
        "Revisá las variables de entorno."
    });
  }

  let order = [];

  if (requested === "auto") {
    order = configured;
  } else {
    if (!PROVIDER_ORDER.includes(requested)) {
      return res.status(400).json({
        success: false,
        error: "El proveedor solicitado no es válido."
      });
    }

    if (!configured.includes(requested)) {
      return res.status(400).json({
        success: false,
        error:
          `${providerLabel(requested)} no está configurado. ` +
          "Elegí Automático o configurá su clave en Render."
      });
    }

    order = [
      requested,
      ...configured.filter(name => name !== requested)
    ];
  }

  const errors = [];

  for (const provider of order) {
    try {
      console.log(
        `GENESIS IA: intentando conectar con ${providerLabel(provider)}`
      );

      const reply = await runProvider(
        provider,
        messages
      );

      console.log(
        `GENESIS IA: respuesta recibida de ${providerLabel(provider)}`
      );

      return res.json({
        success: true,
        reply,
        provider,
        providerName: providerLabel(provider),
        model: MODELS[provider],
        fallback: provider !== order[0]
      });

    } catch (error) {
      console.error(
        `GENESIS IA - ${providerLabel(provider)}:`,
        error.message
      );

      errors.push(
        `${providerLabel(provider)}: ${error.message}`
      );
    }
  }

  return res.status(502).json({
    success: false,

    error:
      "GENESIS IA no pudo obtener respuesta de los proveedores configurados.",

    details: errors
  });
});

// ==========================================
// RUTA NO ENCONTRADA
// ==========================================

app.use((req, res) => {
  res.status(404).json({
    success: false,
    error: "Ruta no encontrada.",
    service: "GENESIS IA",
    version: VERSION
  });
});

// ==========================================
// ERRORES GENERALES
// ==========================================

app.use((error, _req, res, _next) => {
  console.error("Error del servidor:", error);

  if (error.type === "entity.parse.failed") {
    return res.status(400).json({
      success: false,
      error: "El mensaje recibido no tiene un formato JSON válido."
    });
  }

  return res.status(500).json({
    success: false,
    error: "Ocurrió un error interno en GENESIS IA."
  });
});

// ==========================================
// INICIAR SERVIDOR
// ==========================================

app.listen(PORT, "0.0.0.0", () => {
  console.log("------------------------------------");
  console.log("GENESIS IA " + VERSION);
  console.log("Servidor iniciado correctamente.");
  console.log("Puerto: " + PORT);
  console.log("Proveedores:", configuredProviders());
  console.log("------------------------------------");
});
                     
