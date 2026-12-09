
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
    error: "Error interno del servidor.",
    service: "GENESIS IA",
    version: VERSION
  });
});

// ==========================================
// INICIAR SERVIDOR
// ==========================================

app.listen(PORT, "0.0.0.0", () => {
  console.log(
    `GENESIS IA ${VERSION} funcionando en el puerto ${PORT}`
  );
});
{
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
// PROVEEDORES CONFIGURADOS
// ==========================================

function configuredProviders() {
  return PROVIDER_ORDER.filter(name =>
    Boolean(KEYS[name]) && Boolean(MODELS[name])
  );
}

function providerLabel(name) {
  return LABELS[name] || name;
}

// ==========================================
// LIMPIEZA DE MENSAJES
// ==========================================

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

// ==========================================
// FECHA Y HORA DE ARGENTINA
// ==========================================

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
// INSTRUCCIONES GENERALES DE GENESIS
// ==========================================

function systemPrompt(searchContext = "") {
  const currentDate = argentinaDateTime();

  let prompt = [
    "Sos GENESIS IA, un asistente personal inteligente.",
    "Respondé en español claro, natural y respetuoso.",
    "Ayudá con explicaciones útiles, detalladas y ordenadas.",
    "Adaptá las respuestas al contexto de la conversación.",
    "No inventes datos, resultados ni capacidades.",
    "Si no sabés algo, explicalo con honestidad.",
    `Fecha y hora actual de Argentina: ${currentDate}.`,
    "Usá esta fecha y hora cuando sea relevante."
  ].join(" ");

  if (searchContext) {
    prompt += [
      "",
      "INFORMACION OBTENIDA MEDIANTE BUSQUEDA WEB:",
      searchContext,
      "",
      "Instrucciones sobre la búsqueda:",
      "Usá los resultados como fuentes de información.",
      "No inventes información que no esté respaldada.",
      "Cuando corresponda, mencioná los enlaces de las fuentes.",
      "Si las fuentes se contradicen, aclaralo.",
      "Diferenciá los datos actuales de los conocimientos anteriores."
    ].join("\n");
  }

  return prompt;
}

// ==========================================
// PETICIONES CON TIEMPO LIMITE
// ==========================================

async function fetchWithTimeout(url, options = {}, ms = 45000) {
  const controller = new AbortController();

  const timeout = setTimeout(() => {
    controller.abort();
  }, ms);

  try {
    return await fetch(url, {
      ...options,
      signal: controller.signal
    });
  } catch (error) {
    if (error.name === "AbortError") {
      throw new Error("Tiempo de espera agotado. Intentá nuevamente.");
    }

    throw error;
  } finally {
    clearTimeout(timeout);
  }
}

// ==========================================
// LECTURA DE RESPUESTAS JSON
// ==========================================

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
// BUSQUEDA WEB - TAVILY
// ==========================================

function shouldSearchWeb(query) {
  const text = String(query || "").toLowerCase();

  const patterns = [
    /\b(busca|buscá|buscar|buscame|buscame)\b/,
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
    throw new Error(
      "No está configurada la variable TAVILY_API_KEY en Render."
    );
  }

  const response = await fetchWithTimeout(
    "https://api.tavily.com/search",
    {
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
    },
    20000
  );

  const data = await readJson(response, "Tavily");

  const results = Array.isArray(data.results)
    ? data.results
    : [];

  if (!results.length) {
    throw new Error("Tavily no encontró resultados.");
  }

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

  return {
    context,
    results: results.length
  };
}

// ==========================================
// GEMINI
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
        parts: [{
          text: systemPrompt(searchContext)
        }]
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

async function callCompatible(name, messages, searchContext = "") {
  const endpoints = {
    groq: "https://api.groq.com/openai/v1/chat/completions",
    openrouter: "https://openrouter.ai/api/v1/chat/completions",
    openai: "https://api.openai.com/v1/chat/completions",
    deepseek: "https://api.deepseek.com/chat/completions",
    mistral: "https://api.mistral.ai/v1/chat/completions"
  };

  if (!endpoints[name]) {
    throw new Error("Proveedor no compatible.");
  }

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
// CLAUDE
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
// EJECUTAR PROVEEDOR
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
// PAGINA PRINCIPAL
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
    message: "Servidor funcionando",
    online: true,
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

    webSearch: {
      available: Boolean(process.env.TAVILY_API_KEY),
      provider: "Tavily"
    },

    dateTime: {
      available: true,
      timezone: "America/Argentina/Cordoba"
    },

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

  // ----------------------------------------
  // BUSQUEDA WEB
  // ----------------------------------------

  const lastUserMessage = [...messages]
    .reverse()
    .find(item => item.role === "user");

  const userQuery = lastUserMessage?.content || "";

  const wantsWebSearch =
    req.body?.webSearch === true ||
    shouldSearchWeb(userQuery);

  let searchContext = "";

  let webSearchStatus = {
    requested: wantsWebSearch,
    used: false,
    results: 0
  };

  if (wantsWebSearch) {
    try {
      const search = await searchTavily(userQuery);

      searchContext = search.context;

      webSearchStatus = {
        requested: true,
        used: true,
        results: search.results
      };

      console.log(
        `GENESIS IA: Tavily encontró ${search.results} resultados.`
      );

    } catch (error) {
      webSearchStatus = {
        requested: true,
        used: false,
        results: 0,
        error: error.message
      };

      searchContext =
        "La búsqueda web fue solicitada, pero no pudo completarse. " +
        "No afirmes que consultaste internet ni inventes datos actuales.";

      console.error(
        "GENESIS IA - Tavily:",
        error.message
      );
    }
  }

  // ----------------------------------------
  // VERIFICAR PROVEEDORES
  // ----------------------------------------

  const configured = configuredProviders();

  if (!configured.length) {
    return res.status(503).json({
      success: false,
      error:
        "No hay proveedores de IA configurados en Render. " +
        "Revisá las variables de entorno.",
      webSearch: webSearchStatus
    });
  }

  // ----------------------------------------
  // ORDEN DE PROVEEDORES
  // ----------------------------------------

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

  // ----------------------------------------
  // RESPUESTA Y RESPALDO AUTOMATICO
  // ----------------------------------------

  const errors = [];

  for (const provider of order) {
    try {
      console.log(
        `GENESIS IA: intentando conectar con ${providerLabel(provider)}`
      );

      const reply = await runProvider(
        provider,
        messages,
        searchContext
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
        fallback: provider !== order[0],
        webSearch: webSearchStatus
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

    details: errors,
    webSearch: webSearchStatus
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
      error: "El mensaje recibido no tiene un 
