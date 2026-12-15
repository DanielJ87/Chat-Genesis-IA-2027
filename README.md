CHAT GENESIS IA 2.1 — base integrada
Proyecto con cliente React/Vite + Capacitor, API Express y base de datos PostgreSQL mediante Prisma. Incluye el cableado de interfaz/API para autenticación, conversaciones, memoria explícita, voz del dispositivo, análisis de fotografías, lectura de PDF/TXT/MD/CSV, búsqueda web, generación de imágenes y creación de checkout.
Qué queda conectado en esta base
Cliente web/móvil configurado para llamar a la API mediante VITE_API_URL.
API con rutas autenticadas y persistencia de usuarios, conversaciones, mensajes y memorias.
Esquema Prisma para PostgreSQL y prueba de disponibilidad /ready.
Configuración inicial de despliegue en Render (render.yaml) para API, web y PostgreSQL.
Prueba gratuita de 7 días configurada como valor inicial.
Qué NO queda activo hasta añadir credenciales
Los proveedores externos no se pueden autenticar sin cuentas y claves privadas. Para activar chat y análisis de fotos se necesita GEMINI_API_KEY; para imágenes OPENAI_API_KEY; para búsqueda TAVILY_API_KEY; para pagos MERCADOPAGO_ACCESS_TOKEN. Las claves deben guardarse en Environment del servidor, nunca en el APK ni en el repositorio.
La voz usa las funciones de voz del navegador/WebView y depende de la compatibilidad del Android y sus permisos. No es todavía voz conversacional en tiempo real.
Despliegue en Render
Subir esta carpeta completa a un repositorio GitHub propio.
En Render, usar New + → Blueprint y seleccionar ese repositorio. Render leerá render.yaml y propondrá API, web y PostgreSQL.
Esperar a que se creen los servicios. Abrir la API y comprobar /health y /ready.
En Environment del servicio API, añadir las claves de proveedores cuando se decida activar cada módulo. Configurar CLIENT_ORIGIN con el dominio real del frontend para producción.
Revisar los registros de despliegue y probar registro, inicio de sesión y creación de conversaciones.
Desarrollo local
Requisitos: Node.js 20+ y PostgreSQL.
Servidor:
Copiar server/.env.example a server/.env y completar DATABASE_URL y JWT_SECRET.
En server: npm install, npx prisma generate, npx prisma db push, npm start.
Cliente:
Crear client/.env con VITE_API_URL=http://localhost:3000.
En client: npm install, npm run build.
Android
Ver docs/ANDROID.md. El APK final debe apuntar a la URL HTTPS de la API desplegada; no debe usar localhost.
Pendientes antes de producción y cobros reales
Añadir webhook de Mercado Pago con validación criptográfica y activación de suscripciones desde notificaciones verificadas.
Definir precios, moneda, impuestos, cancelaciones, reembolsos y términos.
Añadir límites/cuotas por plan y controles antiabuso.
Probar migraciones, recuperación de contraseñas, privacidad, borrado/exportación de datos y seguridad.
Compilar y probar APK firmado en dispositivos Android reales.
Esta es una base integrada de desarrollo; no se presenta como aplicación certificada ni como servicio listo para cobrar usuarios.
