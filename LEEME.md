# Moodboard Day Out 2026 · Foods × McCormick

Tablero de corcho en vivo: cada persona sube su foto en Foods + su desafío 2027 desde el celular y aparece al instante en el tablero del proyector.

## Contenido
- `public/index.html` → la app completa (formulario, tablero, galería, visor de fotos, modo pantalla y panel de debug)
- `public/logo-foods.png`, `public/logo-mccormick.png` → logos de la decoración por defecto
- `netlify/functions/api.mjs` → API que guarda fotos y datos en Netlify Blobs
- `netlify.toml`, `package.json` → configuración de Netlify

## Publicar con GitHub + Netlify (sin terminal)
1. Descomprimí el zip.
2. GitHub → **New repository** → nombre `dayout-moodboard` → **Private** → Create.
3. Tocá **uploading an existing file** y arrastrá el CONTENIDO de la carpeta (`public`, `netlify`, `netlify.toml`, `package.json`, `LEEME.md`). Usá Chrome o Edge. → **Commit changes**.
4. Netlify → **Add new project → Import an existing project → GitHub** → elegí el repo.
   Build command: vacío · Publish directory: `public` · Functions: `netlify/functions` (lo toma solo del `netlify.toml`). → **Deploy**.
5. Comprobá: `https://TU-PROYECTO.netlify.app/api/state` debe mostrar un texto que empieza con `{"items":[]`.

## Claves
- **Clave de organizador: `FoodsArgentina`** (ya viene configurada; no hace falta cargar nada).
  Si algún día querés cambiarla, creá la variable de entorno `ADMIN_KEY` en Netlify y volvé a publicar.
- Opcional: `EVENT_CODE` (ej. `FOODS27`) para que solo pueda subir fotos quien escanea el QR del evento.
  Si la usás, escribí el mismo código en el panel → Acceso y QR → Guardar.

## El día del evento
1. En la compu del proyector abrí la web, tocá **Shift + F**, ingresá `FoodsArgentina`.
2. Acceso y QR → **Abrir modo pantalla** → pantalla completa (F11).
   Se ve el corcho, el QR, el contador y las últimas fotos. Se actualiza cada 4 segundos.
   Si nadie sube fotos durante 20 segundos, arranca el recorrido automático por las fotos.
3. La gente escanea el QR, saca o elige una foto, completa nombre, área y su mensaje "Gracias a FOODS por: …", acepta el consentimiento y la clava en el tablero.

## Panel de debug (Shift + F · en celular: 5 toques sobre "DAY OUT 2026")
- **Moderación:** activar "requiere aprobación" y aprobar/rechazar fotos pendientes.
- **Fotos:** subir varias fotos a mano (arrastrar y soltar), editar nombre/área/agradecimiento/inclinación, borrar.
- **Logos y decoración:** subir logos (PNG/SVG/JPG), agregar post-its y "Mover y editar en el tablero" (arrastrar, rotar, agrandar, capa, color, texto, borrar).
- **Ajustes:** título, subtítulo, límite (140), chinches/cinta, desorden, velocidad de animaciones, recorrido automático, decoración por defecto.
- **Reporte Excel:** Exportar → **Reporte Excel con todas las respuestas**. Descarga un `.xlsx` con la hoja *Respuestas* (fecha y hora, nombre, área, mensaje, estado: en el tablero / pendiente / foto borrada / no entró por tablero completo), *Resumen por área* y *Resumen por estado*. El registro se guarda en Netlify y no se pierde al borrar fotos; para vaciarlo usá **Borrar registro de respuestas**.
- **Exportar:** HTML con todas las fotos (funciona sin internet), ZIP con fotos + CSV, CSV, PNG del tablero en alta.
- **Demo:** 20/60/120/140 fotos de prueba con mensajes "Gracias a FOODS por:" de distintos largos (solo en tu dispositivo) y botones para probar animación, recorrido y festejo.

## Antes del evento
- Probá con 2 o 3 celulares y luego Exportar → **Borrar todas las fotos** y **Borrar registro de respuestas**.
- Las fotos y nombres quedan guardados en Netlify y cualquiera con el link puede verlas. Validalo con IT / Data Privacy antes de usarlo.
