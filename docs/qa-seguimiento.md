# Segunda ronda de QA de Jhon Mejía Fitness

**6 de diciembre de 2026 · revisión `4551813`.**

## Regresión de las correcciones

Se verificaron los 12 hallazgos del [informe anterior](qa-e2e-roles.md). La suite por roles aprobó sus 43 casos aplicables y omitió 5 por tamaño de pantalla. La suite de interfaz con datos simulados aprobó sus 44 casos. Vitest aprobó 28.

La primera visita a `/login` transfirió **135.728 bytes** en fuentes WOFF2, aproximadamente **133 KiB** frente a los **549 KiB** de la ronda anterior. Chromium registró el mismo total en escritorio y móvil, con una sola precarga de fuente.

## Pruebas exploratorias

Se ejecutaron 20 casos en Chromium de escritorio y móvil emulado. Pasaron los cuatro casos de soporte y de reserva, reprogramación y cancelación en Agenda. Las llamadas del proveedor de calendario usaron el doble local del Worker. Las otras 16 ejecuciones reprodujeron los siete hallazgos de la tabla.

| ID | Rol afectado | Categoría | Descripción del problema | Pasos para reproducirlo | Severidad | Recomendación |
| --- | --- | --- | --- | --- | --- | --- |
| QA-13 | asesorado | funcionalidad | Guardar una nota desde una pestaña abierta antes de registrar las series borra el peso y las repeticiones ya guardados. Persiste la nota nueva y se conserva el estado **Completado**. | Abre la sesión de hoy en dos pestañas. En A registra 52,5 kg y 11 repeticiones y finaliza. En B, sin recargarla, escribe solo una nota y pulsa **Guardar avance**. Recarga A. | alta | Persiste la nota y las series como cambios independientes. Detecta versiones antiguas antes de sobrescribir datos de la sesión. |
| QA-14 | asesorado | UX/UI | Cambiar de semana y volver borra los valores de carga y la nota que aún se estaban editando, sin aviso. | Escribe una carga y una nota en **Mi entrenamiento**. Pulsa **Semana siguiente** y vuelve con **Semana anterior**. | media | Conserva los borradores por plan y fecha al consultar otras sesiones. Si se descarta un borrador, pide confirmación. |
| QA-15 | asesorado | UX/UI | Una fecha futura admite escribir cargas e intentar guardar o marcar una comida. El servidor rechaza la acción con «El plan no está activo para esta fecha» aunque la rutina o comida esté asignada. | Con un plan vigente la semana siguiente, navega a esa semana. Intenta **Guardar avance** o **Marcar como realizada**. | media | Muestra la rutina en modo consulta y explica cuándo se habilitará el registro. |
| QA-16 | ambos | UX/UI | Después de rechazar el comprobante de un cobro atrasado, la tarjeta sigue mostrando **Vencido**. El rechazo queda guardado en el formulario de revisión. | Crea un cobro con vencimiento de ayer, sube un comprobante como asesorado y márcalo como **Rechazado** como admin. Recarga **Pagos** en ambos portales. | media | Muestra **Comprobante rechazado** y conserva **Vencido** como indicador separado de la fecha. |
| QA-17 | asesorado | accesibilidad | El día activo de **Mi entrenamiento** se distingue visualmente. El árbol de accesibilidad expone los botones sin estado de selección. | Selecciona otro día del calendario y compara el resaltado con el árbol de accesibilidad. | media | Expón la selección con `aria-pressed` o un grupo de opciones. Usa `aria-current="date"` para indicar el día de hoy. |
| QA-18 | asesorado | funcionalidad | En Academia, al marcar **Guardar favorito** y **Marcar como visto** mientras el primer guardado sigue pendiente, el elemento queda visto y pierde el favorito al recargar. | Abre un recurso publicado. Con la respuesta de red demorada, marca favorito e inmediatamente marca visto. Recarga y vuelve a abrir el recurso. | media | Actualiza cada indicador de forma independiente para que una solicitud conserve los cambios de la otra. |
| QA-19 | admin | UX/UI | La búsqueda de **Asesorados** devuelve cero resultados al omitir las tildes del nombre. | Busca «Lucía Ríos QA» en **Asesorados**, luego repite con «Lucia Rios QA». | baja | Aplica a esta búsqueda la misma normalización de tildes que usa la búsqueda de secciones del asesorado. |

## Reproducción

Las pruebas usan un Worker local y cuentas sintéticas. Ejecuta el siguiente comando desde la raíz de `fitness-coach` con la misma instalación de Chromium de la suite anterior.

```bash
npm run test:e2e:roles -- --grep @exploratoria
```

El comando genera `playwright-report/roles`. Para conservar el informe de regresión anterior en ese directorio, la segunda ronda se ejecutó con una ruta propia.

```bash
PLAYWRIGHT_HTML_OUTPUT_DIR=playwright-report/seguimiento-qa \
  npm run test:e2e:roles -- --grep @exploratoria --reporter=list,html --output=test-results/seguimiento-qa
```

Las aserciones quedan como pruebas de regresión para comprobar las próximas correcciones. [Código de la segunda ronda](../tests/e2e-roles/seguimiento-qa.spec.ts)
