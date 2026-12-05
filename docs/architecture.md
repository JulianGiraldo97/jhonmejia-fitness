# Arquitectura

La aplicación usa renderizado de servidor para cargar datos autorizados y componentes cliente para formularios, gráficos, temporizadores y chat. El navegador conserva la sesión mediante `@supabase/ssr`; `src/proxy.ts` renueva cookies y las operaciones vuelven a verificar el usuario con `getUser()`.

```mermaid
flowchart LR
  Usuario[Navegador] --> Next[Next.js en Vercel]
  Next --> Auth[Supabase Auth]
  Next --> DB[PostgreSQL y RLS]
  Next --> Storage[Storage privado]
  Usuario --> RT[Supabase Realtime con RLS]
  Next --> Gateway[Vercel AI Gateway]
  Gateway --> Modelo[Modelo configurable]
```

## Límites de autorización

- `profiles.role` procede de PostgreSQL, nunca de metadata o campos de formulario.
- `requireProfile` exige cuenta y asesoría activas; `requireStaff` restringe operaciones administrativas. Las acciones validan IDs y relaciones antes de usar funciones administrativas.
- RLS aplica el mismo aislamiento al acceso directo mediante Supabase: el asesorado ve sus registros; el entrenador, sus asesorados; el superadmin, todo.
- Las columnas de rol/estado, pagos, notas privadas y respuestas del entrenador tienen restricciones adicionales. Las funciones privilegiadas internas viven en el esquema `private`, con `search_path` fijo y permisos explícitos.
- La clave privilegiada solo se importa desde módulos `server-only`. La única clave visible en el navegador es la publishable key; RLS debe permanecer habilitado.
- La cuenta inicial se provisiona por script fuera de la aplicación. Las invitaciones nuevas empiezan con rol `client`; la activación usa una invitación escrita por una acción administrativa, sin confiar en el navegador.

## Entidades

| Área | Tablas |
|---|---|
| Identidad | profiles, invitations, clients |
| Biblioteca y planes | library_items, academy_assignments, plans |
| Registros e historial | activity_logs, measurements, files |
| Seguimiento | check_ins, coach_notes |
| Conversaciones | messages, ai_conversations, ai_messages |
| Academia | library_items, academy_progress |
| Operación | payments, referrals, support_tickets, notifications, app_settings |

Los registros guardan el ID de la versión de plan. `superseded_on` establece cuándo deja de aplicarse una versión, manteniendo su contenido, periodo original y logs. La asignación se serializa por cliente/tipo en PostgreSQL y crea un snapshot. Los PDF se copian a una ruta independiente; un fallo de copia se informa y permite adjuntarlos desde el plan sin perder la asignación.

Los eventos de mensajes, planes, revisiones, pagos y soporte generan notificaciones en triggers. El destinatario se deriva del asesorado y su entrenador, no de un ID enviado por el usuario. Mensajes y notificaciones se publican por Realtime. `read_at` es la única columna de mensaje que puede actualizar un destinatario.

## Archivos

El bucket `coach-private` es privado, con límite de 3 MB y tipos aprobados. Las rutas empiezan por el ID del asesorado, o por `library/ID` para recursos. Los metadatos pertenecen a un cliente o recurso, nunca a ambos. Los comprobantes deben pertenecer al mismo cliente que el cobro. El cambio a revisión se realiza dentro de la misma transacción que sus metadatos.

`/api/files/[id]` verifica sesión y RLS, genera una URL de cinco minutos y responde sin caché. Las imágenes se decodifican, optimizan y guardan sin EXIF. Los adjuntos tienen límite suficiente para respetar el cuerpo máximo de las funciones de Vercel. Los límites aparecen antes de subir el archivo.

## IA

`POST /api/chat` recibe una consulta de texto, verifica sesión/rol/origen/tamaño y deriva el cliente desde su usuario. Una reserva transaccional bloquea duplicados, limita concurrencia y aplica la cuota diaria. El contexto contiene planes efectivos, ejercicios asignados aprobados, contenidos publicados accesibles e historial reciente de esa conversación.

AI SDK devuelve streaming y el servidor consume el stream para persistir la respuesta incluso si el usuario navega a otra página. Un fallo marca la reserva como fallida. El modelo no recibe herramientas de escritura ni credenciales. Las consultas y respuestas se muestran como texto, sin ejecutar HTML del modelo. Consultar con Jhon prepara un mensaje que el usuario decide enviar al chat directo.

## Distribución del código

- `src/app/actions.ts`: validación y operaciones del servidor.
- `src/lib/auth.ts`, `src/lib/supabase`: sesión y clientes de Supabase.
- `src/lib/domain.ts`: reglas de fechas, planes, gráficos y cumplimiento.
- `src/lib/data.ts`: lectura paginada bajo RLS.
- `src/components`: interfaz adaptable, editores y módulos.
- `supabase/migrations`: esquema, índices, políticas, triggers y funciones.
- `scripts`: migraciones, bootstrap y pruebas del entorno real.
- `tests`: lógica, PostgreSQL, endpoint IA y navegador.

## Límites operativos

Sin credenciales, el login explica que la plataforma aún no está disponible. Las estadísticas no usan datos de prueba. No hay cobro automático, WhatsApp integrado, correos de invitación automáticos ni análisis automático de grasa corporal: los cobros/recompensas se revisan manualmente, las invitaciones se comparten y los valores corporales se registran por el usuario o entrenador, según el alcance acordado.
