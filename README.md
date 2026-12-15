# CHAT GENESIS IA

Aplicación web de asistente IA con backend Node.js/Express y Google Gemini API.

## Requisitos
- Node.js 22 o superior.
- Una clave de Google Gemini API.

## Variables de entorno
- `GEMINI_API_KEY`: obligatoria para las funciones de IA.
- `GEMINI_MODEL`: modelo de chat (predeterminado: `gemini-3.5-flash-lite`).
- `GEMINI_IMAGE_MODEL`: modelo de imágenes (predeterminado: `gemini-3.1-flash-image`).
- `PORT`: puerto HTTP (Render lo proporciona automáticamente).

Nunca publiques la clave API en el repositorio ni en el código del navegador.

## Ejecutar
```bash
npm install
npm run check
npm start
```

## Rutas principales
- `GET /health`: estado del servidor.
- `GET /api/capabilities`: capacidades configuradas.
- `POST /api/chat`: conversación.
- `POST /api/search`: búsqueda web con Google Search grounding.
- `POST /api/analyze-file`: análisis de imágenes y PDF (máximo 12 MB).
- `POST /api/generate-image`: generación de imágenes.

## APK Android
El flujo de GitHub Actions prepara la carpeta web, crea el proyecto Android de Capacitor y genera un APK de depuración descargable como artefacto.
