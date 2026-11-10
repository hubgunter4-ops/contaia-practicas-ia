# Bloque 1 — Tutor local listo para desplegar + SEO básico + rendimiento

Fecha: 2026-11-10. Trabajo solo en local, en la copia
`~/workspace/contaia-practicas-ia`. **No se hizo push a GitHub,
no se desplegó a Vercel, no se cambiaron planes ni claves,
no se activaron pagos.**

## Qué quedó listo

### 1. Tutor local listo para desplegar
- `src/tutor/local-tutor.js` — motor por reglas, 100% en el navegador,
  sin modelo ni llamadas de red. 18 temas de México y calculadoras
  RESICO (Art. 113-E), IVA (16% / 8% / 0%) e ISR de sueldos (Art. 96).
- `src/tutor/api.js` — proveedor `local` (`LOCAL_PROVIDER`,
  `withLocalProvider()`); `requestTutorReply()` responde sin `fetch`
  cuando el proveedor es `local`. La ruta con modelo no se tocó.
- `src/main.js` — `initializeTutorConfig()` añade siempre el modo
  local; sin claves de AI Gateway o sin backend, Nora arranca en
  modo local en vez de bloquearse. El panel muestra el distintivo
  **“Modo local · sin modelo”** (`data-testid="nora-local-badge"`).
- Verificado: `resico 30000` →
  “Con $30,000.00 de ingresos en el mes, tu ISR en RESICO es de
  **$330.00**. Desglose: tasa **1.10%** … (LISR Art. 113-E).”

### 2. SEO básico
- `public/robots.txt` — permite todo salvo `/api/` y
  `/confirmar-correo`; apunta a `https://contaia.site/sitemap.xml`.
- `public/sitemap.xml` — las 9 rutas de
  `public/manus-routes.json`: `/`, `/registro`,
  `/descripcion/curso`, `/descripcion/cfdi`,
  `/descripcion/asistente`, `/descripcion/anam`, `/privacidad`,
  `/ayuda`, `/recuperar-contrasena`.
- `public/index.html` — canonical `https://contaia.site/`,
  Open Graph, Twitter Card y JSON-LD (`WebSite`, ContaIA, es-MX).
- Prerender mínimo (sin reescribir la app): dentro de `<div id="app">`
  ahora hay contenido estático con el hero, los dos productos, Nora
  y enlaces a `/descripcion/cfdi`, `/descripcion/curso`,
  `/descripcion/asistente`, `/registro`, `/ayuda` y `/privacidad`,
  para que un crawler y un usuario sin JavaScript vean contenido.
  La app lo sustituye al cargar (`render()` en `src/main.js`).

### 3. Rendimiento rápido
- `src/knowledge-data.js` (1,12 MB) ya **no** se importa de forma
  estática en `src/main.js`. Se carga con `import()` dinámico dentro
  de `initializeStudyDatabase()`, solo al abrir la Base de estudio.
- `initializeStudyDatabase()` ahora es idempotente (promesa guardada)
  y solo se llama al arrancar si la sección restaurada es `study`,
  o al navegar a Estudio (`[data-section="study"]`).
- La landing ya no descarga ese archivo en la primera carga.

## Verificación (2026-11-10, en local)

- `npm test` → **355 pruebas, 355 pasadas, 0 fallos**
  (incluidas las 10 de `tests/local-tutor.test.js`).
- `npm run build:vercel` → éxito, “Sitio estático preparado en dist”.
- En `dist/`: `robots.txt` (110 B), `sitemap.xml` (1,2 KB),
  `src/tutor/local-tutor.js` y `index.html` con OG/Twitter/JSON-LD
  y el contenido estático de la landing.
- En `dist/src/main.js` no hay import estático de
  `knowledge-data.js`; solo aparece el `import()` dinámico.
- El servidor local no se dejó corriendo.

## Archivos creados / modificados (este bloque + tutor local)

Creados: `src/tutor/local-tutor.js`, `tests/local-tutor.test.js`,
`LOCAL_TUTOR.md`, `public/robots.txt`, `public/sitemap.xml`,
`BLOCK1.md`.
Modificados: `src/tutor/api.js`, `src/main.js`, `src/styles.css`,
`README.md`, `public/index.html`.

## Qué falta (no es parte de este bloque)

- E2E completa en verde (hoy 26/28 según TODO.md).
- Términos de uso, política de cookies y canal de contacto real.
- Analítica con eventos y captura de leads con consentimiento.
- Precios piloto y entitlements/cuotas en servidor (no se tocó nada
  de pagos ni de claves).

## Pasos exactos para el usuario: push y despliegue

El commit local ya está hecho en esta copia (ver `git log`).
Falta, con tus credenciales de GitHub/Vercel:

```bash
cd ~/workspace/contaia-practicas-ia
git status        # revisa los archivos del bloque 1
git push origin main
```

1. En GitHub, confirma que la rama `main` recibió el commit
   “Bloque 1: tutor local listo para desplegar + SEO básico +
   lazy-load de knowledge-data”.
2. En Vercel, el proyecto ya conectado al repo
   `hubgunter4-ops/contaia-practicas-ia` debería desplegar solo
   al recibir el push (build `npm run build:vercel`, salida `dist`).
   Si no despliega solo, pulsa Deploy en el proyecto.
3. Verifica en vivo, sin claves de AI Gateway configuradas:
   - `https://contaia.site/src/tutor/local-tutor.js` debe dar 200
     (antes daba 404).
   - `https://contaia.site/robots.txt` y
     `https://contaia.site/sitemap.xml` deben dar 200.
   - Abre Nora y escribe `resico 30000`: debe responder $330.00
     al 1.10% y mostrar el distintivo “Modo local · sin modelo”.
   - Ver el código fuente de la landing: debe verse el hero y los
     enlaces, no solo `<div id="app"></div>`.
4. Opcional, SEO: registra el dominio en Google Search Console y
   envía el sitemap `https://contaia.site/sitemap.xml`.

No se añadió ningún servicio de pago nuevo en este bloque; el
despliegue usa el proyecto de Vercel ya existente del repo.
