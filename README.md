# Jhon Mejía · Fitness Coach

Landing pública y portales privados en español para Julian, Jhon y sus asesorados. La interfaz usa Next.js App Router, TypeScript, Tailwind y Base UI, con vinext para Cloudflare Workers. El backend usa **Cloudflare Workers, D1 y R2 privado**, con Better Auth para las sesiones.

## Entornos

| Entorno | API | Datos | Archivos |
|---|---|---|---|
| Production | [fitness-coach-api-production](https://fitness-coach-api-production.julian09426.workers.dev/health) | `fitness-coach-production` | `fitness-coach-private-production` |
| Staging | [fitness-coach-api-staging](https://fitness-coach-api-staging.julian09426.workers.dev/health) | `fitness-coach-staging` | `fitness-coach-private-staging` |
| Local | `http://127.0.0.1:8787` | simulación local de D1 | simulación local de R2 |

Estas URLs son la API, no la interfaz. Solo `/health` y las descargas con firma temporal se pueden usar sin credenciales. El resto requiere la clave del servidor y, salvo el acceso inicial, una sesión válida. Los identificadores verificados están en `backend/resources.json`; ambos buckets tienen `r2.dev` deshabilitado.

La interfaz de pruebas está en [Fitness Coach staging](https://fitness-coach-web-staging.julian09426.workers.dev). Para cambios locales, comprueba el entorno que indica `.env.local` antes de ejecutar acciones sobre datos.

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

Variables de la interfaz, configuradas por separado para desarrollo local, staging y producción:

| Variable | Uso |
|---|---|
| `NEXT_PUBLIC_APP_URL` | origen de la interfaz en desarrollo local. En Workers se configura con `FITNESS_APP_ORIGIN` al compilar |
| `CLOUDFLARE_BACKEND_URL` | API del entorno correspondiente |
| `CLOUDFLARE_BACKEND_KEY` | secreto servidor a servidor; debe coincidir con `BACKEND_API_KEY` del Worker |
| `FITNESS_PUBLIC_WHATSAPP` | número comercial aprobado de Jhon, con indicativo internacional. Se publica en la landing al compilar |

El origen y el teléfono de promoción son públicos. Las credenciales se configuran como secretos de cada Worker. La sesión se guarda en una cookie HttpOnly.

Secretos del Worker de API: `BACKEND_API_KEY`, `AUTH_SECRET`, `FILE_SIGNING_KEY`, `MIGRATION_KEY`, `EMAIL_API_KEY`, `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `GOOGLE_TOKEN_KEY` y `TEXTMEFLOW_API_KEY`. Los tres primeros deben mantenerse estables al desplegar; rotarlos puede invalidar conexiones, sesiones o enlaces. En local usa `backend/.dev.vars`. En remoto usa secretos de Cloudflare; para el alta inicial se pueden cargar desde un JSON privado mediante `--secrets-file`.

Configuración no secreta del Worker: `APP_ORIGIN`, `EMAIL_FROM` y `MIGRATION_ENABLED`. Los valores se definen en `backend/cloudflare.config.ts`. `APP_ORIGIN` se toma de `FITNESS_APP_ORIGIN` al compilar. La importación debe quedar deshabilitada en Production tras el traslado. Los secretos de staging y Production son distintos. `CLOUDFLARE_API_TOKEN` y el OAuth de Cloudflare corresponden a la CLI.

## Desplegar

La cuenta y recursos están identificados en `backend/resources.json`. Ningún despliegue crea recursos implícitos: se utiliza `--no-provision`.

```bash
npm run db:apply:staging
npm run backend:deploy:staging
npm run db:apply
npm run backend:deploy:production
```

Usa el mismo `FITNESS_APP_ORIGIN` para compilar ambos Workers del entorno. En desarrollo local usa `NEXT_PUBLIC_APP_URL`. Los recursos de staging y producción están separados.

Ejecuta `npm run web:build` para generar el Worker de interfaz y los assets de la landing. Para publicar el entorno correspondiente usa `npm run web:deploy:staging` o `npm run web:deploy:production`. Configura el secreto `CLOUDFLARE_BACKEND_KEY` en el Worker de interfaz con la clave de la API del mismo entorno. Antes de producción sigue las comprobaciones de [lanzamiento](docs/launch.md).

## Correo y autenticación

Better Auth administra contraseñas y sesiones en D1. El registro público no está expuesto. Las invitaciones y recuperaciones usan tokens aleatorios de un solo uso, guardados como SHA-256. Las sesiones viven siete días, se revocan al cerrar sesión y se comprueban contra D1. La cookie `fitness_session` es `HttpOnly`, `SameSite=Lax` y `Secure` cuando la interfaz usa HTTPS. Cambiar contraseña revoca las otras sesiones. Los roles se leen de la tabla de perfiles; ninguna metadata elegida por el usuario concede permisos.

Las invitaciones generan un enlace para compartir; no envían correo automáticamente. Para **Olvidé mi contraseña**, configura un remitente verificado y `EMAIL_API_KEY` de Resend en el Worker, más `EMAIL_FROM` al desplegar. El envío HTTP sale desde Cloudflare y no depende del SMTP de Supabase. Si falta proveedor, la aplicación indica que Jhon debe renovar el enlace. No se ha enviado correo durante la migración.

## Funcionalidades y datos

- **Julian:** acceso global, administración de entrenadores y configuración.
- **Jhon:** asesorados, plantillas y ejercicios, planes, revisiones y notas, mensajes, contenidos, cobros manuales, referidos y soporte.
- **Asesorado:** su día, rutinas y cargas, comidas, medidas y gráficos, fotos, revisión semanal, conversaciones, IA, academia, pagos y perfil.

D1 no dispone de las políticas RLS de PostgreSQL. La API valida identidad, estado, rol, propiedad, tablas, columnas y relaciones antes de ejecutar SQL parametrizado. Se mantienen restricciones y triggers para integridad, notificaciones, actividades programadas y comprobantes. Asignar un plan es una transacción D1: copia el contenido, cierra versiones solapadas y conserva los registros históricos. Los PDF de una plantilla se copian a archivos independientes del asesorado.

Los archivos viven en R2 privado. Los PDF admiten hasta **3 MB** y se validan por firma. Las fotos se convierten en el navegador a WebP de hasta **350 KiB** y 1600 px, y el Worker valida el formato. Cada ficha mensual admite una foto de frente, perfil y espalda. Las descargas requieren un enlace HMAC de hasta cinco minutos. Los comprobantes pasan el cobro a revisión; solo el entrenador puede aprobarlo y un cobro pagado no se reabre al adjuntar otro archivo.

La pantalla de mensajes usa **SSE autenticado** y suspende la conexión en pestañas ocultas. El asistente usa Gemma 4 en Workers AI y consulta fragmentos aprobados de los PDF vigentes del asesorado. D1 controla el cupo por persona y el cupo global de 150 consultas diarias.

En Agenda, Jhon publica turnos de 30 minutos y conecta su Google Calendar. El Worker reserva cada turno en D1 y confirma o actualiza el evento en Google. El Cron de producción procesa las citas pendientes y los avisos por TextMeFlow, con Resend como respaldo.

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
npm run web:build
npx playwright install chromium
npm run test:e2e
npm run build
```

`test:backend` crea un Worker temporal aislado con D1 y R2 locales, sin credenciales remotas ni datos de producción. Prueba activación, contraseñas, roles y aislamiento, campos protegidos, planes e historial, archivos firmados, pagos, IA y eventos; elimina el entorno al terminar. También se ejecutó la integración contra el Worker de **staging** y un recorrido Chromium de la interfaz conectada a staging. `test:live` repite esa integración remota y se niega a usar Production. `test:web:live` requiere una interfaz local conectada a staging.

`npm run test:e2e` usa fixtures aislados para interfaz y accesibilidad en escritorio y móvil. La ruta temporal se elimina al terminar. Las pruebas PostgreSQL comprueban el esquema archivado de la fuente.

Puedes recorrer los portales de admin y asesorado con sesiones y persistencia locales.

```bash
npm ci
npx playwright install chromium
npm run test:e2e:roles
```

La suite compila Next.js, aplica las migraciones en un Worker D1/R2 desechable y crea cuentas sintéticas. Usa los puertos locales 3302 y 8877. El informe HTML en `playwright-report/roles` reúne capturas, trazas y mediciones. Ejecuta `npm run test:e2e:roles -- --grep @flujo` para los recorridos funcionales y `npm run test:e2e:roles -- --grep @auditoria` para la auditoría, que marca como fallos los problemas reproducidos. Consulta el [informe de QA](docs/qa-e2e-roles.md).

Next.js se actualizó a **16.5.0** al corregir los avisos críticos encontrados durante la migración. La auditoría de dependencias de producción no reporta vulnerabilidades. Quedan avisos transitivos en herramientas de desarrollo, que deben revisarse al actualizar la herramienta correspondiente.

Consulta [arquitectura](docs/architecture.md), [lanzamiento](docs/launch.md) y [recursos visuales](docs/image-prompts.md). Las capturas en `docs` corresponden a fixtures de diseño, no a asesorados reales.
