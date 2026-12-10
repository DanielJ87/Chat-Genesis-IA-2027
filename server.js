```javascript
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
  gemini: process.env.GEMINI_MODEL || "gemini-2.5-flash",
  groq: process.env.GROQ_MODEL || "llama-3.3-70b-versatile",
  openai: process.env.OPENAI_MODEL || "gpt-4o-mini",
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
    req.path === "/api/date" ||
    req.path === "/"
  ) {
    return next();
  }

  const ip = req.ip || req.socket.remoteAddress || "unknown";
  const now = Date.now();

  let record = requestCounts.get(ip);

  if (!record || now - record.start > RATE_WINDOW) {
    record = { start: now, count: 0 };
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
// CONEXIONES Y TI
