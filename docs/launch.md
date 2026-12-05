# Lanzamiento del entorno real

Supabase está conectado al proyecto exclusivo `qmfynjbslwvqxntwdyou` de JulianGiraldo97 (Free, `us-east-1`). Las tres migraciones están aplicadas, el bucket es privado y Julian tiene su cuenta superadmin pendiente de elegir contraseña mediante el enlace local. Se verificaron Auth, aislamiento RLS, entrega Realtime, archivos firmados e invitaciones de un uso con cuentas temporales, eliminadas después. SMTP, AI Gateway y Vercel siguen pendientes. Ejecutar los recorridos restantes sobre un Preview conectado al entorno de pruebas correspondiente.

La revisión remota no encontró problemas de seguridad en tablas/RLS. Queda un aviso de Auth: [protección contra contraseñas filtradas](https://supabase.com/docs/guides/auth/password-security#password-strength-and-leaked-password-protection) desactivada. Supabase rechazó activarla porque requiere Pro; se conservó Free sin contratar extras. Se exige contraseña de al menos 12 caracteres. Los únicos avisos de rendimiento restantes son índices todavía sin uso en esta base nueva.

1. Aplicar todas las migraciones y comprobar que todas las tablas públicas tienen RLS habilitado (`node scripts/manage.mjs check`). No exponer el esquema `private` en Data API.
2. Crear Julian con el bootstrap seguro, entrar y generar una invitación para Jhon. Verificar activación, contraseña, cierre de sesión y reutilización rechazada del enlace.
3. Crear dos asesorados de prueba. Abrir sesiones separadas: ninguno debe leer registros, fotos, archivos, pagos, mensajes ni IA del otro, incluso usando IDs conocidos. Ejecutar `FITNESS_LIVE_TESTS=1 npm run test:live` en desarrollo.
4. Crear una plantilla, adjuntar un PDF y asignarla. Editar la plantilla y comprobar que la copia y PDF del asesorado no cambian. Registrar una sesión, crear una revisión con fecha efectiva posterior y consultar el historial anterior.
5. Completar comidas, medidas, fotos por vista y una revisión semanal. Responder como Jhon; verificar notas privadas y notificaciones. Las fotos no deben abrirse con URLs públicas; los enlaces firmados deben caducar.
6. Mantener dos navegadores abiertos y enviar mensajes en ambas direcciones. Confirmar Realtime, historial después de recargar, no leídos y lectura.
7. Conectar AI Gateway y probar una consulta sobre el plan, una petición de modificarlo y una duda fuera de contexto. Revisar el historial como Jhon. Confirmar límite diario, solicitud simultánea rechazada, fallo de proveedor y reintento. Los planes deben conservarse sin modificaciones.
8. Publicar academia para todos y para un solo asesorado. Comprobar favoritos, vistos, borradores ocultos y PDFs privados.
9. Crear un cobro, adjuntar comprobante, rechazar y reenviar; confirmar después. Un cobro confirmado no debe volver a revisión al subir otro archivo. Probar referido atribuido al invitar y recompensa manual, y resolver un ticket de soporte.
10. Configurar SMTP y plantilla de recuperación; probar el correo y enlace desde otro dispositivo. Verificar remitente y SPF/DKIM. Las invitaciones copiadas no envían correo automáticamente.
11. Configurar dominios, URLs de Auth y variables separadas por entorno. Revisar cuotas, presupuesto de Gateway y backups del proyecto según el plan contratado. Publicar Production después de validar Preview.

Pruebas locales disponibles: `npm test` (reglas, PostgreSQL y errores de API IA) y `npm run test:e2e` (interfaz/recorridos y accesibilidad con fixtures aislados). No sustituyen los puntos de integración real anteriores.

Auditoría de dependencias durante la implementación: `npm audit --omit=dev` no reportó vulnerabilidades de producción. La auditoría completa señaló el aviso de `braces` transitivo en el linter de Next; no existía una versión corregida disponible. Volver a auditar al actualizar dependencias, sin degradar Next para silenciar el aviso.
