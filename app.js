const $ = id => document.getElementById(id);
let conversations = [];
try { conversations = JSON.parse(localStorage.getItem("gea_history") || "[]"); } catch {}
let currentId = null, messages = [], busy = false, webSearch = false, imageMode = false;
let attachedImages = [], extractedDocs = [], installPrompt = null;
const store = () => { try { localStorage.setItem("gea_history", JSON.stringify(conversations.slice(0,40))); } catch {} renderHistory(); };

function newChat() {
  currentId = crypto.randomUUID(); messages = [];
  conversations.unshift({ id: currentId, title: "Nueva conversación", messages: [] });
  store(); renderMessages(); $("welcome").hidden = false; $("sidebar").classList.remove("open");
  $("prompt").focus();
}
function ensureChat() {
  if (!currentId) {
    currentId = crypto.randomUUID();
    conversations.unshift({ id: currentId, title: "Nueva conversación", messages });
  }
}
function renderHistory() {
  const box = $("history"); box.replaceChildren();
  conversations.forEach(c => {
    const b = document.createElement("button");
    b.textContent = c.title || "Conversación";
    b.className = c.id === currentId ? "active" : "";
    b.onclick = () => {
      currentId = c.id; messages = c.messages || []; renderMessages();
      $("welcome").hidden = messages.length > 0; renderHistory(); $("sidebar").classList.remove("open");
    };
    box.appendChild(b);
  });
}
function appendMessage(role, text, imageUrl = null) {
  const row = document.createElement("div"); row.className = `message ${role}`;
  const avatar = document.createElement("div"); avatar.className = "avatar"; avatar.textContent = role === "user" ? "Tú" : "✦";
  const body = document.createElement("div"); body.className = "message-body";
  body.textContent = text;
  if (imageUrl) { const img = document.createElement("img"); img.className = "generated"; img.src = imageUrl; img.alt = "Imagen generada por GEMINI EXTRA IA"; body.appendChild(img); }
  row.append(avatar, body); $("messages").appendChild(row);
  $("welcome").hidden = true; $("conversation").scrollTop = $("conversation").scrollHeight;
  return body;
}
function renderMessages() {
  $("messages").replaceChildren();
  messages.forEach(m => appendMessage(m.role, m.content, m.image || null));
  $("conversation").scrollTop = $("conversation").scrollHeight;
}
function saveCurrent() {
  const c = conversations.find(x => x.id === currentId);
  if (c) c.messages = messages;
  store();
}
function updateAttachmentPreview() {
  const box = $("attachmentPreview"); box.replaceChildren();
  [...attachedImages.map(x => x.name), ...extractedDocs.map(x => x.name)].forEach((name, i) => {
    const chip = document.createElement("span"); chip.className = "attachment-chip"; chip.textContent = name;
    const close = document.createElement("button"); close.textContent = "×"; close.onclick = () => {
      if (i < attachedImages.length) attachedImages.splice(i,1); else extractedDocs.splice(i-attachedImages.length,1);
      updateAttachmentPreview();
    };
    chip.appendChild(close); box.appendChild(chip);
  });
}
async function sendMessage(text) {
  const value = text.trim();
  if ((!value && !attachedImages.length && !extractedDocs.length) || busy) return;
  if (imageMode) { await generateImage(value); return; }
  busy = true; $("sendBtn").disabled = true; ensureChat();
  const docContext = extractedDocs.map(d => `\n\n[Contenido del archivo ${d.name}]\n${d.text}`).join("");
  const userText = (value || "Analiza los archivos adjuntos.") + docContext;
  const content = [{ type: "input_text", text: userText }];
  attachedImages.forEach(img => content.push({ type: "input_image", image_url: img.data }));
  const shown = value || "Analiza los archivos adjuntos.";
  messages.push({ role: "user", content: userText });
  appendMessage("user", shown + (extractedDocs.length ? `\n📎 ${extractedDocs.map(x=>x.name).join(", ")}` : "") + (attachedImages.length ? `\n🖼 ${attachedImages.length} imagen(es)` : ""));
  const c = conversations.find(x => x.id === currentId);
  if (c && c.title === "Nueva conversación") c.title = shown.slice(0,36) || "Archivos adjuntos";
  const pending = appendMessage("assistant", "GEMINI EXTRA IA está pensando…"); pending.classList.add("typing");
  $("prompt").value = ""; $("prompt").style.height = "auto";
  try {
    const history = messages.slice(-20).map((m, i, arr) => {
      if (m.role === "user" && i === arr.length - 1 && (attachedImages.length || extractedDocs.length)) return { role:"user", content };
      return { role:m.role, content:m.content };
    });
    const r = await fetch("/api/chat", { method:"POST", headers:{"Content-Type":"application/json"}, body:JSON.stringify({messages:history, webSearch}) });
    const data = await r.json(); if (!r.ok) throw new Error(data.error || "Error de conexión.");
    pending.textContent = data.reply;
    messages.push({ role:"assistant", content:data.reply });
  } catch(e) {
    pending.textContent = "⚠️ " + e.message; pending.classList.add("error");
    messages.pop();
  } finally {
    pending.classList.remove("typing"); attachedImages = []; extractedDocs = []; updateAttachmentPreview();
    saveCurrent(); busy = false; $("sendBtn").disabled = false; $("conversation").scrollTop = $("conversation").scrollHeight;
  }
}
async function generateImage(prompt) {
  if (!prompt.trim()) { $("prompt").focus(); return; }
  busy = true; $("sendBtn").disabled = true; ensureChat();
  appendMessage("user", "Crear imagen: " + prompt);
  const pending = appendMessage("assistant", "Creando tu imagen…"); pending.classList.add("typing");
  try {
    const r = await fetch("/api/image", {method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({prompt})});
    const data = await r.json(); if (!r.ok) throw new Error(data.error || "No se pudo crear la imagen.");
    pending.textContent = "Aquí tienes tu imagen:";
    const img = document.createElement("img"); img.className="generated"; img.src=data.image; img.alt=prompt; pending.appendChild(img);
    const link = document.createElement("a"); link.className="generated-link"; link.href=data.image; link.download="gemini-extra-ia.png"; link.textContent="Guardar imagen"; pending.appendChild(link);
    messages.push({role:"user",content:"Crear imagen: "+prompt},{role:"assistant",content:"Imagen generada: "+prompt});
  } catch(e) { pending.textContent="⚠️ "+e.message; pending.classList.add("error"); }
  finally { pending.classList.remove("typing"); $("prompt").value=""; imageMode=false; $("imageModeBtn").classList.remove("active"); $("modeLabel").textContent="Asistente general"; busy=false; $("sendBtn").disabled=false; saveCurrent(); }
}
async function handleFile(file) {
  if (!file) return;
  if (file.type.startsWith("image/")) {
    if (!["image/png","image/jpeg","image/webp"].includes(file.type)) { alert("Usa una imagen PNG, JPG o WEBP."); return; }
    if (file.size > 8*1024*1024) { alert("La imagen debe pesar menos de 8 MB."); return; }
    const reader = new FileReader();
    reader.onload = () => { attachedImages.push({name:file.name,data:reader.result}); updateAttachmentPreview(); };
    reader.readAsDataURL(file); return;
  }
  const form = new FormData(); form.append("file", file);
  try {
    const r = await fetch("/api/extract",{method:"POST",body:form}); const data = await r.json();
    if (!r.ok) throw new Error(data.error || "No se pudo leer el archivo.");
    extractedDocs.push(data); updateAttachmentPreview();
    if (data.truncated) alert("El documento es extenso; se adjuntó una parte del texto para el análisis.");
  } catch(e) { alert(e.message); }
}
$("chatForm").addEventListener("submit", e => { e.preventDefault(); sendMessage($("prompt").value); });
$("prompt").addEventListener("input", () => { const t=$("prompt"); t.style.height="auto"; t.style.height=Math.min(t.scrollHeight,160)+"px"; });
$("prompt").addEventListener("keydown", e => { if(e.key==="Enter"&&!e.shiftKey){e.preventDefault();$("chatForm").requestSubmit();} });
$("newChat").onclick = newChat;
$("clearBtn").onclick = () => { messages=[]; const c=conversations.find(x=>x.id===currentId); if(c)c.messages=[]; renderMessages(); $("welcome").hidden=false; saveCurrent(); };
$("menuBtn").onclick = () => $("sidebar").classList.toggle("open");
$("fileInput").onchange = e => { [...e.target.files].forEach(handleFile); e.target.value=""; };
$("webBtn").onclick = () => { webSearch=!webSearch; $("webBtn").setAttribute("aria-pressed",String(webSearch)); $("modeLabel").textContent=webSearch?"Búsqueda web activada":"Asistente general"; };
$("imageModeBtn").onclick = () => { imageMode=!imageMode; $("imageModeBtn").classList.toggle("active",imageMode); $("modeLabel").textContent=imageMode?"Generación de imágenes":"Asistente general"; $("prompt").placeholder=imageMode?"Describe la imagen que quieres crear…":"Escribe un mensaje para GEMINI EXTRA IA…"; $("prompt").focus(); };
document.querySelectorAll("[data-prompt]").forEach(b=>b.onclick=()=>sendMessage(b.dataset.prompt));
document.querySelectorAll("[data-mode=image]").forEach(b=>b.onclick=()=>{$("imageModeBtn").click();$("prompt").focus();});

