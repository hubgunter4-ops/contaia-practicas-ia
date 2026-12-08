# AGENTS.md — ContaIA (`contaia-practicas-ia`)

Archivo de contexto compartido del proyecto. **Léelo antes de tocar nada.**
Si algo aquí contradice lo que crees saber del repo, manda lo que dice aquí.
Actualiza la sección «Estado actual» en cada cambio que mueva el AV, la base
de pruebas o una decisión pendiente, con fecha.

## Qué es este repo

ContaIA: aplicación web contable en producción en https://contaia.site.
SPA estática + funciones serverless en Vercel. **Producción = `main`.**
Stack: ES modules, Node 24, Vercel. Repo privado `hubgunter4-ops/contaia-practicas-ia`.

Repositorios hermanos (NO están en este repo, no mezclar):
`hubgunter4-ops/contaiaAPP` (app Android Motor IA) y
`hubgunter4-ops/portal-empresa-contaia` (Portal Empresa, browdb.space).

## Estado actual (2026-12-07)

- `main` HEAD `0711efb46` (merge PR #213). `ASSET_VERSION` **160**.
- Rediseños UI/UX fusionados (15 PRs, en orden): #210, #215, #216, #217,
  #218, #219, #220, #221, #222, #223, #208, #211, #206, #209, #213.
- Conflictos de merge (todos estructurales, reparados fusionando `main`
  en la rama desde el editor web): #221, #222 y #223 en `src/styles.css`
  (capas añadidas al final del archivo), #208, #211, #206 y #209 por
  `ASSET_VERSION` (conservar el número mayor), #206 y #209 además por
  capas CSS (`cfdi.css` y `pagos-tabla.css`, conservar ambas).
- CodeQL está en `workflow_dispatch` (solo manual) y bloquea la fusión
  web; las fusiones de esta tanda se hicieron por API.
- Pendientes: **#207** N3b (AV 152 — si fusiona ahora bajaría el AV;
  rebasarlo a 160 antes), **#214** Dependabot (fast-xml-parser
  5.12.0→5.12.1) y **#225** (ContaIA Desktop v2.1 JavaFX, en draft).
  Ninguno se fusiona sin la palabra explícita de Manuel.
