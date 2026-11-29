<p align="center">
  <a href="https://frankiemdz.github.io/RUMBO/"><img src="docs/logo-banner.png" alt="Rumbo · Abrir la app" width="720"></a>
</p>

<p align="center"><b><a href="https://frankiemdz.github.io/RUMBO/">👉 Abrir Rumbo</a></b> · Ábrela en Safari y pulsa Compartir → «Añadir a pantalla de inicio»</p>

# Rumbo · Organización personal, objetivos y recompensas

PWA para iPhone (Safari) que organiza tareas, hábitos, objetivos y turnos de trabajo, con logros y rachas flexibles. Funciona sin conexión y guarda los datos en el propio dispositivo.

No tiene dependencias ni paso de compilación: es HTML, CSS y JavaScript (módulos ES) que se publica tal cual.

## Funcionalidades

- **Barra de abajo**: Hoy · Agenda · Tareas · Secciones. «Secciones» reúne Objetivos, Trabajo, Estudio, Para ti y Datos con tarjetas grandes.
- **Hoy** (inicio), solo lo que se usa a diario: «Tu equilibrio» (quesito con el reparto semanal entre trabajo, estudio y tiempo para ti, y la racha), cuatro botones grandes para añadir, la checklist de hoy con una barra de progreso y los 3 próximos eventos.
- **Datos** (icono de gráfico o tocando el resumen): % semanal y mensual, racha, tareas completadas, objetivos del mes y del año, horas de trabajo/estudio/hobbies, calendario de cumplimiento, gráficos, hábitos, historial y «Mis logros».
- **Tareas**: lista por prioridad (matriz de Eisenhower) con colores y tiempo estimado. Filtros: Pendientes, Hoy y Hechas. Admite tareas sin fecha.
  - 🔴 1 · Urgente e importante · 🔵 2 · Importante, no urgente · 🟠 3 · Urgente, no importante · ⚪ 4 · Ni urgente ni importante
- **Botón «+»**: alta rápida con nombre, prioridad (obligatoria), tiempo estimado, fecha o «sin fecha», hora de inicio y de fin, categoría, puntual o repetida (días), objetivo asociado, opcional y descripción. Te avisa si se solapa con un turno y te propone huecos libres.
- **Objetivos**: diarios (hábitos con historial de 7 días), semanales, mensuales y anuales. Pueden ser «conseguido/no», cuantificables (las actividades asociadas suman solas) o por pasos. Un objetivo anual se puede dividir en mensuales y semanales. Se pueden pasar al siguiente periodo sin penalización, y queda un registro de los objetivos alcanzados.
- **Agenda** (todo en una pestaña): vista **Día** con tarjetas de turnos, estudio, tiempo para ti y tareas con hora sobre la línea de tiempo (se mueven y se estiran), arriba lo que no tiene hora y los objetivos de la semana; tocar un hueco abre «Añadir a las HH:MM» (Tarea, Turno, Estudio, Para ti). Botón **Mes** para el calendario mensual. Menú **⋯**: semana de trabajo, entrada rápida de turnos, horario habitual, plantillas, asignaturas, actividades y exportar el mes.
- **Línea de tiempo (Agenda → Día)**: mantén pulsado un bloque para **moverlo**, arrastra sus tiradores para **alargarlo o acortarlo** (en intervalos de 15 min), toca un hueco para **crear** uno (con la plantilla o asignatura elegida) y desliza a los lados para **cambiar de día**. Los turnos, el estudio y las actividades con hora se ven juntos para detectar solapamientos.
- **Estudio**: asignaturas con color y objetivo semanal de horas, sesiones colocadas en la línea de tiempo, marcarlas como hechas (suman a la racha; las no hechas nunca restan), horas por asignatura y semana, copiar la semana siguiente y exportar a Calendario.
- **Para ti**: hobbies, deporte y ocio. Funciona igual que Estudio (mismos gestos y vistas Día/Semana). Existe también la categoría «Hobbies».
- **Turnos en dos toques**: en Ajustes → «Mi horario habitual» guardas hasta 3 horas de entrada, las horas de trabajo y la pausa. Al añadir un turno tocas la hora y la app pregunta «¿Turno de 8 h?»: **Sí** lo guarda y **No** te deja ajustar las horas.
- **Duraciones rápidas** (0,5 h · 1 h · 2 h · 8 h) al crear tareas, estudio o tiempo para ti.
- **Temas**: Salvia (predeterminado), Pale y Noche, desde el botón de tema del inicio o en Ajustes → Apariencia.
- **Enviar sugerencia** (Ajustes): abre el correo con un mensaje preparado que incluye versión y dispositivo. La dirección se configura en `js/config.js`.
- **Mi trabajo**: turnos (también nocturnos y partidos), pausas, tipos, notas, plantillas, duplicar, copiar a otros días, selección múltiple, copiar o reutilizar semanas, días libres y vacaciones, horas por semana y por mes, entrada rápida en lenguaje natural con vista previa editable, y exportación ICS.
- **Rachas flexibles**: umbral configurable (25–100 %), días de descanso fijos, «hoy descanso», comodines semanales. Los días sin tareas, los de descanso y las vacaciones nunca rompen la racha. Las medallas no se pierden.
- **Bienvenida en 3 pasos** la primera vez: nombre, tema y horario habitual (se puede saltar).
- **Resumen semanal** en Hoy los lunes: tareas, días redondos, logros y horas de trabajo, estudio y para ti de la semana anterior, con atajo para fijar un objetivo semanal.
- **Recordatorio de copia de seguridad** si hace más de 14 días de la última (se puede posponer una semana).
- **Concentración** (Secciones o una sesión de estudio): Pomodoro 25/5, 50/10 o 15/3, sigue contando con la app cerrada, pantalla encendida, aviso sonoro y se puede minimizar. Al acabar marca la sesión de estudio como hecha.
- **Más de 100 logros** en 11 categorías, con barra de progreso, logros secretos y celebración proporcional (los pequeños, un aviso; los grandes, pantalla completa).
- **Ajustes**: nombre, franja del día, horas de referencia, categorías, copia de seguridad (exportar, combinar o reemplazar) y exportar todo al calendario.