const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
let recognition = null;
if (SpeechRecognition) {
  recognition = new SpeechRecognition(); recognition.lang="es-ES"; recognition.interimResults=false;
  recognition.onresult = e => { $("prompt").value += ($("prompt").value?" ":"") + e.results[0][0].transcript; };
  recognition.onerror = () => { $("voiceBtn").classList.remove("active"); };
  recognition.onend = () => $("voiceBtn").classList.remove("active");
  $("voiceBtn").onclick = () => { try { $("voiceBtn").classList.add("active"); recognition.start(); } catch { recognition.stop(); } };
} else {
  $("voiceBtn").onclick = () => alert("El dictado por voz no está disponible en este navegador. Prueba Chrome o Edge actualizado.");
  $("voiceBtn").title="Dictado no compatible en este navegador";
}
function speak(text) {
  if (!("speechSynthesis" in window)) return;
  const utterance = new SpeechSynthesisUtterance(text); utterance.lang="es-ES"; speechSynthesis.cancel(); speechSynthesis.speak(utterance);
}
fetch("/api/status").then(r=>r.json()).then(s=>{
  $("statusText").textContent=s.configured?`API conectada · ${s.model}`:"Falta configurar la API";
  $("statusDot").classList.toggle("ok",s.configured);
}).catch(()=>{$("statusText").textContent="Servidor sin conexión";});

window.addEventListener("beforeinstallprompt", e=>{e.preventDefault();installPrompt=e;$("installBtn").hidden=false;});
$("installBtn").onclick=async()=>{if(!installPrompt)return;installPrompt.prompt();await installPrompt.userChoice;installPrompt=null;$("installBtn").hidden=true;};
if("serviceWorker" in navigator) window.addEventListener("load",()=>navigator.serviceWorker.register("/sw.js").catch(()=>{}));
if(conversations.length){currentId=conversations[0].id;messages=conversations[0].messages||[];renderMessages();$("welcome").hidden=messages.length>0;renderHistory();}
else newChat();
