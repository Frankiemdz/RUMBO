# Arquitectura de Rumbo

## Capas

| Capa | Carpeta | Responsabilidad | Puede importar |
|---|---|---|---|
| Núcleo | `js/core` | Almacenamiento (adaptadores), store en memoria con eventos, router, fechas, validación | nada de la interfaz |
| Dominio | `js/domain` | Reglas de negocio puras: tareas, objetivos, rachas, logros, turnos, planificación, ICS, copias | `core` |
| Interfaz | `js/ui` | Componentes, formularios y vistas. Solo presentación y eventos | `core`, `domain` |

Flujo: **vista → función de dominio → `store.put()` → adaptador (IndexedDB) → evento `change` → la vista se vuelve a pintar**.

Las vistas son objetos `{ id, header(params), render(params) → HTML, actions: { nombre(el, evento, ctx) }, mount?(root) }`. Los eventos usan delegación con `data-action`. Para añadir una pantalla, crea la vista y regístrala en `VIEWS` (y en `TABS` si va en la barra inferior) dentro de `app.js`.

## Modelo de datos (IndexedDB, base de datos `rumbo`)

Todas las colecciones guardan registros con `id`, `createdAt` y `updatedAt`.

| Colección | Campos principales |
|---|---|
| `tasks` | `title, description, categoryId, date (null = sin fecha), startTime, endTime, priority (1-4), estimateMin, recurrence {type, days[]}, endDate, skipDates[], optional, goalId, doneAt, calendarExportedAt` |
| `completions` | `id = taskId|fecha, taskId, date, title, categoryId, goalId, completedAt` (copia del título para conservar el historial) |
| `goals` | `title, period (week/month/year), periodKey, kind (simple/numeric/steps), target, current, unit, steps[], parentId, deadline, optional, milestone, done, doneAt` |
| `achievements` | `id (definición o milestone_<goalId>), unlockedAt` |
| `shifts` | `date, start, end, breakMin, type, notes, calendarExportedAt` |
| `shiftTemplates` | `name, start, end, breakMin, type` |
| `daysOff` | `id = fecha, kind (rest/vacation)` |
| `categories` | `name, color, order` |
| `subjects` | `name, color, weeklyTargetMin, order` (v1.1) |
| `studySessions` | `date, start, end, subjectId, topic, notes, done, doneAt, calendarExportedAt` (v1.1) |
| `settings` | registro único `settings` |
| `meta` | versión del esquema (`schema`) y otros indicadores |

**Migraciones**: sube `SCHEMA_VERSION` en `core/store.js` y añade el paso en `_migrate()`. Si hace falta una colección nueva, añádela a `COLLECTIONS` y sube `DB_VERSION` en `core/db.js`.

## Línea de tiempo (`ui/components/timeline.js`)

Componente reutilizable: `renderTimeline({ items, context })` pinta el día (56 px por hora) y `bindTimeline(root, { onChange, onTap, onEmptyTap, onSwipe })` gestiona los gestos con Pointer Events:

- **Mover**: pulsación larga (350 ms) en táctil o arrastre directo con ratón. Mientras se arrastra, un `touchmove` no pasivo cancela el desplazamiento de iOS.
- **Estirar**: tiradores con `touch-action: none` (no necesitan pulsación larga).
- **Ajuste**: 15 minutos. Los turnos pueden acabar al día siguiente (`maxEnd: 2880`) y las sesiones de estudio como tarde a medianoche.
- **Desplazamiento automático** al acercarse a los bordes de la pantalla.

Para usarlo en otro módulo basta con transformar sus registros a `{ id, kind, start, end, title, color }` y guardar el resultado en `onChange`.

## Puntos de ampliación preparados

- **Sincronización en la nube**: el store solo habla con un *adaptador* (`getAll/put/putMany/remove/clear`). Un `SyncAdapter` puede envolver a `IndexedDBAdapter`: escribe en local y encola los cambios para el servidor (Supabase, Firebase o una API propia). La regla de conflictos ya existe en `backup.js`, en el modo combinar: gana el `updatedAt` más reciente.
- **Notificaciones y recordatorios**: iOS 16.4+ admite Web Push en PWA instaladas. Habría que añadir el manejador `push` en `sw.js`, pedir permiso desde Ajustes y un servidor que envíe los avisos (por ejemplo, 10 minutos antes de `startTime`).
- **Widgets, Siri y calendario nativo**: requieren una app nativa (Swift o Capacitor) que reutilice `js/domain` y lea los mismos datos tras la sincronización. Ver «Siri» más abajo.
- **Logros nuevos**: añade una entrada a `ACHIEVEMENTS` en `domain/achievements.js` con su `check(ctx)`. Si necesita una métrica nueva, calcúlala en `computeContext()`.
- **Temas y colores**: todo usa variables CSS en `css/base.css`. Un tema es un bloque `[data-theme="x"] { --bg: …; --blue: … }` y un selector en Ajustes.
- **Importar cuadrantes desde foto**: el botón está en «Entrada rápida». Solo falta un `importFromImage(file)` que haga OCR (Tesseract.js en el cliente o un servicio) y pase el texto a `parseSchedule()`, que ya muestra la vista previa editable.
- **Otros calendarios / sincronización real**: publicar un feed `.ics` por URL desde un servidor y suscribirse en Apple o Google Calendar. Los UID estables ya existen.
- **Objetivos compartidos**: añadir `ownerId`/`sharedWith` a `goals` cuando exista el backend.

## Siri

No está implementado; así se podría hacer:

1. **Atajos de iOS (sin app nativa)**. Se crea un atajo «Añadir tarea a Rumbo» que pide el texto (dictado) y la prioridad. Siri lo ejecuta con «Oye Siri, añadir tarea a Rumbo». El atajo puede:
   - **a)** Abrir la URL `https://…/rumbo/#/home?new=1&title=<texto>&priority=<1-4>`. La app ya acepta ese enlace y abre el formulario relleno. Limitación: iOS abre los enlaces en Safari, no en la app instalada, y ambas tienen almacenamiento separado, así que la tarea iría a la copia de Safari.
   - **b)** Opción recomendada: enviar la tarea a un pequeño backend con la acción «Obtener contenido de URL» (POST). Al abrir la PWA, se sincroniza. Funciona sin abrir la app, y se puede consultar con Siri («¿qué tengo hoy?») si el backend devuelve el resumen.
2. **App nativa con App Intents** (Swift o Capacitor con plugin): integración completa con Siri, widgets, notificaciones locales y escritura directa en Calendario (EventKit), sin duplicados.
