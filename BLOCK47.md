# Bloque 47 — Validador de CFDI ante el SAT

## Qué se hizo

El analizador CFDI ahora puede consultar el estado de cada comprobante
en el web service público del SAT (`ConsultaCFDIService`): Vigente o
Cancelado. La consulta es pública — no requiere PAC, e.firma, contraseña
ni permiso del SAT — y confirma que el folio fue autorizado y su estado
actual, **no que los importes estén bien**. Ese matiz queda escrito en la
ficha del CFDI, en el analizador y en la FAQ.

### Servidor: `POST /api/cfdi/validar`

- Recibe `{ uuid, rfcEmisor, rfcReceptor, total, sello | selloFin }`.
  Valida UUID con guiones (8-4-4-4-12 hex), RFC 12–13 caracteres con el
  formato habitual y total numérico > 0; si algo falla responde 400 con
  mensaje en español y **no llama al SAT**.
- Arma la expresión impresa del SAT
  `?id={uuid}&re={rfcEmisor}&rr={rfcReceptor}&tt={total con 6 decimales}&fe={últimos 8 del sello}`
  y la envía por POST SOAP 1.1 a
  `https://consultaqr.facturaelectronica.sat.gob.mx/ConsultaCFDIService.svc`,
  operación `Consulta`, `Content-Type: text/xml; charset=utf-8`,
  `SOAPAction: http://tempuri.org/IConsultaCFDIService/Consulta`.
- Devuelve `{ codigoEstatus, estado, esCancelable, estatusCancelacion,
  validacionEfos, consultadoEn }`, con `estado` en
  `Vigente | Cancelado | No encontrado | null`.
- Si el SAT no responde, tarda más de 15 s, devuelve HTTP de error o un
  XML sin los campos de la consulta, responde **502
  `{ error: "sat_sin_respuesta" }`** con mensaje claro; nunca cuelga la
  petición ni inventa un estado.
- **Límite: 30 peticiones / 10 min por IP** (`cfdiValidar` en
  `src/security/rate-limit.js`, igual que el planner). Sin autenticación
  de usuario; nada se guarda en Supabase.
- El sello completo nunca se guarda: el servidor solo usa sus últimos 8
  caracteres (`fe`) y el cuerpo tiene tope de 16 KB.

### UI en el analizador CFDI (solo con sesión, nunca en la demo pública)

- Columna «Validación SAT» en la tabla de facturas: botón **«Validar
  ante el SAT»** por CFDI, y barra superior con **«Validar lote ante el
  SAT (N)»**.
- El lote valida de uno en uno, con **600 ms de pausa** entre llamadas y
  progreso visible; **máximo 25 por corrida** (el límite del endpoint es
  30/10 min por IP) y avisa si quedan pendientes para repetir.
- Estados: **Vigente** (verde), **Cancelado** (rojo), **No encontrado**
  (gris + nota «un CFDI recién emitido puede tardar en aparecer en el
  SAT; reintenta más tarde»), **SAT sin respuesta** (ámbar + Reintentar).
  Sin sello en el XML, el botón no aparece («Sin sello en el XML»).
- **Caché en sessionStorage** (patrón del Bloque 37, ámbito por usuario,
  clave `contaia.cfdi.sat-validations.v1`, tope 500 entradas): un UUID ya
  validado no se vuelve a consultar salvo Reintentar. Solo se cachean
  resultados reales; `sin_respuesta` no se guarda. Se borra al cerrar
  sesión, cambiar de usuario o pulsar «Quitar resultado».
- La demo de la landing (CFDI ficticio A-7) no usa el workspace, así que
  no muestra ningún botón de validación por construcción.

### Parser y persistencia

- El parser extrae `Sello` y `selloFin` (últimos 8 caracteres) de cada
  CFDI. El sello completo vive solo en memoria: se excluye del guardado
  en sessionStorage (`session-persistence.js`) y del guardado en
  Supabase (`buildStoredAnalysis` en `analysis.js`); `selloFin` sí
  persiste, porque es lo único que necesita un Reintentar y no sirve
  para firmar nada por sí solo.

### Textos actualizados

- Ficha del CFDI en `src/tools/catalog.js`: pasos, `verifies` y `notDoes`
  (ahora «No emite dictámenes; la validación ante el SAT confirma el
  estado del folio, no que los importes estén bien»).
- `src/main.js`: nota de la herramienta CFDI, FAQ «¿Qué incluye ContaIA
  Herramientas?» y tarjeta «Tu criterio primero» en /privacidad.
- `src/cfdi/workspace.js`: límite del análisis y pie del analizador.
- Intencionadamente **sin tocar**: los «No valida ante el SAT» de
  Monitor, DIOT, Pólizas y Libro diario (esas herramientas siguen sin
  validar) y el alcance del Asistente (`src/cfdi/ai/cfdi-tools.js`).

