
<!DOCTYPE html>
<html lang="es">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="theme-color" content="#080817">
<title>GENESIS IA 5.0.1</title>
<script src="https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2"></script>
<style>
*{box-sizing:border-box}
body{margin:0;min-height:100vh;color:#fff;font-family:Arial,sans-serif;background:radial-gradient(ellipse at 50% 15%,#21145a,transparent 45%),linear-gradient(160deg,#080817,#090d24 55%,#100823)}
header{text-align:center;padding:22px 12px 8px}
h1{margin:0;font-size:30px;letter-spacing:5px;color:#c7b8ff;text-shadow:0 0 15px #805bff,0 0 30px #3d8dff}
.subtitle{color:#9ba8d7;font-size:12px;letter-spacing:2px;margin-top:8px}
.core{width:105px;height:105px;margin:20px auto;border-radius:50%;display:flex;align-items:center;justify-content:center;background:radial-gradient(circle,#b9a6ff,#704bff 20%,#152d88 48%,#080817 72%);box-shadow:0 0 25px #7855ff,0 0 65px #315bff,inset 0 0 25px white}
.core span{font-size:32px;font-weight:bold}
main{max-width:760px;margin:auto;padding:12px 15px 25px}
.panel{border:1px solid #51438c;background:rgba(14,17,43,.94);border-radius:18px;padding:14px;box-shadow:0 0 25px #28205c55}
.connection{text-align:center;color:#73e9c2;font-size:12px;margin:0 0 14px}
select,textarea,input{width:100%;background:#10152f;border:1px solid #514c91;color:white;border-radius:12px;padding:13px;font-size:14px;outline:none}
select,input{margin-bottom:10px}
#messages{height:34vh;min-height:220px;overflow-y:auto;padding:8px 3px}
.msg{padding:13px;margin:10px 0;border-radius:14px;line-height:1.5;white-space:pre-wrap;overflow-wrap:anywhere;font-size:14px}
.user{background:linear-gradient(120deg,#4932a1,#244c91);margin-left:12%;border:1px solid #8b79ff}
.bot{background:#171d3d;margin-right:8%;border:1px solid #3d5795}
textarea{min-height:75px;resize:vertical}
button{width:100%;border:0;border-radius:12px;padding:14px;margin-top:9px;color:white;font-size:14px;font-weight:bold;background:linear-gradient(100deg,#7047ed,#287de8);cursor:pointer}
button:disabled{opacity:.5;cursor:not-allowed}
.secondary{background:#252c50;border:1px solid #514c91}
.danger{background:#51243c;border:1px solid #a34c75}
.section-title{font-size:13px;letter-spacing:2px;color:#c7b8ff;margin:20px 0 9px}
.help{font-size:12px;color:#aab3d6;line-height:1.5}
#status{text-align:center;min-height:24px;padding:10px 0 0;color:#b9a8ff;font-size:12px;overflow-wrap:anywhere}
footer{text-align:center;color:#66739e;font-size:10px;letter-spacing:2px;padding:18px}
.memory-status{color:#73e9c2;font-size:11px;text-align:center;margin-top:8px}
.authbox,.memory-card{background:#111936;border:1px solid #394b83;border-radius:12px;padding:12px;margin:10px 0}
.auth-actions{display:grid;grid-template-columns:1fr 1fr;gap:8px}
.auth-actions button{margin-top:0}
.small-btn{padding:9px;font-size:12px;margin-top:7px}
.hidden{display:none!important}
.memory-card p{white-space:pre-wrap;overflow-wrap:anywhere;font-size:13px;line-height:1.5}
.memory-card small{color:#9ba8d7}
@media(max-width:420px){.auth-actions{grid-template-columns:1fr 1fr}.core{width:95px;height:95px}}
</style>
</head>
<body>
<header>
<h1>GENESIS IA</h1>
<div class="subtitle">ASISTENTE PERSONAL · VERSION 5.0.1</div>
</header>
<div class="core"><span>G</span></div>
<main><div class="panel">
<p class="connection" id="health">● CONECTANDO CON GENESIS IA...</p>

<div class="section-title">🔐 CUENTA PERSONAL</div>
<div class="authbox" id="authPanel">
<p class="help">Creá una cuenta o iniciá sesión para guardar tus recuerdos personales en Supabase.</p>
<input id="email" type="email" autocomplete="email" placeholder="Tu correo electrónico">
<input id="password" type="password" autocomplete="current-password" placeholder="Contraseña (mínimo 6 caracteres)">
<div class="auth-actions">
<button type="button" id="signUp">CREAR CUENTA</button>
<button type="button" id="signIn" class="secondary">INICIAR SESIÓN</button>
</div>
<p class="help" id="authStatus">Todavía no iniciaste sesión.</p>
</div>
<div class="authbox hidden" id="userPanel">
<p id="userLabel" class="help"></p>
<button type="button" id="signOut" class="secondary">CERRAR SESIÓN</button>
</div>

<div class="section-title">🤖 INTELIGENCIA ARTIFICIAL</div>
<select id="provider"><option value="auto">AUTOMÁTICO · PROVEEDORES DISPONIBLES</option></select>
<div id="messages" aria-live="polite"></div>
<form id="form">
<textarea id="input" placeholder="Escribí tu mensaje para GENESIS IA..." required></textarea>
<div class="auth-actions">
<button id="micButton" type="button" class="secondary">🎙️ HABLAR</button>
<button id="stopVoice" type="button" class="secondary">🔇 DETENER VOZ</button>
</div>
<button id="send" type="submit">✧ ENVIAR MENSAJE</button>
</form>
<div id="status">Iniciando GENESIS IA...</div>

<div class="section-title">🧠 MEMORIA PERSONAL EN LA NUBE</div>
<p class="help">Iniciá sesión para guardar recuerdos privados en tu cuenta. Los recuerdos se guardan cuando tocás el botón.</p>
<textarea id="memoryInput" placeholder="Escribí un recuerdo para guardar."></textarea>
<button type="button" id="saveMemory">💾 GUARDAR ESTE RECUERDO</button>
<button type="button" id="saveConversationMemory" class="secondary">🧠 GUARDAR CHAT RECIENTE EN MI MEMORIA</button>
<div class="memory-status" id="memoryStatus">INICIÁ SESIÓN PARA USAR LA MEMORIA EN LA NUBE</div>
<div id="memoryList"></div>

<div class="section-title">📚 HISTORIAL DE CONVERSACIONES</div>
<p class="help" id="historyInfo">El historial se guarda en este dispositivo y separado por cuenta.</p>
<button type="button" class="secondary" id="saveChat">GUARDAR CONVERSACIÓN AHORA</button>
<button type="button" class="secondary" id="exportChat">EXPORTAR CONVERSACIÓN</button>
<button type="button" class="danger" id="clearHistory">BORRAR HISTORIAL DE ESTA CUENTA</button>
</div></main>
<footer>GENESIS IA · MEMORIA PERSONAL · VERSION 5.0.1</footer>

<script>
"use strict";

const SUPABASE_URL = "https://rhqwdhcqaojwxvandbgw.supabase.co";
const SUPABASE_ANON_KEY = "sb_publishable_pJYo37o7dH8YdvRYgApsJQ_IiPAA6ib";
const API_BASE = "https://chat-g-nesis-ia-5.onrender.com";
const HISTORY_PREFIX = "genesis_history_v44_";

const $ = id => document.getElementById(id);
const box = $("messages");
const statusBox = $("status");
const input = $("input");
const sendButton = $("send");
const health = $("health");
const providerSelect = $("provider");
const memoryInput = $("memoryInput");

let messages = [];
let currentUser = null;
let memoryItems = [];
let supabaseClient = null;
let recognition = null;

function setStatus(message){ statusBox.textContent = message; }
function setAuthStatus(message){ $("authStatus").textContent = message; }
function historyKey(){ return HISTORY_PREFIX + (currentUser ? currentUser.id : "guest"); }

function readStorage(key, fallback){
  try {
    const value = localStorage.getItem(key);
    return value === null ? fallback : value;
  } catch(error) { return fallback; }
}

function writeStorage(key, value){
  try { localStorage.setItem(key, value); return true; }
  catch(error){ setStatus("No se pudo guardar en este dispositivo."); return false; }
}

function addMessage(role, content){
  const div = document.createElement("div");
  div.className = "msg " + (role === "user" ? "user" : "bot");
  div.textContent = content;
  box.appendChild(div);
  box.scrollTop = box.scrollHeight;
}

function updateHistoryInfo(){
  $("historyInfo").textContent = messages.length + " mensajes guardados en este dispositivo para esta cuenta.";
}

function saveHistory(){
  return writeStorage(historyKey(), JSON.stringify(messages.slice(-100)));
}

function loadHistory(){
  try {
    const saved = JSON.parse(readStorage(historyKey(), "[]"));
    messages = Array.isArray(saved)
      ? saved.filter(item => item && ["user","assistant"].includes(item.role) && typeof item.content === "string").slice(-100)
      : [];
  } catch(error) { messages = []; }

  box.innerHTML = "";
  if(messages.length) messages.slice(-40).forEach(item => addMessage(item.role, item.content));
  else addMessage("assistant", "Saludos. Soy GENESIS IA. Estoy lista para ayudarte. ¿Qué deseas hacer hoy?");
  updateHistoryInfo();
}

function showAccount(user){
  currentUser = user || null;
  $("authPanel").classList.toggle("hidden", !!user);
  $("userPanel").classList.toggle("hidden", !user);
  $("userLabel").textContent = user ? "Sesión iniciada: " + (user.email || "") : "";
  loadHistory();
  renderMemory();
}

async function signUp(){
  if(!supabaseClient){ setAuthStatus("No está disponible la conexión con Supabase."); return; }

  const email = $("email").value.trim();
  const password = $("password").value;

  if(!email || password.length < 6){
    setAuthStatus("Ingresá un correo válido y una contraseña de al menos 6 caracteres.");
    return;
  }

  setAuthStatus("Creando cuenta...");

  try {
    const {data, error} = await supabaseClient.auth.signUp({email, password});
    if(error) throw error;

    if(data.session){
      showAccount(data.user);
      setAuthStatus("Cuenta creada e iniciada correctamente.");
      await loadMemories();
    } else {
      setAuthStatus("Cuenta creada. Revisá tu correo para confirmar el registro y después iniciá sesión.");
    }
  } catch(error){
    setAuthStatus("No se pudo crear la cuenta: " + error.message);
  }
}

async function signIn(){
  if(!supabaseClient){ setAuthStatus("No está disponible la conexión con Supabase."); return; }

  const email = $("email").value.trim();
  const password = $("password").value;

  if(!email || !password){
    setAuthStatus("Ingresá tu correo y contraseña.");
    return;
  }

  setAuthStatus("Iniciando sesión...");

  try {
    const {data, error} = await supabaseClient.auth.signInWithPassword({email, password});
    if(error) throw error;

    showAccount(data.user);
    setAuthStatus("Sesión iniciada correctamente.");
    await loadMemories();
  } catch(error){
    setAuthStatus("No se pudo iniciar sesión: " + error.message);
  }
}

async function signOut(){
  if(!supabaseClient) return;

  try {
    const {error} = await supabaseClient.auth.signOut();
    if(error) throw error;

    memoryItems = [];
    memoryInput.value = "";
    showAccount(null);
    setAuthStatus("Sesión cerrada.");
  } catch(error){
    setAuthStatus("No se pudo cerrar sesión: " + error.message);
  }
}
async function loadMemories(){
  if(!currentUser || !supabaseClient){
    memoryItems = [];
    renderMemory();
    return;
  }

  $("memoryStatus").textContent = "CARGANDO TUS RECUERDOS...";

  try {
    const {data, error} = await supabaseClient
      .from("genesis_memories")
      .select("id,content,created_at,updated_at")
      .eq("user_id", currentUser.id)
      .order("created_at", {ascending:false});

    if(error) throw error;

    memoryItems = data || [];
    renderMemory();
  } catch(error){
    $("memoryStatus").textContent =
      "Error al cargar recuerdos: " + error.message;
  }
}

function renderMemory(){
  const list = $("memoryList");
  list.innerHTML = "";

  if(!currentUser){
    $("memoryStatus").textContent =
      "INICIÁ SESIÓN PARA USAR LA MEMORIA EN LA NUBE";
    return;
  }

  $("memoryStatus").textContent = memoryItems.length
    ? "✓ " + memoryItems.length + " RECUERDO(S) GUARDADO(S) EN TU CUENTA"
    : "TODAVÍA NO HAY RECUERDOS GUARDADOS EN TU CUENTA";

  memoryItems.forEach(item => {
    const card = document.createElement("div");
    card.className = "memory-card";

    const p = document.createElement("p");
    p.textContent = item.content;

    const small = document.createElement("small");
    small.textContent =
      "Guardado: " + new Date(item.created_at).toLocaleString("es-AR");

    const edit = document.createElement("button");
    edit.className = "secondary small-btn";
    edit.textContent = "EDITAR";
    edit.addEventListener("click", () => editMemory(item));

    const del = document.createElement("button");
    del.className = "danger small-btn";
    del.textContent = "BORRAR";
    del.addEventListener("click", () => deleteMemory(item.id));

    card.append(p, small, edit, del);
    list.appendChild(card);
  });
}

async function saveMemory(){
  if(!supabaseClient){
    $("memoryStatus").textContent =
      "La conexión de memoria no está disponible.";
    return;
  }

  if(!currentUser){
    $("memoryStatus").textContent =
      "Primero iniciá sesión para guardar recuerdos.";
    return;
  }

  const content = memoryInput.value.trim();

  if(!content){
    $("memoryStatus").textContent =
      "Escribí un recuerdo antes de guardarlo.";
    return;
  }

  $("saveMemory").disabled = true;

  try {
    const {error} = await supabaseClient
      .from("genesis_memories")
      .insert({
        user_id:currentUser.id,
        content
      });

    if(error) throw error;

    memoryInput.value = "";
    await loadMemories();
    setStatus("Recuerdo guardado en tu cuenta de GENESIS IA.");
  } catch(error){
    $("memoryStatus").textContent =
      "No se pudo guardar: " + error.message;
  } finally {
    $("saveMemory").disabled = false;
  }
}

async function editMemory(item){
  const updated = prompt("Modificá este recuerdo:", item.content);

  if(updated === null) return;

  if(!updated.trim()){
    alert("El recuerdo no puede quedar vacío.");
    return;
  }

  try {
    const {error} = await supabaseClient
      .from("genesis_memories")
      .update({
        content:updated.trim(),
        updated_at:new Date().toISOString()
      })
      .eq("id", item.id)
      .eq("user_id", currentUser.id);

    if(error) throw error;

    await loadMemories();
  } catch(error){
    alert("No se pudo modificar: " + error.message);
  }
}

async function deleteMemory(id){
  if(!confirm("¿Querés borrar este recuerdo de tu cuenta?")) return;

  try {
    const {error} = await supabaseClient
      .from("genesis_memories")
      .delete()
      .eq("id", id)
      .eq("user_id", currentUser.id);

    if(error) throw error;

    await loadMemories();
  } catch(error){
    alert("No se pudo borrar: " + error.message);
  }
}

async function saveConversationAsMemory(){
  if(!currentUser){
    $("memoryStatus").textContent =
      "Iniciá sesión para guardar esta conversación.";
    return;
  }

  const recent = messages.slice(-12);
 if(!recent.length){
    $("memoryStatus").textContent =
      "Todavía no hay conversación para guardar.";
    return;
  }

  const summary =
    "Registro de conversación guardado en GENESIS IA:\n" +
    recent.map(item =>
      (item.role === "user" ? "Usuario" : "GENESIS IA") +
      ": " + item.content
    ).join("\n").slice(0,7000);

  $("saveConversationMemory").disabled = true;

  try {
    const {error} = await supabaseClient
      .from("genesis_memories")
      .insert({
        user_id:currentUser.id,
        content:summary
      });

    if(error) throw error;

    await loadMemories();
    setStatus("Conversación guardada en tu memoria personal.");
  } catch(error){
    $("memoryStatus").textContent =
      "No se pudo guardar: " + error.message;
  } finally {
    $("saveConversationMemory").disabled = false;
  }
}

async function readJSON(response){
  const raw = await response.text();
  let data;

  try {
    data = raw ? JSON.parse(raw) : {};
  } catch(error){
    throw new Error(
      "El servidor devolvió una respuesta inválida. Revisá el servicio de Render."
    );
  }

  if(!response.ok){
    const detail = Array.isArray(data.details)
      ? data.details.join(" | ")
      : "";

    throw new Error(
      [
        data.error || data.message || ("Error HTTP " + response.status),
        detail
      ].filter(Boolean).join(" — ")
    );
  }

  return data;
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
        console.error(`[GENESIS] Error en ${provider}:`, error.message);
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
      
  
