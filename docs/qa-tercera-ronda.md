# Tercera ronda de QA de Jhon Mejía Fitness

**6 de diciembre de 2026 · revisión `b49753f`.**

## Regresión

Los **63 casos aplicables** de la suite por roles pasaron, incluidos los siete hallazgos de la segunda ronda. Playwright omitió otros cinco casos por tamaño de pantalla. Pasaron los **44 casos** de interfaz con datos simulados, los **28 casos** de Vitest y la comprobación de tipos del backend. La compilación de la interfaz para Cloudflare también terminó correctamente. [Informe de la segunda ronda](qa-seguimiento.md)

## Casos límite

Las **14 ejecuciones exploratorias** reprodujeron siete hallazgos en Chromium de escritorio a 1440 px y móvil emulado a 390 px. La revisión de las capturas móviles identificó además el recorte de fecha de QA-27. Se usaron datos sintéticos en un Worker local con D1 y R2. La prueba de reservas usó el doble local de Google Calendar.

| ID | Rol afectado | Categoría | Descripción del problema | Pasos para reproducirlo | Severidad | Recomendación |
| --- | --- | --- | --- | --- | --- | --- |
| QA-20 | ambos | funcionalidad | Tras aprobar un pago, el asesorado aún puede eliminar el comprobante que subió. El cobro permanece **Pagado** y el entrenador pierde el adjunto del historial. | Crea un cobro, sube un comprobante como asesorado y confírmalo como admin. En **Mis pagos**, pulsa **Eliminar** sobre el archivo. Recarga **Pagos** como admin. | alta | Conserva el comprobante aprobado como parte del historial. Gestiona cualquier rectificación con un registro nuevo y el motivo del cambio. |
| QA-21 | admin | UX/UI | **Copiar este día a todos** reemplaza ejercicios ya editados en otros días sin advertencia ni opción de deshacer. | En **Diseñar entrenamiento**, pon Sentadilla el lunes y Press de banca el martes. Vuelve al lunes, copia a todos y revisa el martes. | media | Indica qué días se sobrescribirán y pide confirmación, con una opción para copiar solo a días vacíos. |
| QA-22 | ambos | UX/UI | Una revisión copia el PDF, pero el texto que ya se había publicado deja de aparecer en el portal del asesorado. La confirmación de la revisión no indica que deba publicarse otra vez. | En un plan sin ejercicios estructurados, sube un PDF, usa **Leer el PDF** y **Publicar para el chat**. Confirma que aparece el texto como asesorado. Cambia el título del plan en una nueva versión y vuelve a abrirlo. | media | Conserva la publicación cuando el PDF sea idéntico o avisa en la confirmación y ofrece una acción para publicar el texto de la nueva versión. |
| QA-23 | asesorado | UX/UI | Cuando otra persona reserva el turno que el usuario tenía seleccionado, Agenda rechaza la reserva correctamente y deja ese turno seleccionado. Se recupera al pulsar **Actualizar horarios**. | Abre el mismo turno en dos cuentas del entrenador. Confírmalo en la primera e intenta reservarlo en la segunda sin actualizar la lista. | media | Actualiza la lista al rechazar el turno, limpia la selección inválida y enfoca las alternativas disponibles. |
| QA-24 | asesorado | UX/UI | Iniciar sesión con una asesoría pausada y credenciales válidas muestra «Correo o contraseña incorrectos». El mismo acceso vuelve a funcionar al reactivar la asesoría. | Comprueba el acceso, pausa al asesorado desde su ficha e intenta entrar con las mismas credenciales desde un contexto nuevo. | media | Tras validar las credenciales, explica que el acceso está pausado e indica cómo contactar al entrenador. |
| QA-25 | asesorado | funcionalidad | Una revisión efectiva el mismo día puede reducir el cumplimiento semanal aunque el registro completado siga en **Mi progreso**. Al cambiar solo el título, el contador pasó de **1 de 2** a **0 de 2**. | Completa el entrenamiento de hoy. Como admin, modifica solo el título con **Actualizar plan** y selecciona hoy como inicio. Recarga **Inicio** y compara con el historial en **Mi progreso**. | media | Conserva el crédito de la sesión al revisar el plan. Si la revisión cambia la rutina de un día ya completado, permite programarla para una fecha posterior. |
| QA-26 | ambos | funcionalidad | Un código de referido correcto con espacios alrededor genera la invitación sin atribuir el referido ni advertirlo. El mismo código sin espacios sí aparece en el historial. | Copia un código del portal del asesorado. Crea dos invitaciones, una con el código exacto y otra con espacios antes y después. Revisa el historial del referente. | media | Elimina los espacios exteriores y valida el código antes de crear la invitación. Confirma la atribución en el resultado. |
| QA-27 | asesorado | UX/UI | A 390 px, el selector **Día** recorta el mes de las fechas largas. En la captura, «lunes, 7 de diciembre» se ve como «lunes, 7 de diciem». | Abre **Agenda → Ver horarios disponibles** en móvil. Selecciona una fecha con día de la semana y mes largos. Consulta la fecha con el selector cerrado. | baja | Coloca **Día** y **Hora** en filas separadas en pantallas estrechas o muestra una fecha abreviada completa. |

## Reproducción

Ejecuta desde la raíz de `fitness-coach` con Node.js 24 y Chromium de Playwright.

```bash
PLAYWRIGHT_HTML_OUTPUT_DIR=playwright-report/casos-limite \
  npm run test:e2e:roles -- --grep @tercera-ronda --reporter=list,html --output=test-results/casos-limite
```

El informe conserva capturas y trazas en `playwright-report/casos-limite`. Los casos fallan mientras la conducta descrita siga siendo reproducible. [Código de la tercera ronda](../tests/e2e-roles/casos-limite.spec.ts)
