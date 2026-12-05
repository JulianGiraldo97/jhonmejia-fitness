# Lanzamiento

Backend Cloudflare desplegado en staging y Production, con D1 y R2 separados. La app local apunta al Worker de Production. El frontend aún no está publicado en Vercel. El bootstrap de Julian requiere que el usuario abra su enlace privado y elija contraseña.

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

## Antes de publicar la interfaz

1. Abrir el enlace privado de Julian, establecer contraseña e invitar a Jhon con su correo real.
2. Configurar el dominio/origen final tanto en `NEXT_PUBLIC_APP_URL` de Vercel como en `APP_ORIGIN` del Worker de ese entorno.
3. Cargar la URL y clave de staging en Preview y las de Production solo en Production. No poner secretos en variables `NEXT_PUBLIC_`.
4. Configurar `EMAIL_API_KEY` y un `EMAIL_FROM` verificado para recuperación; comprobar entrega y enlace con una cuenta de prueba autorizada. Las invitaciones compartidas no requieren email.
5. Conectar AI Gateway, probar una consulta real sobre un plan aprobado y un error del proveedor. La reserva e identidad ya se probaron sin consumir modelos.
6. Repetir el recorrido del frontend en su Preview y confirmar SSE, cargas de archivo y sesiones en HTTPS.
7. Comprobar que `MIGRATION_ENABLED=false` en Production y que ambos buckets siguen privados.
8. Revisar retención/backup de D1 y R2, cuotas y consumo de la cuenta compartida. No se contrató un nuevo plan durante la migración.

La auditoría de dependencias de producción está limpia. Next.js y su linter se fijaron a 16.5.0 para corregir los avisos críticos detectados. Los avisos transitivos restantes corresponden a herramientas de desarrollo; revisar las actualizaciones de sus paquetes al mantener la CLI y el linter.
