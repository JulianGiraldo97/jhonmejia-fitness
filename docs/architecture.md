# Arquitectura del backend Cloudflare

La interfaz Next.js y sus acciones del servidor actúan como intermediario privado. Se pueden ejecutar en Vercel con Node.js 24. Las acciones validan la entrada y el rol; envían a Workers la clave del backend y el token de sesión obtenido de una cookie HttpOnly. El navegador nunca recibe la clave de la API, las credenciales de Cloudflare ni las de D1/R2.

## Servicios

| Responsabilidad | Implementación |
|---|---|
| API | Cloudflare Worker, `backend/src/index.ts` |
| Autenticación | Better Auth, tablas privadas `user`, `account`, `session`, `verification` en D1 |
| Datos de asesoría | 20 tablas D1, compatibles con el modelo existente |
| Permisos | predicados de propiedad y validación por operación en `policies.ts` y `database.ts` |
| Archivos | binding R2 privado; procesamiento de fotos en el servidor Next.js |
| Descarga | URL HMAC por ruta y caducidad, máximo cinco minutos |
| Chat/notificaciones | persistencia D1 y stream SSE autenticado, revisión de cambios cada tres segundos |
| IA | endpoint Next.js/AI SDK/Vercel AI Gateway; contexto, cuotas y persistencia D1 |
| Recuperación de contraseña | token privado de un uso y envío desde el Worker mediante proveedor HTTP configurable |

Se usan bindings de D1 y R2 dentro del Worker; la aplicación no hace llamadas administrativas REST de Cloudflare para leer o modificar registros normales.

## Autorización

D1 no implementa RLS de PostgreSQL. Cada solicitud identifica la sesión con Better Auth y consulta el rol/estado actual de su perfil; los permisos no dependen de claims editables ni de roles enviados en el cuerpo. Los clientes acceden únicamente a su asesoría activa. Los entrenadores acceden a los clientes que tienen asignados. El superadmin tiene acceso global a los datos de la aplicación.

La API de consultas admite únicamente las tablas del catálogo y columnas existentes. Identificadores y operadores están restringidos; los valores se envían como parámetros enlazados. Las tablas de credenciales, sesiones, tokens, contadores e importación no forman parte del catálogo público de consultas.

Los predicados se incorporan al SQL antes de paginar, leer, actualizar o eliminar. Las inserciones validan la relación con el asesorado y el contenido. No se permite cambiar el propietario de registros existentes. Las notas son exclusivas del personal; los campos de respuesta/revisión no los puede escribir el asesorado. La elevación de rol durante activación exige una invitación pendiente emitida por personal autorizado.

El modo de servicio del intermediario continúa teniendo una identidad y propiedad verificadas. Solo habilita operaciones concretas: aceptación de invitaciones, actualización controlada de perfiles y persistencia del resultado IA. La clave de servidor por sí sola no concede una identidad de asesorado o entrenador.

## Historial e integridad

La asignación de planes es un comando transaccional D1. Valida cliente, entrenador, plantilla, días y revisión, cierra los planes solapados y crea un snapshot nuevo. Un trigger impide editar el contenido de un snapshot. Los registros de actividad conservan su plan y se validan contra fechas efectivas, día y elementos programados. Los PDF se copian a rutas independientes; cambiar una plantilla no cambia los planes ya asignados.

Los comprobantes validan que el cobro pertenezca al mismo asesorado y que no esté pagado. El registro del archivo y el paso a revisión ocurren en la misma transacción SQLite. La aprobación o rechazo es manual. Los triggers generan las notificaciones a partir de la relación real entre asesorado y entrenador, sin permitir que el cliente elija destinatarios.

Las reservas IA usan un contador y un identificador de solicitud dentro de una transacción. Rechazan duplicados, concurrencia y exceso diario. El historial se limita a la conversación autorizada. Solo el servidor puede persistir una respuesta y ninguna herramienta del asistente cambia entrenamientos o alimentación.

## Sesiones, enlaces y archivos

La cookie `fitness_session` es HttpOnly y SameSite Lax, con Secure en HTTPS. La sesión se valida en D1; cerrar sesión la revoca. Cambiar contraseña revoca las demás sesiones. El Worker no expone el manejador genérico de Better Auth ni un endpoint de registro público. Las invitaciones se emiten mediante un comando de personal y almacenan solo SHA-256 del token aleatorio. Su consumo es atómico y de un solo uso.

Los buckets no tienen dominio público ni `r2.dev` habilitado. La creación de enlaces exige acceso tanto al prefijo como al registro de archivo. Se validan también las relaciones de plan/cobro. Las URLs firmadas permiten descarga temporal sin enviar cookies a R2. No se almacenan tokens en localStorage.

Las solicitudes JSON y archivos están acotados antes de cargarse en memoria. Los objetos se copian y descargan por streaming. Los logs son estructurados, no incluyen cuerpos o secretos y ocultan las query strings de enlaces firmados. Logs y traces están habilitados en la configuración.

## Separación de entornos

Production y staging tienen Worker, D1, R2 y secretos distintos. Los bindings locales especifican `remote: false`. El ejecutor de integración genera otra configuración temporal, con bases y buckets locales independientes, y la elimina al terminar. Los E2E de interfaz usan fixtures expresamente protegidos y no añaden un acceso alternativo a producción.

La importación inicial requiere, además de la clave del backend, una clave de migración independiente y `MIGRATION_ENABLED=true`. Solo acepta una base nueva y una repetición idéntica del mismo snapshot. Se comprueban conteos y SHA-256 de tablas, identidades y archivos. Este acceso queda deshabilitado en Production después del traslado. El bootstrap posterior usa la CLI autenticada de Cloudflare y está limitado al correo de Julian.

El esquema Supabase anterior se conserva bajo `migration/supabase`; no forma parte del backend ejecutado. El proceso de rollback se describe en `migration-cloudflare.md`.
