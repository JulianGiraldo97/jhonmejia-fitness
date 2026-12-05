# Jhon Mejía · Fitness Coach

Aplicación privada en español para Julian, Jhon y sus asesorados. Interfaz Next.js App Router, TypeScript, Tailwind y Base UI; backend **Cloudflare Workers + D1 + R2 privado**, con Better Auth para acceso y sesiones. La interfaz continúa siendo desplegable en Vercel con Node.js 24.

## Entornos

| Entorno | API | Datos | Archivos |
|---|---|---|---|
| Production | [fitness-coach-api-production](https://fitness-coach-api-production.julian09426.workers.dev/health) | `fitness-coach-production` | `fitness-coach-private-production` |
| Staging | [fitness-coach-api-staging](https://fitness-coach-api-staging.julian09426.workers.dev/health) | `fitness-coach-staging` | `fitness-coach-private-staging` |
| Local | `http://127.0.0.1:8787` | simulación local de D1 | simulación local de R2 |

Estas URLs son la API, no la interfaz. Solo `/health` y las descargas con firma temporal se pueden usar sin credenciales. El resto requiere la clave del servidor y, salvo el acceso inicial, una sesión válida. Los identificadores verificados están en `backend/resources.json`; ambos buckets tienen `r2.dev` deshabilitado.

La configuración local preparada conecta el frontend con Production. Abre [http://localhost:3300](http://localhost:3300). El frontend no se ha publicado en Vercel. El correo de recuperación y la IA necesitan sus proveedores configurados; las invitaciones compartidas funcionan sin correo.

## Migración desde Supabase

El backend de ejecución ya no usa Supabase ni su SDK. Se conservan el esquema y las herramientas originales en `migration/supabase`, como archivo de la implementación anterior. La copia privada exportada está en `migration-private`, excluida de Git y con permisos de lectura restringidos.

La fuente tenía **1 usuario (Julian), 1 perfil y la configuración global**. No había asesorados, planes, archivos ni contraseñas establecidas. La importación conserva identificadores, roles, campos y zona horaria; comprueba conteos y SHA-256 del contenido de cada tabla y de las identidades. Los archivos, cuando existen, se trasladan con su ruta y checksum. Las sesiones y enlaces anteriores deben renovarse.

Consulta [el procedimiento y rollback](docs/migration-cloudflare.md). No se eliminó el proyecto Supabase original. Los estados vacíos de la aplicación usan los datos reales y nunca se sustituyen por datos de demostración tras un fallo.

## Acceso de Julian

El único bootstrap permitido corresponde a **julian09426@gmail.com**. El enlace privado de activación está en `.env.bootstrap.local`; ábrelo para elegir contraseña. Es de un solo uso y caduca en una hora. No se fijó una contraseña ni se envió un correo.

Para renovarlo, con la cuenta de Cloudflare autenticada:

```bash
npm run admin:bootstrap
```

El script usa Cloudflare CLI para emitir el enlace, no necesita habilitar la API de importación. Para staging añade `-- --staging`; para desarrollo local, `-- --local`. El enlace nunca se imprime. Entra después en `/superadmin`, abre **Administradores → Invitar entrenador** y comparte con Jhon su invitación. Jhon podrá invitar a sus asesorados desde `/admin`.

## Desarrollo local aislado

Usa **Node.js 24.22 o posterior dentro de 24.x**. Las versiones están fijadas y el lockfile incluye el workspace `backend`. Cloudflare CLI y el plugin Vite están fijados a las versiones oficiales disponibles de su nueva configuración programática.

En un checkout nuevo, sin archivos de entorno existentes:

```bash
npm ci
npm run setup:local
npm run db:apply:local
npm run backend:dev
```

En otra terminal del mismo proyecto:

```bash
npm run admin:bootstrap -- --local
npm run dev -- -p 3300
```

`setup:local` genera secretos independientes con permisos `600`; se niega a sobrescribir un entorno existente. Si ya tienes `.env.local` conectado a Production, conserva una copia privada y elige deliberadamente otro entorno antes de ejecutar este flujo. Los bindings de desarrollo tienen `remote: false`: el Worker local no accede a las bases ni buckets remotos.

El entorno local se guarda en `backend/.cloudflare/state`. No uses comandos de reset sobre recursos remotos para preparar pruebas.

## Variables y secretos

Variables del frontend Next.js, configuradas por separado en Development, Preview y Production:

| Variable | Uso |
|---|---|
| `NEXT_PUBLIC_APP_URL` | origen de la interfaz; HTTPS en Vercel |
| `CLOUDFLARE_BACKEND_URL` | API del entorno correspondiente |
| `CLOUDFLARE_BACKEND_KEY` | secreto servidor a servidor; debe coincidir con `BACKEND_API_KEY` del Worker |
| `AI_GATEWAY_MODEL` | inicialmente `openai/gpt-5.4-mini` |
| `AI_GATEWAY_API_KEY` | clave del Gateway local o del entorno; Vercel puede usar OIDC |

Solo `NEXT_PUBLIC_APP_URL` es pública. Nunca añadas `NEXT_PUBLIC_` a una clave. Ni la sesión ni la clave del backend se guardan en `localStorage`.

Secretos exclusivos del Worker: `BACKEND_API_KEY`, `AUTH_SECRET`, `FILE_SIGNING_KEY`, `MIGRATION_KEY` y, cuando se conecte correo, `EMAIL_API_KEY`. Los tres primeros deben mantenerse estables al desplegar; rotarlos puede invalidar conexiones, sesiones o enlaces. En local usa `backend/.dev.vars`. En remoto usa secretos de Cloudflare; para el alta inicial se pueden cargar desde un JSON privado mediante `--secrets-file`.

Configuración no secreta del Worker: `APP_ORIGIN`, `EMAIL_FROM` y `MIGRATION_ENABLED`. Los valores se definen en `backend/cloudflare.config.ts`. `APP_ORIGIN` se toma de `FITNESS_APP_ORIGIN` al compilar. La importación debe quedar deshabilitada en Production tras el traslado. Los secretos de staging y Production son distintos. `CLOUDFLARE_API_TOKEN`/OAuth solo se usan en la CLI, nunca en Vercel ni en el navegador.

## Desplegar

La cuenta y recursos están identificados en `backend/resources.json`. Ningún despliegue crea recursos implícitos: se utiliza `--no-provision`.

```bash
npm run db:apply:staging
npm run backend:deploy:staging
npm run db:apply
npm run backend:deploy:production
```

Para una interfaz con dominio público, define `FITNESS_APP_ORIGIN=https://tu-dominio` al desplegar el Worker del entorno y el mismo origen en `NEXT_PUBLIC_APP_URL` de Next.js. No conectes un Preview con Production. No cambies recursos de otros proyectos de la cuenta.

En Vercel importa la raíz de `fitness-coach`, instala con `npm ci`, selecciona **Node.js 24.x** y compila con `npm run build`. La salida es la habitual de Next.js. Configura URL y clave de staging para Preview, y las de Production para el entorno final. Cloudflare autentica cada operación; el frontend funciona como servidor intermediario y no entrega las claves al cliente.

## Correo y autenticación

Better Auth administra contraseñas y sesiones en D1. El registro público no está expuesto. Las invitaciones y recuperaciones usan tokens aleatorios de un solo uso, guardados como SHA-256. Las sesiones viven siete días, se revocan al cerrar sesión y se comprueban contra D1. La cookie `fitness_session` es `HttpOnly`, `SameSite=Lax` y `Secure` cuando la interfaz usa HTTPS. Cambiar contraseña revoca las otras sesiones. Los roles se leen de la tabla de perfiles; ninguna metadata elegida por el usuario concede permisos.

Las invitaciones generan un enlace para compartir; no envían correo automáticamente. Para **Olvidé mi contraseña**, configura un remitente verificado y `EMAIL_API_KEY` de Resend en el Worker, más `EMAIL_FROM` al desplegar. El envío HTTP sale desde Cloudflare y no depende del SMTP de Supabase. Si falta proveedor, la aplicación indica que Jhon debe renovar el enlace. No se ha enviado correo durante la migración.

## Funcionalidades y datos

- **Julian:** acceso global, administración de entrenadores y configuración.
- **Jhon:** asesorados, plantillas y ejercicios, planes, revisiones y notas, mensajes, contenidos, cobros manuales, referidos y soporte.
- **Asesorado:** su día, rutinas y cargas, comidas, medidas y gráficos, fotos, revisión semanal, conversaciones, IA, academia, pagos y perfil.

D1 no dispone de las políticas RLS de PostgreSQL. La API valida identidad, estado, rol, propiedad, tablas, columnas y relaciones antes de ejecutar SQL parametrizado. Se mantienen restricciones y triggers para integridad, notificaciones, actividades programadas y comprobantes. Asignar un plan es una transacción D1: copia el contenido, cierra versiones solapadas y conserva los registros históricos. Los PDF de una plantilla se copian a archivos independientes del asesorado.

Los archivos R2 son privados y admiten hasta **3 MB**. Las fotos se validan en el servidor Next.js, se convierten a WebP, se limitan a 2200 px y pierden EXIF. Los PDF se validan por firma. Las descargas requieren un enlace HMAC de hasta cinco minutos. Los comprobantes pasan el cobro a revisión; solo el entrenador puede aprobarlo y un cobro pagado no se reabre al adjuntar otro archivo.

El chat y las notificaciones usan **SSE autenticado**, con revisión del contador de cambios cada tres segundos, reconexión y suspensión en pestañas ocultas. El historial permanece en D1. El Asistente IA sigue usando AI SDK y Vercel AI Gateway desde su endpoint Next.js; su contexto, historial y límites viven en D1 y están limitados al asesorado. No modifica planes.

Valores: español, COP, kg y cm; zona horaria editable. Los nuevos perfiles usan `America/Bogota`; los migrados conservan su elección anterior.

## Pruebas

```bash
npm run backend:types
npm run typecheck
npm run backend:typecheck
npm run lint
npm test
npm run test:backend
npm run backend:build
npx playwright install chromium
npm run test:e2e
npm run build
```

`test:backend` crea un Worker temporal aislado con D1 y R2 locales, sin credenciales remotas ni datos de producción. Prueba activación, contraseñas, roles y aislamiento, campos protegidos, planes e historial, archivos firmados, pagos, IA y eventos; elimina el entorno al terminar. También se ejecutó la integración contra el Worker de **staging** y un recorrido Chromium de la interfaz conectada a staging. `test:live` repite esa integración remota y se niega a usar Production. `test:web:live` requiere una interfaz local conectada a staging.

Los 34 recorridos E2E de escritorio y móvil usan fixtures aislados para interfaz y accesibilidad. Las pruebas PostgreSQL restantes comprueban el esquema archivado de la fuente; no sustituyen la integración del backend nuevo. La ruta temporal E2E se elimina al terminar y no existe en el build de Production.

Next.js se actualizó a **16.5.0** al corregir los avisos críticos encontrados durante la migración. La auditoría de dependencias de producción no reporta vulnerabilidades. Quedan avisos transitivos en herramientas de desarrollo, que deben revisarse al actualizar la herramienta correspondiente.

Consulta [arquitectura](docs/architecture.md), [lanzamiento](docs/launch.md) y [recursos visuales](docs/image-prompts.md). Las capturas en `docs` corresponden a fixtures de diseño, no a asesorados reales.
