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

  const lastUserMessage = [...messages].reverse().find(item => item.role === "user");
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
      console.log(`GENESIS IA: Tavily encontró ${search.results} resultados.`);
    } catch (error) {
      webSearchStatus = {
        requested: true,
        used: false,
        results: 0,
        error: error.message
      };
      searchContext =
        "La búsqueda web fue solicitada, pero no pudo completarse: " +
        error.message +
        " No afirmes que consultaste internet ni inventes datos actuales.";
      console.error("GENESIS IA - Tavily:", error.message);
    }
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
