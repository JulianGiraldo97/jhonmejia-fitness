# Auditoría E2E de Jhon Mejía Fitness

**6 de diciembre de 2026 · revisión `f82a6a7` de `fitness-coach`.**

Probé `/admin` con el rol de entrenador y `/app` con el de asesorado. La suite ejecuta la compilación de producción de Next.js contra un Worker local con Better Auth, D1 y R2 desechables. Los archivos, cobros y cuentas son sintéticos. La prueba de agenda cubrió el guardado de disponibilidad. El entorno usa dobles locales para Google Calendar, correo, WhatsApp y Workers AI.

## Recorridos funcionales

Pasaron **22 de 22 recorridos funcionales** y pasaron también los **44 casos** de la suite de interfaz preexistente. La ejecución de la suite nueva terminó con **28 casos aprobados, 15 fallos de auditoría y 5 casos omitidos por el tamaño de pantalla**.

| Rol | Cobertura |
| --- | --- |
| admin | Acceso válido e inválido, redirección por rol, cierre de sesión, invitación y activación, búsqueda y filtros, objetivos y notas privadas, asignación y publicación de un entrenamiento, disponibilidad de agenda, creación de cobros y revisión de comprobantes. |
| asesorado | Acceso y cierre de sesión, navegación a perfil y agenda, registro y finalización de entrenamiento, descanso, registro y reversión de comidas, ficha mensual y foto privada, revisión semanal con respuesta, mensajes en ambos sentidos y visualización de un pago confirmado. |

## UX/UI, accesibilidad y rendimiento

