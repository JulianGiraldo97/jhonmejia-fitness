# Lanzamiento

Cloudflare aloja la interfaz y la API de staging con D1 y R2 separados de producción. El frontend de staging usa los recursos de staging. El bootstrap de Julian requiere activar su enlace privado y elegir contraseña.

## Comprobado durante la migración

- Esquema y restricciones aplicados a D1 local, staging y Production.
- Importación de la cuenta y configuración existentes, con conteos y fingerprints SHA-256 de las 20 tablas y de la identidad.
- Better Auth: invitación de un solo uso, activación, contraseña, login y revocación de sesión.
- Aislamiento entre asesorados, notas privadas, campos protegidos y bloqueo por rol.
- Copia de datos de plantilla, revisión efectiva de planes y persistencia de registros anteriores.
- Archivos R2 privados, enlaces firmados y rechazo de URLs manipuladas o caducadas.
- Comprobantes, revisión y confirmación manual de pagos; un pago confirmado no se reabre.
- Reserva IA, concurrencia e historial limitado al asesorado; no se consumió un modelo de pago.
- SSE entre cliente y entrenador y persistencia de mensajes.
- Recorrido Chromium sobre la interfaz conectada a staging: acciones de servidor, cookies HttpOnly, rutas de roles, alta y activación de asesorado y eliminación de perfil/credencial.
- 34 E2E de escritorio/móvil con fixtures, tipos, lint y build. Pruebas de lógica/API y del esquema archivado de la fuente.

Las cuentas y registros de integración se eliminan al terminar. Los tests remotos usan staging; el ejecutor rechaza Production. Los ejemplos visuales de `docs` usan fixtures, no datos de asesorados reales.

El recorrido remoto verificó la activación, los roles, la ficha mensual con foto WebP, la lectura y aprobación de un PDF y el alcance del chat con Gemma. El ejecutor aislado verificó agenda, reservas simultáneas y respaldo de recordatorios con proveedores simulados.

## Antes de publicar en producción

1. Activar la cuenta de Julian e invitar a Jhon. Aprobar un número comercial y compilar la landing con `FITNESS_PUBLIC_WHATSAPP` en formato internacional.
2. Configurar el mismo `FITNESS_APP_ORIGIN` HTTPS en la API y en la interfaz. Cargar la clave privada de la API en el secreto de la interfaz del mismo entorno.
3. En Google Cloud, habilitar Calendar API en el nivel Standard y registrar `https://<origen>/api/calendar/google/callback` como URI de redirección del cliente OAuth web. Configurar el consentimiento de producción y los secretos `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` y `GOOGLE_TOKEN_KEY` en la API. Jhon debe conectar su cuenta desde Agenda y definir sus horarios.
4. Vincular el número en TextMeFlow Free y cargar `TEXTMEFLOW_API_KEY`. Configurar `EMAIL_API_KEY` y `FITNESS_EMAIL_FROM` con un remitente verificado en Resend Free. Verificar los dos canales con un destinatario autorizado.
5. Revisar el uso de Workers Free, Workers AI y R2 de toda la cuenta. Reservar como máximo 1,9 GB en producción y 0,1 GB en staging mediante `FITNESS_R2_MAX_BYTES`. Usar `FITNESS_R2_EXISTING_BYTES` para contabilizar los objetos que ya estaban en el bucket antes del control de cupo y reducir el tope si hay menos margen.
6. Aplicar las migraciones aditivas en el entorno correspondiente, comprobar `MIGRATION_ENABLED=false` y publicar primero la API y luego la interfaz. Validar el acceso, el pico de CPU, los PDF, el asistente y el calendario en HTTPS.

Para conectar proveedores en staging usa `FITNESS_GOOGLE_ENABLED=true`, `FITNESS_WHATSAPP_ENABLED=true` y, para ejecutar el cron, `FITNESS_ENABLE_CRON=true` al desplegar la API. En el ejecutor aislado de integración, Google, TextMeFlow y Resend usan respuestas de prueba.
