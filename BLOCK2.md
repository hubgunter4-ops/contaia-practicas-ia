# Bloque 2 — Legal y confianza

Fecha: 2026-11-10. Trabajo solo en local, en la rama
`muse/actualizaciones` (desde `main` eb8d400c). **No se hizo push
a GitHub, no se desplegó a Vercel, no se cambiaron planes ni claves,
no se activaron pagos y no se muestran precios ni botones de compra.**
Los precios de `plan.md` siguen siendo hipótesis no autorizadas
para mostrar y no aparecen en ningún archivo de este bloque.

## Qué se hizo

### 1. Ruta /terminos (nueva)
- `src/legal/legal-pages.js` — `TERMS_SECTIONS` (9 secciones):
  1. Qué es ContaIA, 2. Qué ofrece y qué NO ofrece (sin asesoría
  fiscal, contable, laboral ni legal; no es validación ante el SAT
  ni dictamen; Nómina, DIOT y Monitor fiscal en preparación),
  3. Cuentas, 4. Uso aceptable, 5. Propiedad intelectual,
  6. Limitación de responsabilidad, 7. Cambios, 8. Ley aplicable
  en México (tribunales de la Ciudad de México; LFPDPPP y Aviso
  de Privacidad), 9. Contacto. Última actualización: noviembre
  de 2026.
- La página se renderiza con el mismo patrón que /privacidad y
  /ayuda (`PUBLIC_INFO_PAGES` en `src/main.js`), con las secciones
  largas en `renderPublicInfoPage()`.

### 2. Aviso visible en la landing + pie
- `src/main.js` — nuevo cuadro `.public-disclaimer` bajo los
  productos: “ContaIA es un proyecto educativo. Su contenido,
  cálculos y respuestas de Nora **no son asesoría fiscal, contable
  ni legal**… Verifica siempre en las fuentes oficiales, como el
  SAT…”, con enlace a /terminos.
- El pie de la landing, de las páginas de descripción y de las
  páginas de información ahora enlaza: Términos, Privacidad,
  Cookies, Contacto y Ayuda. El HTML estático de
  `public/index.html` también enlaza las tres rutas nuevas y
  repite el aviso de que no es asesoría.

### 3. Política de cookies + banner de consentimiento
- Ruta nueva /cookies (`COOKIE_SECTIONS` en
  `src/legal/legal-pages.js`): ContaIA no usa cookies de terceros
  con fines publicitarios ni de seguimiento; solo se guarda
  almacenamiento local (sesión, avance, notas, mensajes de
  contacto y la elección de cookies). Rechazar no bloquea nada.
- Banner fijo `.cookie-banner` en las páginas públicas
  (`renderCookieBanner()` en `src/main.js`) con Aceptar / Rechazar.
  La elección se guarda en `localStorage` con la clave
  `contaia.cookie-consent` (`readCookieConsent` /
  `saveCookieConsent`); sin cookies de terceros hasta aceptar
  (hoy no hay ninguna que activar). En /cookies se puede cambiar
  la elección en cualquier momento.

### 4. Canal de contacto /contacto
- **Búsqueda previa:** no existe ningún correo ni canal de
  soporte real en el repo, los docs ni `plan.md` (grep de
  `mailto`, `@contaia`, `soporte@` y `contacto@` en todo el repo,
  excluyendo `node_modules`, `dist` y `knowledge-data.js`: cero
  resultados). **No se inventó ningún correo.**
- Ruta nueva /contacto con formulario (nombre, correo, tema,
  mensaje). `saveContactMessage()` valida los campos y guarda el
  mensaje en `localStorage` con la clave
  `contaia.contact-messages`, marcado `sent: false` y con la nota
  “Guardado solo en este navegador: aún no hay correo oficial de
  soporte”. La página y el formulario lo dicen en claro.
- El formulario se gestiona en el listener `submit` de `app`
  en `src/main.js` (`[data-contact-form]`), con mensaje de
  confirmación o de error en línea.