- Producción NO actualizada (verificado 2026-12-07 20:47 CST): Vercel aceptó
  4 disparos del Deploy Hook "contaia-main-redeploy" y 3 creaciones manuales,
  pero no creó ningún despliegue de 0711efb46 (AV 160); contaia.site sigue
  sirviendo AV 151 (despliegue 73333e5, PR #212). Reconexión de la integración
  de GitHub en curso; si publica, actualizar de nuevo.
- Suite en `main`: `npm test` = 2784 tests, 2770 pass, **14 fallos
  preexistentes** (medida 2026-12-06, antes de la corrida). Comparar por
  NOMBRE de test, no solo por conteo.
- Turnstile caído en Producción; restaurarlo solo con la palabra de Manuel.
- Pendiente de Manuel: en N3b el importe del PDF se propone como Monto
  de la operación (Registro 3) o como `impPagado` (o ambos).
- La IA remota usa Kimi por el AI Gateway con Gemini como respaldo
  (server-side, `AI_GATEWAY_API_KEY` y `GEMINI_API_KEY` en Vercel
  Production). El servidor limita la respuesta a 450 tokens.

## Reglas del proyecto (no se negocian)

1. **Un solo template**: Complemento de Recepción de Pagos 2.0. No hay
   CFDI, Conciliación, Pólizas, Libro diario ni En blanco como plantillas.
2. **Jerarquía de datos**: Usuario → RFC → sesión. Nada se sube, se ve
   ni se guarda sin sesión activa. Todas las tablas llevan
   usuario + RFC + `sesion_id`.
3. **Supabase solo como backend interno** (rutas `api/pagos/*` del
   servidor). El navegador NUNCA habla directo a Supabase. No es login
   ni herramienta dentro de la app.
4. **Nada se fusiona ni se despliega sin la palabra explícita de
   Manuel.** Los PR se crean; la fusión la decide él. Tampoco se borra
   ni se reintenta un trabajo bloqueado sin su palabra.
5. **Si salta un desvío, corregirlo para que funcione**, no solo
   documentarlo; después seguir con el plan. Un conflicto de merge se
   repara primero y luego se sigue.
6. Trabajo en **pasos pequeños verificables**, con checklist por
   paso/fase y reporte al cierre de fase: problemas, qué se añadió,
   qué se desplegó.
7. **Todo va directo a producción**: solo `main` despliega
   (contaia.site). Los previews de ramas/PR no se usan.
8. **`ASSET_VERSION`**: subirlo en cada cambio visible y verificarlo
   con `node scripts/check-asset-version.mjs origin/main HEAD`.
9. **Híbrido por defecto**; IA solo por decisión de Manuel o sugerida
   cuando el híbrido no puede cumplir la petición.
10. **Las propuestas de Nora siempre llevan vista previa** y nunca se
    aplican solas: Aplicar / Descartar / deshacer. Sin mezclar datos
    entre sesiones ni RFC.
11. **No inventar datos**: de un archivo adjunto se devuelven sus datos
    reales (emisor, folio, fecha, montos); lo ausente se marca
    «no presente en el archivo».
12. Portada: **solo reordenar**, sin tocar diseños ni iconos actuales.
    El tablero del Creador de Pagos es SOLO de esa herramienta.

## Estructura de carpetas

```text
ASSET_VERSION            número de versión de assets (una línea)
vercel.json              Cache-Control: /src/* y /vendor/* 4 h con ?v=; /sw.js y HTML max-age=0
server.js                servidor local (dev)
public/                  index.html, sw.js, vendor/ (jszip, fast-xml-parser)
api/                     funciones serverless: auth/, pagos/[...ruta].js (catch-all),
                         tutor/, health/, tools/, usage/, cfdi/, documents/
scripts/                 build-site.js, check-asset-version.mjs, check-secrets.mjs
src/
  main.js, styles.css, skeleton.js, boot-watchdog.js   shell y arranque
  tools/catalog.js       catálogo de las 11 herramientas
  tablas-hibrido/        isla del Creador de Pagos 2.0: workspace.js, island.js,
                         excel.js, table.js, session-persistence.js,
                         pagos-borrador-remoto.js
  tablas-hibrido/pagos/  motor: core/ (parser, modelo, validaciones V1–V8,
                         normalize, zip), datos/ (parámetros SAT oficiales),
                         nora-archivos.js (carga ZIP/XLSX/CSV/PDF en Nora),
                         nora-propuestas.js, nora-creacion.js, rejilla.js,
                         adapters/, views/
  tutor/                 IA remota: server.js (gateway Kimi + fallback Gemini)
  auth/                  login: POST /api/auth (el servidor llama a Supabase)
  pagos/                 rutas del servidor de Pagos
  cfdi/, diot/, ledger/, reconciliation/, payroll/, monitor/,
  workpapers/, nora/, assistant/, documents/, security/, brand/ ...
tests/                   node --test; fixtures en tests/fixtures/
  fixtures/pagos-demo.zip  lote de prueba: 15 complementos, 11 operaciones,
                           10 documentos, $7,703.45
```

## Comandos

```sh
npm test                  # suite completa (node --test)
npm run build:vercel      # build estático a dist/ (node scripts/build-site.js)
npm run dev               # build + servidor local
node scripts/check-asset-version.mjs origin/main HEAD
node -e "JSON.parse(require('fs').readFileSync('vercel.json','utf8'))"  # validar vercel.json
```

## Lecciones duras (no repetir)

- Las herramientas de lectura de GitHub **IGNORAN el parámetro
  `branch`**: `get_file_contents` usa `ref` (`refs/heads/<rama>`) y
  `list_commits` usa `sha`. Con `branch` devuelven `main` en silencio,
  incluso para ramas inexistentes. Verificar la existencia de una rama
  con `ref`/`sha`.
- Llamadas a la API de GitHub **secuenciales con pausas de 2–3 s**;
  en paralelo provocan HTTP 429 y paro duro. Tras un 429, parar hasta
  que Manuel autorice un nuevo intento.
- Las tarjetas de aprobación de GitHub caducan a los ~30 min sin
  respuesta: la primera llamada de escritura va LO ANTES POSIBLE tras
  la autorización.
- `create_branch` toma `from_branch`, no `sha` (un `sha` se ignora en
  silencio). `push-files` no acepta binarios (PDF/ZIP van por la
  interfaz web). El JSON de `create_pull_request` se construye con un
  script Python en archivo, nunca incrustado en la línea de shell.
- Las copias de trabajo locales viejas NO son `main`: verificar cada
  archivo que se toque contra el `main` real por API o por blob SHA
  antes de editarlo.
- El fetcher público cachea: esperar ~90 s y re-verificar con
  cache-buster. El marcador vivo es `/src/main.js?v=` (no
  `/main.js?v=`, que da 404). La caché del service worker puede servir
  un AV viejo ~25 min: verificar en entorno limpio.
- `mergeable_state: "unstable"` = GitHub Actions bloqueado por
  facturación, no es un conflicto.
- Con varias sesiones bajo un mismo RFC, ninguna se auto-activa
  (contrato, PR #148). Con exactamente una sesión remota, se activa y
  descarga su borrador.

## Datos de prueba y cuentas

- Lote de prueba: `tests/fixtures/pagos-demo.zip`
  (15 complementos, 11 operaciones, 10 documentos, $7,703.45).
- Cuenta de pruebas: `hubgunter4@gmail.com`. Sesiones
  «Prueba Paso 8», «Prueba Aislamiento» y «Q» (remota, nunca creada
  por la isla: **no borrar**). El perfil AAA no tiene sesiones.
- **Datos fiscales reales de Manuel (ZIP de 1,828 XML): solo uso
  local.** Nunca subirlos a GitHub ni citar emisores, folios o montos.
  Ojo: solo 161 pagos únicos, cada uno repetido 4 veces (644 contados);
  los totales salen multiplicados por 4 y la V3 marca ~955 «repetida».
