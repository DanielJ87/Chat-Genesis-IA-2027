export class ZuriV15Evolution {
  constructor({ baseUrl = ".", onProposal, onEvent } = {}) {
    this.baseUrl = baseUrl.replace(/\/$/, "");
    this.onProposal = onProposal || (() => {});
    this.onEvent = onEvent || (() => {});
    this.activeProposal = null;
  }

  emitEvent(kind, text, payload = null) {
    const ev = {
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      kind,
      text,
      payload,
      time: new Date().toISOString()
    };
    this.onEvent(ev);
    return ev;
  }

  async requestDiagnosis({ targetFile, issue, context = "", modelTier = "pro" }) {
    this.emitEvent("diagnose", `Diagnosticando '${targetFile}'...`);
    const res = await fetch(`${this.baseUrl}/api/repair/diagnose`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ targetFile, issue, context, modelTier })
    });
    const data = await res.json();
    if (!res.ok) {
      this.emitEvent("error", data.error || "Fallo el diagnostico");
      throw new Error(data.error || "Error al diagnosticar.");
    }
    this.activeProposal = data;
    this.emitEvent("permission", data.permissionPrompt, data.diff);
    this.onProposal(data);
    return data;
  }

  async setPermission({ granted, patchId = null }) {
    const id = patchId || this.activeProposal?.patchId;
    if (!id) throw new Error("No hay propuesta pendiente.");
    const res = await fetch(`${this.baseUrl}/api/repair/permission`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ patchId: id, granted: Boolean(granted) })
    });
    const data = await res.json();
    this.activeProposal = null;
    if (!res.ok) {
      this.emitEvent("error", data.error || "No se pudo aplicar el permiso");
      throw new Error(data.error || "Error al resolver permiso.");
    }
    this.emitEvent(granted ? "applied" : "denied", data.message, data);
    return data;
  }

  async restore({ targetFile, backupFile }) {
    const res = await fetch(`${this.baseUrl}/api/repair/restore`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ targetFile, backupFile })
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || "No se pudo restaurar.");
    this.emitEvent("restored", data.message, data);
    return data;
  }
  }