### 5. Rutas, sitemap y servidor local
- `public/manus-routes.json`: añadidas /terminos, /cookies
  y /contacto (12 rutas en total).
- `public/sitemap.xml`: añadidas las tres rutas (12 URLs).
- `vercel.json`: rewrites de /terminos, /cookies y /contacto a `/`.
- `server.js`: el servidor local tenía una lista fija de rutas y
  no servía las nuevas (ni `robots.txt` ni `sitemap.xml`, que ya
  venían así desde el Bloque 1). Se añadieron las tres rutas y
  los dos archivos estáticos, para que `npm run dev` se comporte
  como Vercel.

## Archivos creados / modificados

Creados: `src/legal/legal-pages.js`, `tests/legal-pages.test.js`,
`tests/legal-routes.test.js`, `BLOCK2.md`.
Modificados: `src/main.js`, `src/styles.css`, `server.js`,
`vercel.json`, `public/index.html`, `public/manus-routes.json`,
`public/sitemap.xml`.

## Verificación (2026-11-10, en local)

- `npm test` → **363 pruebas, 363 pasadas, 0 fallos**
  (355 anteriores + 8 nuevas: 5 de `legal-pages.test.js` y 3 de
  `legal-routes.test.js`).
- `npm run build:vercel` → éxito, “Sitio estático preparado en dist”.
- En `dist/`: `sitemap.xml` con las 12 URLs,
  `src/legal/legal-pages.js`, `src/main.js` con “Términos de uso”,
  `data-contact-form` y `cookie-banner`, y `index.html` con los
  enlaces nuevos.
- Servidor local (`node server.js`, puerto 3000): `/`, `/terminos`,
  `/cookies`, `/contacto`, `/privacidad`, `/ayuda`, `/sitemap.xml`
  y `/robots.txt` devuelven **200**. La primera comprobación dio
  404 porque seguía vivo un `server.js` viejo en el puerto 3000;
  tras matarlo y arrancar el servidor con el código actual, todo
  dio 200. No se dejó ningún servidor corriendo.
- **Límite de la verificación:** no se pudo probar el renderizado
  en un navegador real: Playwright está instalado como dependencia
  pero sus navegadores no están descargados y no hay Chromium ni
  Chrome en el sistema. El render de las páginas es el mismo
  patrón de plantillas de texto que /privacidad y /ayuda, y los
  tests cubren el contenido legal, el consentimiento, el formulario
  y la declaración de las rutas. Conviene una pasada visual en
  el despliegue de vista previa de la rama antes de fusionar.

## Qué queda pendiente

- **Definir el correo oficial de soporte.** Sin él, los mensajes
  de /contacto solo se guardan en el navegador de quien escribe
  y nadie los recibe. Cuando se defina: publicar el correo en
  /contacto, cambiar `saveContactMessage()` por un envío real
  (endpoint o servicio de formularios) y quitar la nota de
  “guardado solo en este navegador”.
- Los términos son un texto base razonable para un proyecto
  educativo, no una revisión de un abogado. Si ContaIA empieza a
  cobrar, conviene una revisión legal antes de publicar precios.
- No se tocó nada de pagos, claves, planes ni E2E.

## Cómo probarlo

```bash
cd ~/workspace/contaia-practicas-ia
git checkout muse/actualizaciones
npm install
npm test                 # 363 pruebas
npm run build:vercel     # genera dist/
npm run dev              # http://localhost:3000
```

Probar a mano: abrir `/`, ver el aviso “no son asesoría…” y el
banner de cookies; rechazarlo y comprobar que no vuelve a salir
(`localStorage` → `contaia.cookie-consent` = `rejected`);
abrir `/terminos`, `/cookies`, `/contacto`, `/privacidad` y
`/ayuda`; en `/contacto`, enviar un mensaje y comprobar que
queda en `localStorage` → `contaia.contact-messages`.
