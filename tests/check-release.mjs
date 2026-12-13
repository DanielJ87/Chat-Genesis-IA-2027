import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";

const server = fs.readFileSync(new URL("../server.js", import.meta.url), "utf8");
const html = fs.readFileSync(new URL("../index.html", import.meta.url), "utf8");
const pkg = JSON.parse(fs.readFileSync(new URL("../package.json", import.meta.url), "utf8"));

assert.equal(pkg.version, "15.2.1", "La versión del paquete debe ser 15.2.1");
for (const route of [
  'app.post("/api/files/read"',
  'app.post("/api/files/read-link"',
  'app.post("/api/files/edit"',
  'app.post("/api/media/image"',
  'app.post("/api/media/video"',
  'app.get("/api/media/tasks/:id"',
  'app.post("/api/chat"'
]) assert.ok(server.includes(route), `Falta la ruta ${route}`);

for (const symbol of [
  "extractUploadedFile", "fetchPublicPage", "validatePublicUrl",
  "runwayRequest", "mediaPrompt", "checkMediaLimit", "runProvider"
]) assert.ok(server.includes(symbol), `Falta la función ${symbol}`);

for (const endpoint of ["/api/files/read", "/api/files/read-link", "/api/files/edit"]) {
  assert.ok(html.includes(endpoint), `La interfaz no llama a ${endpoint}`);
}
for (const id of [
  "documentFile", "documentUrl", "documentContent", "documentInstruction",
  "readDocument", "readDocumentLink", "editDocument", "downloadDocument",
  "provider", "messages", "form", "micButton", "saveMemory"
]) assert.ok(html.includes(`id="${id}"`), `Falta el elemento de interfaz ${id}`);

const inlineScripts = [...html.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/gi)]
  .map(match => match[1]).filter(source => source.trim());
assert.ok(inlineScripts.length > 0, "No se encontró el JavaScript de la interfaz");
for (const [index, source] of inlineScripts.entries()) {
  new vm.Script(source, { filename: `index-inline-${index + 1}.js` });
}

console.log("GENESIS IA 15.2.1: verificaciones estáticas correctas.");

// ZIP artifact includes index.html, server.js and package.json.