## Archivos tocados

- Nuevos: `src/cfdi/sat-validation.js` (módulo puro: validación de
  entrada, expresión impresa, sobre SOAP, parseo SOAP, caché de sesión,
  HTML de la celda), `api/cfdi/validar.js` (envoltorio Vercel),
  `tests/cfdi-validar.test.js`.
- `server.js` (ruta `/api/cfdi/validar`), `src/cfdi/server.js`
  (`handleCfdiValidar`), `src/security/rate-limit.js`
  (`cfdiValidar: 30/10 min`), `vercel.json` (`api/cfdi/validar.js`,
  `maxDuration: 20`).
- `src/cfdi/parser.js` (`sello`/`selloFin`), `src/cfdi/workspace.js`
  (columna SAT, barra de lote, caché, manejadores de clic),
  `src/cfdi/session-persistence.js` y `src/cfdi/analysis.js` (el sello
  completo no se persiste), `src/cfdi/cfdi.css` (badges y barra SAT).
- `src/main.js` (textos + borrado del caché al cerrar sesión),
  `src/tools/catalog.js` (ficha CFDI).
- Tests: `tests/cfdi-parser.test.js` (extracción del sello) y
  `tests/block15-scroll-bounce.test.js` (la aserción fijaba el texto
  viejo «No valida ante el SAT» de la ficha CFDI; ahora fija el texto
  nuevo de la Block 47).

## Decisiones

- **Límite 30/10 min por IP**, igual que el planner: el servicio del SAT
  es público pero lento y un lote grande valida de uno en uno. El
  helper compartido lo permitía exacto, así que no hubo que aproximar.
- **Timeout 15 s** (AbortSignal.timeout): el SAT a veces tarda; más de
  eso es `sat_sin_respuesta` (502), no un cuelgue.
- **Total con 6 decimales** en `tt`, como pide el SAT para esta
  consulta.
- **El sello se acepta completo o solo sus últimos 8** (`sello` o
  `selloFin` en el cuerpo): el navegador manda el completo si lo tiene
  en memoria; un Reintentar tras restaurar la sesión manda solo los 8
  guardados.
- **El lote se limita a 25 por corrida**: deja margen bajo el límite de
  30/10 min por IP para validaciones individuales en la misma ventana.
- **El estado «No encontrado» se deriva de cualquier `Estado` distinto
  de Vigente/Cancelado cuando hay `CodigoEstatus`**: el SAT responde
  «No Encontrado» con ese texto; si no hay `CodigoEstatus` no hay nada
  que interpretar y se devuelve 502.

## Verificación hecha

- `npm test`: **888/888 en verde** (11 tests nuevos en
  `tests/cfdi-validar.test.js`: Vigente, Cancelado, No encontrado,
  timeout/error HTTP/falla SOAP → 502, 400 por UUID/RFC/total/sello
  inválidos sin llamar al SAT, límite 30/10 min, caché de sesión,
  celda de validación; + 1 test nuevo de extracción del sello en el
  parser). El SAT real **nunca** se llama en los tests (fetch mockeado).
- `npm run build:vercel`: en verde; el bundle del parser incluye
  `selloFin`.
- Prueba de humo del servidor local (puerto 3456, ya apagado): UUID
  inválido → 400 con mensaje; cuerpo válido → 502 `sat_sin_respuesta`
  (el SAT no responde desde este sandbox, como estaba documentado);
  OPTIONS → 204.

## Pendiente de verificación en vivo (NO verificado contra el SAT)

Desde esta VM los hosts `*.facturaelectronica.sat.gob.mx` no responden
(el POST SOAP agota el timeout; `sat.gob.mx` sí responde 200). Es un
bloqueo de red del entorno, no del servicio. **El llamado real al SAT
solo puede verificarse desde producción, tras el despliegue.**

Cómo verificarlo (después de desplegar):

```bash
curl -s -X POST https://contaia.site/api/cfdi/validar \
  -H "Content-Type: application/json" \
  -d '{"uuid":"11111111-1111-4111-8111-111111111111","rfcEmisor":"AAA010101AAA","rfcReceptor":"BBB010101BBB","total":1160,"selloFin":"01234567"}'
```

El UUID es el ficticio de la demo A-7: debe devolver **200 con
`estado: "No encontrado"`**, lo que prueba el circuito completo
(endpoint → SAT → parseo → JSON). Después, en la app con sesión, subir
un CFDI real y pulsar «Validar ante el SAT»: debe mostrar Vigente (o
Cancelado si lo está) con la fecha de consulta, y el lote debe validar
de uno en uno con progreso.
