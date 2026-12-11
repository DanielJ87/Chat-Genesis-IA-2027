import fs from "fs";
import path from "path";
import crypto from "crypto";

export const SAFE_PROJECT_FILES = new Set([
  "index.html",
  "evolucion.js",
  "server.js",
  "package.json",
  "manifest.webmanifest",
  "service-worker.js",
  "capacitor.config.json",
  "modules/toolRunner.js",
  "prompts/zuriIdentity.js"
]);

export function createV5Engine(rootDir) {
  const backupDir = path.join(rootDir, ".zuri_v5_vault");
  const proposalsFile = path.join(backupDir, "proposals.json");
  const auditFile = path.join(backupDir, "audit.json");

  function ensureVault() {
    if (!fs.existsSync(backupDir)) fs.mkdirSync(backupDir, { recursive: true });
    if (!fs.existsSync(proposalsFile)) fs.writeFileSync(proposalsFile, "{}", "utf8");
    if (!fs.existsSync(auditFile)) fs.writeFileSync(auditFile, "[]", "utf8");
  }

  function readJson(filePath, fallback) {
    ensureVault();
    try {
      return JSON.parse(fs.readFileSync(filePath, "utf8"));
    } catch {
      return fallback;
    }
  }

  function writeJson(filePath, value) {
    ensureVault();
    fs.writeFileSync(filePath, JSON.stringify(value, null, 2), "utf8");
  }

  function logAudit(entry) {
    const entries = readJson(auditFile, []);
    entries.unshift({
      id: crypto.randomUUID(),
      at: new Date().toISOString(),
      ...entry
    });
    writeJson(auditFile, entries.slice(0, 150));
  }

  function inspectFile(relPath) {
    if (!SAFE_PROJECT_FILES.has(relPath)) {
      throw new Error(`Archivo '${relPath}' fuera del alcance seguro.`);
    }
    const fullPath = path.join(rootDir, relPath);
    if (!fs.existsSync(fullPath)) {
      throw new Error(`No existe '${relPath}'.`);
    }
    const content = fs.readFileSync(fullPath, "utf8");
    const lines = content.split("\n");
    return {
      file: relPath,
      lines: lines.length,
      bytes: Buffer.byteLength(content, "utf8"),
      content
    };
  }

  function buildDiff(beforeText, afterText) {
    const bLines = beforeText.split("\n");
    const aLines = afterText.split("\n");
    const total = Math.max(bLines.length, aLines.length);
    let added = 0;
    let removed = 0;
    let modified = 0;
    const sample = [];

    for (let i = 0; i < total; i++) {
      const b = bLines[i];
      const a = aLines[i];
      if (b === a) continue;
      if (b !== undefined && a !== undefined) {
        modified++;
        if (sample.length < 24) {
          sample.push(`L${i + 1} - ${b.slice(0, 120)}`);
          sample.push(`L${i + 1} + ${a.slice(0, 120)}`);
        }
      } else if (a !== undefined) {
        added++;
        if (sample.length < 24) sample.push(`L${i + 1} + ${a.slice(0, 120)}`);
      } else if (b !== undefined) {
        removed++;
        if (sample.length < 24) sample.push(`L${i + 1} - ${b.slice(0, 120)}`);
      }
    }

    return {
      linesBefore: bLines.length,
      linesAfter: aLines.length,
      added,
      removed,
      modified,
      preview: sample.join("\n") || "Sin cambios de linea detectados."
    };
  }

  function syncWebMirror(relPath, content) {
    const webMirrors = new Set(["index.html", "evolucion.js", "manifest.webmanifest", "service-worker.js"]);
    if (webMirrors.has(relPath)) {
      const wwwDir = path.join(rootDir, "www");
      if (fs.existsSync(wwwDir)) {
        fs.writeFileSync(path.join(wwwDir, relPath), content, "utf8");
      }
    }
  }

  function createRepairProposal({ targetFile, diagnosis, changeSummary, proposedContent }) {
    const current = inspectFile(targetFile);
    const diff = buildDiff(current.content, proposedContent);
    const patchId = crypto.randomUUID();
    const proposals = readJson(proposalsFile, {});

    proposals[patchId] = {
      id: patchId,
      targetFile,
      diagnosis,
      changeSummary,
      proposedContent,
      diff,
      status: "awaiting_permission",
      createdAt: new Date().toISOString()
    };
    writeJson(proposalsFile, proposals);
    logAudit({ action: "repair_proposed", patchId, targetFile, diagnosis });

    return {
      patchId,
      targetFile,
      diagnosis,
      changeSummary,
      diff,
      requiresPermission: true,
      permissionPrompt: `ZURI IA v5.0 solicita tu permiso para respaldar y aplicar esta reparacion en '${targetFile}'.`
    };
  }

  function decideRepair({ patchId, granted, appEnv }) {
    const proposals = readJson(proposalsFile, {});
    const patch = proposals[patchId];
    if (!patch) {
      throw new Error("No se encontro la propuesta solicitada.");
    }

    if (!granted) {
      patch.status = "denied";
      patch.resolvedAt = new Date().toISOString();
      writeJson(proposalsFile, proposals);
      logAudit({ action: "repair_denied", patchId, targetFile: patch.targetFile });
      return {
        applied: false,
        status: "denied",
        message: "Permiso denegado por el usuario. No se modifico ningun archivo."
      };
    }

    if (appEnv !== "development") {
      throw new Error("La escritura de archivos solo esta permitida con APP_ENV=development.");
    }

    ensureVault();
    const fullPath = path.join(rootDir, patch.targetFile);
    const stamp = new Date().toISOString().replace(/[:.]/g, "-");
    const backupName = `${patch.targetFile.replace(/[\/]/g, "_")}.${stamp}.bak`;
    fs.copyFileSync(fullPath, path.join(backupDir, backupName));
    fs.writeFileSync(fullPath, patch.proposedContent, "utf8");
    syncWebMirror(patch.targetFile, patch.proposedContent);

    patch.status = "applied";
    patch.backupFile = backupName;
    patch.appliedAt = new Date().toISOString();
    writeJson(proposalsFile, proposals);
    logAudit({ action: "repair_applied", patchId, targetFile: patch.targetFile, backupFile: backupName });

    return {
      applied: true,
      targetFile: patch.targetFile,
      backupFile: backupName,
      message: `Reparacion aplicada con permiso en '${patch.targetFile}'. Respaldo guardado como '${backupName}'.`
    };
  }

  function listBackups() {
    ensureVault();
    return fs.readdirSync(backupDir)
      .filter((f) => f.endsWith(".bak"))
      .sort()
      .reverse();
  }

  function restoreBackup({ targetFile, backupFile }) {
    if (!SAFE_PROJECT_FILES.has(targetFile)) {
      throw new Error("Archivo fuera del alcance permitido.");
    }
    const safeName = path.basename(backupFile);
    const src = path.join(backupDir, safeName);
    const dst = path.join(rootDir, targetFile);
    if (!fs.existsSync(src)) {
      throw new Error("No existe el respaldo indicado.");
    }
    const content = fs.readFileSync(src, "utf8");
    fs.writeFileSync(dst, content, "utf8");
    syncWebMirror(targetFile, content);
    logAudit({ action: "backup_restored", targetFile, backupFile: safeName });
    return {
      restored: true,
      targetFile,
      restoredFrom: safeName,
      message: `Archivo '${targetFile}' restaurado desde '${safeName}'.`
    };
  }

  return {
    inspectFile,
    createRepairProposal,
    decideRepair,
    listBackups,
    restoreBackup,
    getAudit: () => readJson(auditFile, [])
  };
        }
      
