# Migración Supabase → Cloudflare

Fecha: **2026-12-05**. Proyecto independiente `fitness-coach`; no se modificaron los recursos de ropa ni suplementación.

## Fuente y destino

- Supabase: `jhon-fitness-coach`, referencia `qmfynjbslwvqxntwdyou`, organización JulianGiraldo97. Estaba pausado; se reactivó para exportar y se conserva como respaldo.
- Cloudflare: cuenta `1675a397cdf43e62ef539f119345bd67`.
- Production: Worker `fitness-coach-api-production`, D1 `fitness-coach-production` (`17c5168b-9473-4f7c-bfaa-f94ed787af05`) y R2 `fitness-coach-private-production`.
- Staging: Worker `fitness-coach-api-staging`, D1 `fitness-coach-staging` (`82443383-cd60-45e5-a243-9acae3588c4d`) y R2 `fitness-coach-private-staging`.

El inventario real de la fuente contenía **1 usuario, 1 perfil y 1 registro de configuración**. Las otras 18 tablas de la aplicación y Storage estaban vacíos. No había contraseñas establecidas. No se crearon asesorados de demostración en Production.

## Procedimiento ejecutado

1. Se guardó el entorno anterior en `migration-private/source.env`, con permisos `600`. Los secretos antiguos adicionales se mantienen en `source-provision.env`.
2. Se exportaron usuarios, hashes cuando existen y las 20 tablas en una consulta de snapshot consistente. La exportación no escribe en la fuente.
3. Se generó `snapshot.json`, más un manifiesto SHA-256 y el inventario de objetos. Estos archivos están excluidos de Git.
4. Se prepararon el esquema D1, integridad de registros, permisos de Worker, Better Auth y almacenamiento privado. Se probaron localmente con workerd y en staging.
5. Se aplicó `backend/migrations/0001_initial.sql` en Production y se importó la copia a la base nueva, manteniendo identificadores y valores. Los triggers de eventos no generan datos derivados ficticios durante la importación.
6. Se verificaron los conteos y los fingerprints canónicos de contenido de las **20 tablas**, más la identidad y credenciales. El informe privado está en `migration-private/verification.json`. El SHA-256 del snapshot fuente es `46a49706d758a5267c517541f9f3d9424b3eefab269a8f6bdcafd47599b154d6`.
7. Se cambió `.env.local` a la URL y clave de Production. Se retiraron del entorno activo y del runtime las dependencias de Supabase.
8. Se emitió un enlace nuevo para Julian mediante el bootstrap de Cloudflare. Los enlaces y sesiones Supabase no se reutilizan.
9. Se deshabilitó `MIGRATION_ENABLED` en Production. La API de importación queda inaccesible incluso con sus credenciales. El bootstrap de mantenimiento usa la CLI autenticada y no necesita reabrirla.

Se probaron invitaciones, contraseñas, roles, aislamiento, campos de revisión, planes e historial, pagos manuales, archivos R2, reservas IA y eventos. El recorrido web conectado a staging comprobó también cookies HttpOnly y la eliminación de la cuenta Auth al eliminar un asesorado. Se eliminaron las cuentas temporales. Los 34 E2E de interfaz usan fixtures separados.

## Repetir o auditar una importación

`npm run migration:export` lee el entorno de la fuente guardado, consulta la Management API con credenciales del operador y escribe solo archivos privados. El importador acepta una base nueva; no sobrescribe usuarios o datos existentes. La repetición del mismo snapshot es idempotente. Cada objeto se valida por SHA-256 antes de copiarlo. Los conteos y fingerprints se verifican antes de conectar el frontend.

El destino se selecciona explícitamente en el archivo privado `migration-private/target.json`, con `url` y `environment`. Production y staging tienen claves separadas. Para habilitar una importación controlada hay que desplegar deliberadamente ese entorno con `FITNESS_MIGRATION_ENABLED=true` y disponer de `MIGRATION_KEY`, además de la clave del backend. Deshabilítala de nuevo al terminar.

El importador inicial está acotado a un snapshot JSON de 4 MB y conserva archivos de hasta 3 MB por objeto. Para un traslado futuro mayor, preparar lotes o una importación D1 administrativa, probarla en staging y volver a verificar contenido completo. No ampliar límites ni truncar datos silenciosamente.

## Rollback

No se eliminó la base Supabase ni se ejecutaron operaciones de reset en la fuente. La aplicación anterior está disponible en el historial Git (`bed0a6f` como punto de partida); `migration/supabase` conserva su SQL y sus plantillas. El archivo privado `source.env` permite reconstruir su conexión. Las herramientas JavaScript archivadas dependen del SDK anterior y no son comandos de la nueva aplicación.

Para volver a esa implementación, preparar un checkout separado, conservar las correcciones de seguridad de Next.js, restaurar el entorno antiguo y validar el acceso antes de cambiar tráfico. Si Supabase está pausado, reactivarlo primero. No reemplazar los archivos de un entorno que ya esté atendiendo usuarios sin una ventana de mantenimiento.

**Después de nuevas escrituras en Cloudflare, restaurar el snapshot antiguo perdería esos cambios.** Antes de cualquier rollback hay que exportar y conciliar usuarios, credenciales, registros y archivos nuevos. La copia original sirve para auditar el corte, no como una sincronización continua entre proveedores.

No se contrató un nuevo plan. Los recursos nuevos se agregaron a la cuenta existente; el consumo queda sujeto a las cuotas y precios de esa cuenta. El correo de recuperación y AI Gateway continúan requiriendo configuración de sus proveedores.
