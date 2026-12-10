
import express from "express";
import path from "node:path";
import os from "node:os";

const app = express();

const PORT = Number(process.env.PORT) || 10000;
const VERSION = "5.0.0";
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
  groq: process.env.GROQ_MODEL || "llama-3.3-70b-versatile",
  openai: process.env.OPENAI_MODEL || "gpt-4.1-mini",
  openrouter: process.env.OPENROUTER_MODEL || "openrouter/free",
  deepseek: process.env.DEEPSEEK_MODEL || "deepseek-chat",
  mistral: process.env.MISTRAL_MODEL || "mistral-small-latest",
  anthropic: process.env.ANTHROPIC_MODEL || "claude-3-5-haiku-latest"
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
// SISTEMA CENTRAL DE IA
// ==========================================

async function runProvider(name, messages, searchContext = "") {
  if (!KEYS[name]) {
    throw new Error(
      `${providerLabel(name)} no tiene clave configurada.`
    );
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
// DIAGNOSTICO INTELIGENTE 5.0.0
// ==========================================

function getDiagnostics() {
  const providers = configuredProviders();

  const memory = process.memoryUsage();

  return {
    success: true,
    service: "GENESIS IA",
    version: VERSION,
    status: "operational",
    timestamp: new Date().toISOString(),

    uptime: Math.floor(
      (Date.now() - STARTED_AT) / 1000
    ),

    system: {
      platform: process.platform,
      architecture: process.arch,
      node: process.version,
      cpus: os.cpus().length,
      memory: {
        total: os.totalmem(),
        free: os.freemem(),
        usedByProcess: memory.rss
      }
    },

    providers: {
      configured: providers,
      total: providers.length,
      available: providers.length > 0
    },

    services: {
      webSearch: Boolean(process.env.TAVILY_API_KEY),
      supabase: Boolean(
        process.env.SUPABASE_URL &&
        (
          process.env.SUPABASE_ANON_KEY ||
          process.env.SUPABASE_PUBLISHABLE_KEY
        )
      ),
      administrator: Boolean(
        process.env.GENESIS_ADMIN_EMAIL
      )
    },

    autonomy: {
      enabled: true,
      mode: "approval",
      automaticChanges: false,
      automaticDeployment: false,
      requireAuthorization: true
    }
  };
}

// ==========================================
// SEGURIDAD DEL ADMINISTRADOR
// ==========================================

async function verifyGenesisAdmin(req, res, next) {
  try {
    const adminEmail = String(
      process.env.GENESIS_ADMIN_EMAIL || ""
    ).trim().toLowerCase();

    const supabaseUrl = process.env.SUPABASE_URL;

    const supabaseKey =
      process.env.SUPABASE_ANON_KEY ||
      process.env.SUPABASE_PUBLISHABLE_KEY;

    const authorization = req.headers.authorization || "";

    const token = authorization.startsWith("Bearer ")
      ? authorization.slice(7).trim()
      : "";

    if (!adminEmail || !supabaseUrl || !supabaseKey || !token) {
      return res.status(401).json({
        success: false,
        error: "Acceso de administrador no autorizado."
      });
    }

    const response = await fetchWithTimeout(
      `${supabaseUrl.replace(/\/+$/, "")}/auth/v1/user`,
      {
        headers: {
          apikey: supabaseKey,
          Authorization: `Bearer ${token}`
        }
      },
      15000
    );

    if (!response.ok) {
      return res.status(401).json({
        success: false,
        error: "La sesión no es válida."
      });
    }

    const user = await response.json();

    const email = String(user.email || "")
      .trim()
      .toLowerCase();

    const confirmed = Boolean(
      user.email_confirmed_at || user.confirmed_at
    );

    if (email !== adminEmail || !confirmed) {
      return res.status(403).json({
        success: false,
        error: "No tenés autorización de administrador."
      });
    }

    req.genesisAdmin = {
      email,
      id: user.id
    };

    next();

  } catch (error) {
    console.error(
      "GENESIS IA - Seguridad:",
      error.message
    );

    return res.status(500).json({
      success: false,
      error: "No se pudo verificar el administrador."
    });
  }
}

// ==========================================
// ADMINISTRADOR Y AUTORREPARACION CONTROLADA
// ==========================================

app.get(
  "/api/admin/status",
  verifyGenesisAdmin,
  (req, res) => {
    res.json({
      success: true,
      admin: true,
      email: req.genesisAdmin.email,

      autonomy: {
        enabled: true,
        mode: "approval",
        automaticChanges: false,
        canModifyFiles: false,
        canDeploy: false,
        requireAuthorization: true
      }
    });
  }
);

app.get(
  "/api/admin/diagnostics",
  verifyGenesisAdmin,
  (_req, res) => {
    res.json(getDiagnostics());
  }
);

// Genera propuestas de reparación.
// No modifica archivos ni ejecuta cambios.

app.post(
  "/api/admin/repair/proposal",
  verifyGenesisAdmin,
  (req, res) => {
    const diagnostics = getDiagnostics();

    const proposals = [];

    if (!diagnostics.providers.available) {
      proposals.push({
        issue: "No hay proveedores de IA configurados.",
        solution: "Revisar las claves API en Render.",
        requiresApproval: true
      });
    }

    if (!diagnostics.services.webSearch) {
      proposals.push({
        issue: "Búsqueda web desactivada.",
        solution: "Configurar TAVILY_API_KEY.",
        requiresApproval: true
      });
    }

    if (!diagnostics.services.supabase) {
      proposals.push({
        issue: "Supabase no está configurado completamente.",
        solution: "Revisar las variables de conexión.",
        requiresApproval: true
      });
    }

    res.json({
      success: true,
      mode: "proposal_only",
      message: "Diagnóstico terminado. No se realizaron modificaciones.",
      diagnostics,
      proposals,
      authorizationRequired: true,
      filesModified: false,
      deploymentExecuted: false
    });
  }
);

// ==========================================
// RUTAS PRINCIPALES
// ==========================================

app.get("/", (_req, res) => {
  res.sendFile(
    path.join(APP_DIR, "index.html"),
    error => {
      if (error && !res.headersSent) {
        res.status(404).send(
          "GENESIS IA: No se encontró index.html."
        );
      }
    }
  );
});

// ==========================================
// SALUD DEL SERVIDOR
// ==========================================

app.get("/health", (_req, res) => {
  const diagnostics = getDiagnostics();

  res.json({
    status: "ok",
    service: "GENESIS IA",
    version: VERSION,
    online: true,
    aiConfigured: diagnostics.providers.available,
    providers: diagnostics.providers.configured,
    uptime: diagnostics.uptime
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
// ==========================================
// CHAT PRINCIPAL - GENESIS IA 5.0.0
// ==========================================

app.post("/api/chat", async (req, res) => {
  try {
    const messages = cleanMessages(req.body?.messages);
    const requestedProvider = String(
      req.body?.provider || "auto"
    ).toLowerCase();

    if (!messages.length) {
      return res.status(400).json({
        success: false,
        error: "No se recibió ningún mensaje válido."
      });
    }

    if (messages[messages.length - 1].role !== "user") {
      return res.status(400).json({
        success: false,
        error: "El último mensaje debe ser del usuario."
      });
    }

    let providers;

    if (requestedProvider === "auto") {
      providers = configuredProviders();
    } else if (PROVIDER_ORDER.includes(requestedProvider)) {
      if (!KEYS[requestedProvider]) {
        return res.status(503).json({
          success: false,
          error: `${providerLabel(requestedProvider)} no está configurado en Render.`
        });
      }

      providers = [requestedProvider];
    } else {
      return res.status(400).json({
        success: false,
        error: "El proveedor seleccionado no es válido."
      });
    }

    if (!providers.length) {
      return res.status(503).json({
        success: false,
        error: "No hay proveedores de IA configurados. Revisá las claves API en Render."
      });
    }

    let searchContext = "";
    const lastMessage = messages[messages.length - 1].content;

    if (
      process.env.TAVILY_API_KEY &&
      shouldSearchWeb(lastMessage)
    ) {
      try {
        const search = await searchTavily(lastMessage);
        searchContext = search.context;
      } catch (searchError) {
        console.error(
          "GENESIS IA - Búsqueda web:",
          searchError.message
        );
      }
    }

    const errors = [];

    for (const provider of providers) {
      try {
        console.log(
          "GENESIS IA - Intentando proveedor:",
          provider
        );

        const reply = await runProvider(
          provider,
          messages,
          searchContext
        );

        console.log(
          "GENESIS IA - Respuesta recibida:",
          provider
        );

        return res.status(200).json({
          success: true,
          reply,
          provider,
          providerName: providerLabel(provider),
          version: VERSION
        });

      } catch (providerError) {
        console.error(
          `GENESIS IA - Error ${provider}:`,
          providerError.message
        );

        errors.push(
          `${providerLabel(provider)}: ${providerError.message}`
        );

        if (requestedProvider !== "auto") {
          break;
        }
      }
    }

    return res.status(502).json({
      success: false,
      error: "No se pudo obtener respuesta de los proveedores configurados.",
      details: errors
    });

  } catch (error) {
    console.error(
      "GENESIS IA - Error en /api/chat:",
      error.message
    );

    return res.status(500).json({
      success: false,
      error: "Error interno al procesar el mensaje.",
      details: error.message
    });
  }
});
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

      status: "available",
      streaming: false,
      conversationHistory: true
    },

    providers: PROVIDER_ORDER.map(id => ({
      id,
      name: providerLabel(id),
      configured: Boolean(KEYS[id])
    })),

    capabilities: {
      automaticProviderSelection: true,
      webSearch: Boolean(process.env.TAVILY_API_KEY),
      diagnostics: true,
      adminProtection: true,
      repairProposals: true,
      automaticFileModification: false,
      automaticDeployment: false,
      authorizationRequired: true
    }
  });
});

// ==========================================
// INICIO DEL SERVIDOR
// ==========================================

app.listen(PORT, "0.0.0.0", () => {
  console.log("====================================");
  console.log("GENESIS IA " + VERSION);
  console.log("Servidor iniciado en puerto " + PORT);
  console.log("Proveedores configurados:", configuredProviders().join(", ") || "Ninguno");
  console.log("Diagnóstico inteligente: ACTIVADO");
  console.log("Autorreparación con autorización: ACTIVADA");
  console.log("====================================");
});
      
    