El recorrido visual se hizo en Chromium de escritorio a 1440 × 1000 px y con emulación móvil a 390 × 664 px. La navegación con teclado se revisó también a 320 px. Se inspeccionaron la jerarquía de los paneles, los controles y estados de las tareas, el desbordamiento, el foco y las etiquetas. Las 42 cargas de pantalla devolvieron HTTP 200 y los escaneos de axe-core registraron cero infracciones en los criterios seleccionados. Las comprobaciones específicas de teclado y contraste del texto de ayuda encontraron los problemas de la tabla. [Guía de accesibilidad de Playwright](https://playwright.dev/docs/accessibility-testing)

Las mediciones de carga son de laboratorio en loopback. La primera visita a `/login` descargó aproximadamente 458 KiB de Inter y 91 KiB de Oswald. El informe HTML contiene tamaño transferido, TTFB, `DOMContentLoaded`, errores del navegador, capturas y trazas.

## Hallazgos

| ID | Rol afectado | Categoría | Descripción del problema | Pasos para reproducirlo | Severidad | Recomendación |
| --- | --- | --- | --- | --- | --- | --- |
| QA-01 | asesorado | funcionalidad | Guardar una corrección después de finalizar una sesión elimina el estado **Completado**. La nota se guarda y la sesión queda sin completar al recargar. | Abre **Mi entrenamiento** con una rutina vigente. Pulsa **Finalizar entrenamiento**, edita la nota, pulsa **Guardar avance**, espera la confirmación y recarga. | alta | Conserva el estado de finalización al editar datos de la sesión. Si se permite reabrirla, ofrece una acción explícita. |
| QA-02 | ambos | UX/UI | El formulario borra el correo tras un intento de acceso fallido. En la activación, si las contraseñas difieren, se vacían ambos campos y corregir solo la confirmación deja el formulario incompleto. | En **Inicio de sesión** envía un correo válido con contraseña incorrecta. En una invitación nueva, introduce dos contraseñas distintas y envía. | media | Conserva el correo y lleva el foco a la contraseña. En activación, señala el campo de confirmación y permite corregirlo en la misma pantalla sin volver a introducir la primera contraseña. |
| QA-03 | admin | UX/UI | A 390 px, **Estado**, **Planes vigentes** y las acciones de la tabla quedan fuera de la vista inicial, que muestra principalmente el nombre y el correo. La tabla carece de una indicación de desplazamiento lateral. | Abre **Asesorados** en móvil con un asesorado activo. Examina su fila antes de deslizar la tabla hacia la izquierda. | media | En móvil, muestra nombre, estado y acceso a la ficha en una tarjeta por asesorado o fija esas columnas. Añade una pista de desplazamiento si conservas la tabla. |
| QA-04 | admin | UX/UI | Un filtro sin coincidencias muestra «Tu equipo comienza aquí» y propone crear la primera invitación aunque ya existan asesorados. | Con un asesorado activo, abre **Asesorados**, deja la búsqueda vacía y elige **Pausado**. | media | Muestra «Sin asesorados pausados» o «Sin resultados para este filtro» y ofrece **Quitar filtros**. |
| QA-05 | asesorado | UX/UI | El acceso móvil **Chat** abre el asistente IA y su nombre se puede confundir con la conversación humana. **Mensajes** queda detrás de **Más**. | En móvil, toca **Chat** en la barra inferior. Comprueba el título **Asistente IA de Jhon**. Abre **Más → Mensajes** para comparar. | media | Etiqueta el acceso como **Asistente IA** y haz reconocible **Mensajes con tu entrenador** en la navegación móvil. |
| QA-06 | admin | UX/UI | La conversación con un asesorado se titula «Conversación con Jhon» y el campo de respuesta se anuncia como «Mensaje para Jhon». El destinatario queda en un subtítulo. | Entra como entrenador, abre **Mensajes**, selecciona un asesorado y examina el encabezado y el nombre accesible del campo. | media | Usa el nombre del asesorado como título del hilo y como destinatario del campo de mensaje. |
| QA-07 | asesorado | UX/UI | La búsqueda global falla al escribir `alimentacion` sin tilde. Al pulsar Enter se queda en la misma pantalla sin explicar el resultado. | Desde **Inicio** a 1440 px, busca `alimentacion` y pulsa Enter. Repite con `alimentación`. | media | Normaliza tildes, mayúsculas y espacios. Anuncia cuando la búsqueda no arroje coincidencias y ofrece secciones compatibles. |
| QA-08 | ambos | accesibilidad | En móvil, Tab lleva el foco al logotipo del menú cerrado, fuera de la pantalla. Escape deja el menú abierto. | A 320 px, lleva el foco a **Saltar al contenido** y pulsa Tab. Abre el menú y pulsa Escape. | media | Desactiva el foco de la navegación colapsada. Al abrir, mueve el foco al menú. Permite cerrar con Escape y devuelve el foco al botón de apertura. |
| QA-09 | admin | accesibilidad | El texto «Buscar por nombre o correo…» mide **2,22:1** de contraste frente al mínimo de **4,5:1** para texto normal. | Abre **Asesorados** y deja el buscador vacío. Mide el color de `::placeholder` sobre el fondo del campo. | media | Usa un color con contraste de al menos 4,5:1 y muestra una etiqueta visible que permanezca al escribir. |
| QA-10 | ambos | rendimiento | La primera carga de acceso transfiere aproximadamente **549 KiB** en dos fuentes TTF y decodifica cerca de **1 MiB** de tipografía. | Abre `/login` en un contexto nuevo de Chromium. Revisa las solicitudes de fuentes y sus tamaños en Red o en el adjunto de mediciones. | media | Publica las fuentes en WOFF2 con los caracteres usados y precarga solo las variantes esenciales para el acceso. |
| QA-11 | ambos | UX/UI | El botón de acceso muestra «Guardando…» mientras valida credenciales. | Retrasa la respuesta del formulario de acceso, envíalo y observa el texto del botón mientras está deshabilitado. | baja | Muestra «Iniciando sesión…» mientras se valida el acceso. |
| QA-12 | ambos | UX/UI | Los contadores usan plural con una unidad. Aparecen «1 asesorados» en el listado y «1 ejercicios» en una sesión. | Abre **Asesorados** con un solo resultado. En un plan con un solo ejercicio, abre la sesión del día. | baja | Aplica reglas de pluralización en español a ambos contadores. |

El criterio de contraste mínimo también se aplica al texto de ayuda que aparece dentro de campos vacíos. [WCAG 2.2, criterio 1.4.3](https://www.w3.org/WAI/WCAG22/Understanding/contrast-minimum.html)

## Ejecución y evidencia

Ejecuta estos comandos desde la raíz de `fitness-coach`. Usa Node.js 24.22 o posterior dentro de 24.x.

```bash
npm ci
npx playwright install chromium
npm run test:e2e:roles
npx playwright show-report playwright-report/roles
```

En Linux con dependencias de navegador pendientes, usa `npx playwright install --with-deps chromium`. El comando reserva los puertos locales 3302 y 8877 y elimina los datos del Worker al terminar. El informe HTML se genera en `playwright-report/roles` y las trazas individuales en `test-results/roles`.

- `npm run test:e2e:roles -- --grep @flujo` ejecuta los recorridos funcionales.
- `npm run test:e2e:roles -- --grep @auditoria` ejecuta las comprobaciones de experiencia de uso. Los problemas reproducidos se mantienen como aserciones fallidas.

Código de las pruebas y configuración [Admin](../tests/e2e-roles/admin.spec.ts), [Asesorado](../tests/e2e-roles/asesorado.spec.ts), [Auditoría](../tests/e2e-roles/experiencia.spec.ts), [Playwright](../playwright.roles.config.ts), [Preparación de datos](../tests/e2e-roles/seed.ts), [Funciones compartidas](../tests/e2e-roles/support.ts) y [Entorno local](../scripts/test-backend.mjs).