## Ejecutar en local

Hace falta un servidor HTTP (los módulos ES y el Service Worker no funcionan abriendo el archivo directamente):

```bash
cd rumbo
python3 -m http.server 8080
# Abre http://localhost:8080
```

Pruebas de la lógica de negocio (Node 18 o superior):

```bash
node tests/domain.test.mjs
```

## Publicar (GitHub Pages, gratis y con HTTPS)

La PWA necesita HTTPS para instalarse y para el Service Worker.

```bash
cd rumbo
git init
git add .
git commit -m "Rumbo v1.0.0"
git branch -M main
git remote add origin https://github.com/TU_USUARIO/rumbo.git
git push -u origin main
```

Después, en la web de GitHub: **Settings → Pages → Build and deployment → Source: «Deploy from a branch» → Branch: `main` / `(root)` → Save**. En uno o dos minutos estará en `https://TU_USUARIO.github.io/rumbo/`.

Otras opciones: Netlify o Vercel (arrastrando la carpeta), o cualquier hosting estático con HTTPS.

### Publicar una actualización (Windows, con el script)

Desde la carpeta del repositorio, con el zip de la versión nueva descargado:

```powershell
powershell -ExecutionPolicy Bypass -File .\tools\actualizar.ps1 "$HOME\Downloads\rumbo.zip" "v1.5.4: descripción del cambio"
```

El script copia la versión exacta (también elimina archivos que ya no existen), comprueba que no falta nada imprescindible y hace `git add`, `commit` y `push`.

### Publicar una actualización (a mano)

1. Cambia `CACHE_VERSION` en `sw.js` (por ejemplo `rumbo-v1.0.1`). Si añades archivos nuevos, añádelos también a la lista `SHELL`.
2. Sube los cambios:

```bash
git add .
git commit -m "Descripción del cambio"
git push
```

La app instalada mostrará el aviso «Hay una versión nueva → Actualizar».

## Instalar en el iPhone

1. Abre la URL en **Safari**.
2. Pulsa **Compartir** (el cuadrado con la flecha).
3. Elige **Añadir a pantalla de inicio** y después **Añadir**.

Se abre a pantalla completa, con su icono y su pantalla de carga, y funciona sin conexión.

> ⚠️ En iOS, los datos de la app instalada están separados de los de Safari. Usa siempre el icono de la pantalla de inicio y haz copias de vez en cuando (**Ajustes → Exportar copia de seguridad**). La app pide al sistema almacenamiento persistente.

## Apple Calendar

iOS no permite que una web escriba directamente en el calendario. La app genera archivos `.ics` estándar y los abre con la **hoja de compartir** de iOS. Desde ahí, Calendario muestra «Añadir» o «Añadir todo». Si la hoja de compartir no está disponible, el archivo se descarga.

- **Una actividad**: ábrela y pulsa **Añadir al calendario** (o «Al calendario» en el aviso tras crearla).
- **Varias**: Agenda → «Exportar actividades del mes», Mi trabajo → «Exportar semana» o «Exportar mes», o Ajustes → «Exportar todo».
- Las tareas repetidas se exportan como un único evento con regla de repetición.
- **Duplicados**: cada evento lleva un UID estable y la app recuerda qué has exportado y te avisa antes de repetir. Aun así, Apple Calendar puede crear un duplicado si importas dos veces el mismo evento: es una limitación de importar archivos. La sincronización real requeriría un calendario suscrito (ver `docs/ARQUITECTURA.md`).

## Estructura

```
rumbo/
├── index.html              Shell de la app y metas de iOS
├── manifest.webmanifest    Manifest de la PWA
├── sw.js                   Service Worker (offline y actualizaciones)
├── css/  base.css · components.css · themes.css
├── fonts/                Inter (SIL OFL): alternativa a San Francisco fuera de Apple
├── icons/                  Iconos y pantallas de carga de iOS
├── js/
│   ├── app.js              Arranque, router, eventos globales
│   ├── core/               Sin interfaz: db, store, router, fechas, validación, utilidades
│   ├── domain/             Lógica de negocio: tasks, goals, streaks, achievements,
│   │                       shifts, shiftParser, study, planner, stats, ics, backup, categories
│   └── ui/
│       ├── components/     icons, components, overlay (hojas, avisos, celebración), timeline (arrastrar y estirar)
│       ├── forms/          taskForm, goalForm, shiftForm, studyForm
│       ├── blockKinds.js   Textos de Estudio y Hobbies (misma vista, distinto tipo)
│       └── views/          home, tasks, goals, agenda, work, study (Estudio y Hobbies), progress, settings
├── tests/domain.test.mjs   Pruebas de la lógica
└── docs/ARQUITECTURA.md    Modelo de datos y cómo ampliar la app
```
