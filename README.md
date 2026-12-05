# Jhon Mejía · Fitness Coach

Webapp privada en español para gestionar asesorías. Proyecto independiente con Next.js App Router, TypeScript, Tailwind, Base UI, Supabase Auth/PostgreSQL/Storage/Realtime y AI SDK mediante Vercel AI Gateway.

## Estado de la entrega

Los módulos están implementados y conectados mediante acciones del servidor y políticas RLS. El proyecto Supabase exclusivo **[jhon-fitness-coach](https://supabase.com/dashboard/project/qmfynjbslwvqxntwdyou)** está creado en **JulianGiraldo97**, plan Free, región `us-east-1`, con las tres migraciones aplicadas. La configuración local está conectada y Julian tiene el rol superadmin. No hay datos de demostración en producción; las cuentas temporales de integración se eliminan al terminar. **Siguen pendientes SMTP, AI Gateway y el despliegue en Vercel.**

La instancia local preparada usa [http://localhost:3300](http://localhost:3300). Su enlace inicial de activación está en `.env.bootstrap.local`: ábrelo para elegir la contraseña de Julian. Es de un solo uso y caduca en una hora; no se envió correo ni se fijó una contraseña. Para renovarlo, ejecuta `node scripts/manage.mjs bootstrap:link`. Las credenciales de la app y de la base están en `.env.local` y `.env.provision.local`, con permisos `600` y excluidas de Git. No compartas estos archivos ni los subas a Vercel completos.

Los datos de `tests/fixtures.ts` se usan únicamente en pruebas. El ejecutor E2E instala una ruta temporal protegida por `NODE_ENV=development` y la elimina al terminar. No sirve como acceso alternativo a la aplicación.

Diseño verificado con datos de prueba aislados: [panel de Jhon](docs/dashboard-desktop.png), [panel del asesorado](docs/client-desktop.png) y [vista móvil](docs/client-mobile.png).

## Desarrollo local

Requiere Node.js **24.x** y npm. Las dependencias están fijadas en `package.json` y `package-lock.json`.

```bash
cd /Users/juliangiraldo/Developer/Jhon/fitness-coach
nvm use
npm ci
cp .env.example .env.local
npm run dev
```

Abre [http://localhost:3000](http://localhost:3000). Configura las variables de `.env.local` antes de iniciar sesión. La app usa kg, cm y COP; cada usuario puede cambiar su zona horaria desde Mi perfil.

### Supabase dedicado

1. Crea un proyecto **exclusivo de fitness coach** en la organización elegida. No utilices los proyectos de ropa o suplementación. Conserva la contraseña de la base de datos en tu gestor de contraseñas.
2. Copia Project URL, Publishable key y Secret key en `.env.local`. También se admiten las claves antiguas `anon` y `service_role` en las variables correspondientes.
3. Aplica, en orden, los SQL de `supabase/migrations` mediante Supabase CLI o SQL Editor. Para el CLI: `supabase link --project-ref TU_REF` y `supabase db push`. No ejecutes `db reset` en un proyecto con datos que quieras conservar.
4. Como alternativa al CLI, `npm run db:apply` utiliza Supabase Management API, con una transacción por migración y tabla de historial. Requiere `SUPABASE_PROJECT_REF` y un token personal `SUPABASE_ACCESS_TOKEN` en el shell. En macOS puede leer el token guardado por el CLI en Keychain. El token no se imprime ni se necesita en Vercel.
5. `node scripts/manage.mjs configure` puede obtener las claves del proyecto indicado y configurar registro privado y URLs locales. Este comando escribe `.env.local` con permisos privados y **solo debe ejecutarse sobre el proyecto dedicado**.
6. Revisa las políticas RLS, el bucket privado `coach-private` y la publicación Realtime de `messages` y `notifications`. Todo se crea con las migraciones.

Para desarrollo completamente local, con Docker y Supabase CLI disponibles: `supabase start`, `supabase db reset`; usa la URL y claves locales que devuelve el CLI. `supabase/config.toml` incluye Auth, Storage y las plantillas de correo. El buzón de pruebas está en [http://localhost:54324](http://localhost:54324).

### Bootstrap seguro de Julian

El único correo que puede recibir el rol inicial por el script es **julian09426@gmail.com**. El rol se establece desde un script administrativo; ninguna metadata de registro puede conceder privilegios.

Después de aplicar las migraciones y configurar las claves, ejecuta desde bash:

```bash
read -r -s -p 'Contraseña inicial de Julian (mínimo 12 caracteres): ' FITNESS_BOOTSTRAP_PASSWORD
printf '\n'
printf '%s' "$FITNESS_BOOTSTRAP_PASSWORD" | npm run admin:bootstrap
unset FITNESS_BOOTSTRAP_PASSWORD
```

La contraseña entra por stdin, sin argumentos de proceso, archivos ni salida de logs. Si la cuenta ya existe, el script conserva su contraseña y habilita su perfil como superadmin. No hay contraseña inicial fija. Entra como Julian en `/login`, abre **Administradores → Invitar entrenador**, e invita a Jhon a su correo real. Comparte el enlace de un solo uso por un canal privado. Jhon elige su contraseña al activarlo.

Como alternativa, `node scripts/manage.mjs bootstrap:link` crea o recupera únicamente esa cuenta y guarda un enlace de activación en `.env.bootstrap.local`, con permisos privados. No envía correo, no muestra tokens en logs y permite elegir la contraseña en `/activar`. Borra el archivo después de usar el enlace.

## Autenticación y correo

En Supabase **Authentication → URL Configuration** configura:

- **Site URL:** el origen exacto de producción, por ejemplo `https://fitness.tudominio.com`.
- **Redirect URLs:** `http://localhost:3000/auth/confirm`, la URL de Preview que uses y `https://fitness.tudominio.com/auth/confirm`.
- Desactiva el registro público (**Allow new users to sign up**). Las invitaciones se crean mediante la API administrativa desde acciones autorizadas.
- Contraseña mínima: 12 caracteres. Usa una caducidad breve para los enlaces de invitación/recuperación y límites de envío adecuados.

En **Authentication → Email Templates**, copia `supabase/templates/recovery.html` en Reset Password e `invite.html` en Invite User. El enlace de recuperación usa `.RedirectTo`, que la aplicación establece en `/auth/confirm?next=/activar`; el callback verifica `token_hash` y crea las cookies de sesión. También admite el intercambio PKCE con `code`. Los destinos externos se rechazan.

En **Authentication → SMTP Settings**, configura host, puerto, usuario, contraseña, remitente y nombre con tu proveedor; verifica el dominio y sus registros SPF/DKIM. Guarda las credenciales SMTP en Supabase. Envía un correo de recuperación de prueba al correo de Jhon antes del lanzamiento. El SMTP predeterminado de Supabase está limitado a destinatarios del equipo y no sirve para recuperación general de clientes en producción. [Documentación oficial de SMTP](https://supabase.com/docs/guides/auth/auth-smtp).

En Free con el proveedor de correo predeterminado, Supabase rechaza los cambios de plantillas. `configure` aplica primero las políticas de contraseña y registro privado, y deja las plantillas pendientes si falta SMTP propio. Vuelve a ejecutarlo después de conectar SMTP.

Las invitaciones de la app **generan un enlace para compartir**, sin enviar mensajes automáticamente. SMTP es necesario para «Olvidé mi contraseña». Jhon puede renovar un enlace desde la ficha del asesorado y Julian desde las invitaciones de entrenadores.

## Variables por entorno

| Variable | Development | Preview | Production |
|---|---|---|---|
| `NEXT_PUBLIC_APP_URL` | `http://localhost:3000` | origen fijo de Preview | dominio final HTTPS |
| `NEXT_PUBLIC_SUPABASE_URL` | proyecto local o desarrollo | proyecto de pruebas | proyecto de producción dedicado |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | pública del entorno | pública de pruebas | pública de producción |
| `SUPABASE_SECRET_KEY` | privada del entorno | privada de pruebas | privada de producción |
| `AI_GATEWAY_MODEL` | `openai/gpt-5.4-mini` | configurable | configurable |
| `AI_GATEWAY_API_KEY` | clave local | clave separada u OIDC | clave separada u OIDC |

`SUPABASE_PROJECT_REF` y `SUPABASE_ACCESS_TOKEN` solo se usan en scripts de administración. No los agregues a Vercel. Nunca publiques `SUPABASE_SECRET_KEY` con prefijo `NEXT_PUBLIC_`. Las variables públicas se incorporan al build: cambiar de proyecto exige reconstruir y desplegar.

Usa proyectos distintos para pruebas y producción. No conectes previews con datos reales de asesorados. Mantén una URL estable para Preview o actualiza `NEXT_PUBLIC_APP_URL` y la lista permitida de Auth antes de probar invitaciones. Evita permitir dominios ajenos mediante comodines amplios. [URLs de redirección](https://supabase.com/docs/guides/auth/redirect-urls).

## Desplegar en Vercel

Importa este directorio como proyecto Next.js independiente. Si lo subes dentro de un monorepo, establece **Root Directory** en `fitness-coach`.

- Node.js: **24.x** (también definido en `engines` y `.nvmrc`).
- Install: `npm ci`.
- Build: `npm run build`.
- Output: predeterminado de Next.js.
- Configura las variables anteriores por separado en Development, Preview y Production.
- Aplica las migraciones al proyecto correspondiente **antes** de usar ese despliegue.
- Habilita AI Gateway para el proyecto y usa una clave del Gateway o el token OIDC automático de Vercel. Nunca pongas la clave en el navegador. El endpoint IA devuelve un mensaje útil si no está conectado.

También puedes usar `vercel link`, `vercel env add NOMBRE preview`, `vercel env add NOMBRE production`, `vercel` y, tras validar Preview, `vercel --prod` con el CLI autenticado. No publiques secretos en comandos ni en el repositorio. Vercel y Supabase pueden generar costes según sus planes y el consumo de IA.

Los adjuntos admiten hasta **3 MB**, con margen para el límite de cuerpo de las funciones de Vercel. Las imágenes se validan, convierten a WebP, reducen a 2200 px y pierden EXIF. Los PDF se validan por firma y tipo. Las descargas usan enlaces privados de cinco minutos. [Límites de Vercel Functions](https://vercel.com/docs/functions/limitations).

## Uso

- **Julian:** `/superadmin`, invitaciones y gestión de entrenadores, configuración global, límite diario de IA y acceso global autorizado.
- **Jhon:** `/admin`, prioridades del día, asesorados, plantillas y biblioteca, planes, revisiones, notas privadas, mensajes, academia, pagos, referidos y soporte.
- **Asesorado:** `/app`, tareas del día, rutina y cargas, comidas, progreso y fotos, revisión semanal, mensajes, IA, contenidos, cobros, referidos, perfil y soporte.

Las plantillas generan copias independientes de los planes y sus PDF. Cada actualización crea una versión nueva con fecha efectiva y conserva los registros y documentos anteriores. En el plan, **Ver versiones anteriores** muestra el historial; el calendario permite consultar días anteriores.

Los pagos son manuales: Jhon crea el cobro, el cliente adjunta un comprobante, el estado cambia a revisión y Jhon confirma o rechaza. Un comprobante no puede reabrir un cobro pagado. Los códigos de referido se atribuyen al crear invitaciones; conversión y recompensas se aprueban manualmente. Precios, recompensas, contenidos y metodología se editan en los módulos correspondientes.

El **Asistente IA de Jhon** usa los planes efectivos, los ejercicios asignados y contenidos publicados que ese usuario puede ver. No tiene herramientas para cambiar planes. Guarda el historial para revisión de Jhon, limita la concurrencia y las consultas por día (UTC), maneja errores y permite enviar una duda preparada al chat directo. Los fallos también consumen una reserva para impedir reintentos ilimitados. El modelo se cambia con `AI_GATEWAY_MODEL`; Jhon edita su tono y metodología desde Configuración.

## Validación

Validado localmente con Node.js 24: **27 pruebas de lógica, API y PostgreSQL**, **34 recorridos E2E de escritorio y móvil**, lint, comprobación de tipos y build de producción. La comprobación HTTP del build confirma el acceso a `/login`, la redirección de `/app` al login, archivos privados sin sesión rechazados y ausencia de la ruta temporal E2E.

```bash
npm run lint
npm run typecheck
npm test
npm run test:integration
npx playwright install chromium
npm run test:e2e
npm run build
```

- **Lógica:** días únicos, fechas y zonas horarias, revisiones efectivas, cálculo de cumplimiento, redirecciones y proveedores de vídeo permitidos.
- **Integración PostgreSQL:** las migraciones completas se aplican a PostgreSQL mediante PGlite con roles y RLS reales. Se prueban aislamiento, escalamiento de privilegios, notas, mensajes, snapshots, academia, pagos/comprobantes, Storage y reservas de IA.
- **Navegador:** Chromium escritorio y móvil, acceso protegido, recuperación, filtros, invitaciones/editor, cargas y descanso, módulos, privacidad IA, ausencia de desbordamiento y axe.
- **Live opcional:** `FITNESS_LIVE_TESTS=1 npm run test:live` verifica Auth y Storage reales en un proyecto **de desarrollo** con credenciales. Crea cuentas temporales, prueba invitaciones de un uso, aislamiento y enlaces privados, y las elimina. No envía correos ni consume IA.

Las pruebas E2E locales usan datos sintéticos aislados para validar la interfaz; no equivalen a una prueba completa contra servicios remotos. También se ejecutó `test:live` contra el proyecto dedicado: Auth, aislamiento, notas y mensajes privados, **entrega Realtime**, archivos privados con enlaces firmados, reservas de IA e invitaciones de un solo uso pasaron. Un recorrido Chromium adicional contra el build conectado verificó callback de activación, elección de contraseña, sesión del servidor, login y bloqueo del área superadmin para un entrenador. Se eliminaron las cuentas y registros temporales. Julian ya tiene su rol remoto, pendiente de elegir contraseña. El envío SMTP, streaming con un modelo real y el despliegue siguen pendientes de validación. Consulta [la lista de lanzamiento](docs/launch.md), [arquitectura](docs/architecture.md) y [recursos visuales](docs/image-prompts.md).
