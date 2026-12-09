# ContaIA · Verificación final del .exe en Windows (Fase 5)

Guion para la máquina Windows. Todo lo que se pudo verificar sin
Windows/Electron ya está en verde en local (82/82 tests:
`tests/exe-fase5-verificacion-final.test.js` 9/9 + Fases 1–4 y
descargas 73/73). Lo de abajo es lo que **solo** se puede hacer en
Windows y detiene la Release si algo sale en rojo.

## 0. Preparación (antes del primer build)

En la raíz del repo, en Windows 10/11 con Node 24:

```bat
npm install -D electron
```

- Electron no se instala solo con electron-builder y no va en
  `package.json` (para no engordar el `npm install` de Vercel).
- better-sqlite3 es el driver de producción (`sqlite-driver.js`) y
  YA es dependencia de producción en `package.json` (decisión
  2026-12-09): `npm ci` la instala y electron-builder la empaqueta
  con el .exe (`files` + `asarUnpack` del .node). En local los tests
  usan `node:sqlite`, sin dependencias nativas.
- Inno Setup 6 instalado (`ISCC.exe` en
  `C:\Program Files (x86)\Inno Setup 6\ISCC.exe`).

Generar el sitio estático (imprescindible antes del build: `dist/` es
gitignored y no existe en un checkout limpio, y electron-builder
empaqueta `dist/**/*`, la interfaz web que `main.js` sirve por el
protocolo `contaia://`). Sin este paso el instalador saldría sin
interfaz. El workflow de GitHub Actions ya hace este paso; en la
máquina Windows hay que hacerlo a mano:

```bat
npm run build:vercel
```

Build en dos pasos (electron-builder NO tiene target `inno`):

```bat
npm run build:exe
```

1. `npx electron-builder --config electron-builder.beta.yml --win dir`
   → app desempaquetada en `beta\build\app\dist\win-unpacked`.
2. `"C:\Program Files (x86)\Inno Setup 6\ISCC.exe" beta\build\app\installer.iss`
   → `Contaia-Setup-0.1.0-beta.1.exe` en `beta\build\app\dist\`.

- `electron-builder.beta.yml` lleva `npmRebuild: false`: no hay nada
  que reconstruir. better-sqlite3 v13 es N-API (Node-API 10) y trae
  sus binarios precompilados dentro del paquete; el mismo .node carga
  bajo Node 24 y bajo Electron 45, y v13 trae `gypfile: false`. El
  rebuild era el principal sospechoso del fallo del paso 9 del
  workflow en ~22 s (exit 1) de las ejecuciones #1 y #2 (2026-12-09,
  sin log accesible: la descarga de logs da 403). El workflow guarda
  ahora la salida del build en `build-exe.log` y la sube como
  artefacto si falla, para poder leer el error exacto.

> **Decisión aplicada 2026-12-09 (Manuel):** better-sqlite3 es
> dependencia de producción y viaja empaquetada con el .exe
> (`files` + `asarUnpack` del .node en `electron-builder.beta.yml`).
> El recorrido 5.2 ya no se detiene al crear el primer contador por
> el driver: si la app mostrara «better-sqlite3 no está disponible»,
> es un punto en rojo (regresión del empaquetado), no un pendiente.

## 5.1 Instalación en equipo limpio

Equipo sin ContaIA instalada y sin carpeta de datos previa.

- [ ] Ejecutar el instalador: SmartScreen avisa "editor desconocido"
  (esperado: beta sin firmar) y el instalador muestra su propio
  aviso "Sin firmar · beta interna, solo pruebas".
- [ ] La pantalla "Carpeta de datos" muestra por defecto
  `%APPDATA%\ContaIA\` y el botón Examinar.
- [ ] Cambiar la carpeta a `D:\ContaIA-Data`: instala sin errores.
- [ ] Probar rutas rechazadas: vacía, raíz `C:\`, `Program Files`,
  `Windows` y una carpeta sin permiso de escritura → el instalador
  rechaza con mensaje y no instala.
- [ ] Tras instalar, existe `HKCU\Software\ContaIA\DataPath` con la
  ruta elegida y `%APPDATA%\ContaIA\config.json` con
  `{"dataPath": "..."}`.
- [ ] Desinstalar: los datos y el puntero DataPath NO se borran.
- [ ] Reinstalar: propone la ruta anterior como defecto, no la resetea.

## 5.2 Recorrido de contador

Con el .exe instalado, en el equipo limpio:

1. Abrir el .exe: aparece la pantalla de inicio, no el tablero.
2. Crear contador (PIN opcional de 4 dígitos) → crear RFC válido
   (12/13, patrón SAT) → crear sesión "Jul 2026".
3. Cargar XML (o ZIP) de comprobantes.
4. Recorrer General, Periodo, Detalle, Registro y Resumen.
5. Exportar a Excel y abrirlo fuera del .exe.

Valores esperados con la fixture de referencia (capturas de
Contador Digital DM IA, solo referencia de layout/datos):

- General Jun 2026: 112 emitidas, 19 recibidas, subtotal
  $58,311.72, total $67,641.50.
- Periodo Jul 2026: cobrado $1,460.25, pagado $395.56.

**Salvedad verificada (Fase 3):** en el repo no existe ninguna
vista "General Jun 2026 / Periodo Jul 2026" — esas pantallas son de
Contador Digital, solo referencia. La Fase 3 filtra la vista real
del Analizador CFDI. El IVA $153.74, el ISR $334.41 y el flujo
$1,064.69 de las capturas **no tienen fórmula en el código** y no
se pueden reproducir desde el repo: no se verifican en Windows
como cifras exactas, solo se comprueba que el Periodo muestra
cobrado, pagado e IVA trasladado 16% de la sesión activa.

## 5.3 Cierre y reapertura

- [ ] Con la sesión "Jul 2026" abierta y un borrador editado,
  cerrar con la X.
- [ ] Reabrir: aparece "Continuar donde quedaste" con el mismo
  contador, RFC y sesión, los mismos filtros y pestaña, y el
  borrador intacto.
- [ ] Repetir con un segundo contador/RFC: al reabrir, vuelve a la
  última sesión activa, no a otra.

## 5.4 Batería de aislamiento (en la app instalada)

- [ ] Crear un segundo RFC (con licencia de Pruebas 1 de 1 no se
  puede crear un segundo RFC en el mismo equipo: la batería de dos
  RFC se hace con dos equipos o con licencia que lo permita; lo que
  se verifica en local ya cubre la capa de datos).
- [ ] Con dos RFC y dos sesiones: ningún CFDI, pago, concepto ni
  borrador de un RFC aparece en el tablero del otro; cambiar de
  sesión guarda la anterior y abre la lista del nuevo RFC.
- [ ] Sin sesión activa no se muestra ningún número, ni ceros.

## 5.5 Release v0.1.0-beta.2 — procedimiento (NO ejecutar sin la palabra de Manuel)

Puerta: cualquier punto en rojo arriba detiene la Release.
La beta.1 **no se borra nunca**.

1. En la máquina Windows, tras el build en dos pasos, calcular el
   hash real del instalador nuevo:
   ```bat
   certutil -hashfile beta\build\app\dist\Contaia-Setup-0.1.0-beta.2.exe SHA256
   ```
   (o `sha256sum` en Git Bash). Anotar nombre, tamaño en bytes y
   SHA-256.
2. Actualizar `src/downloads/downloads.js`: `BETA_VERSION`,
   `BETA_INSTALLER_FILENAME`, `BETA_INSTALLER_FILE` (href,
   externalHref, `sizeBytes`, `sha256`) y el nombre del asset en
   `installer.iss` (`OutputBaseFilename`) a la vez. Nunca inventar
   un hash ni un tamaño: sin sha256 real de 64 hexadecimales el
   enlace no se muestra.
3. Crear la Release `v0.1.0-beta.2` en GitHub (prerelease, como la
   beta.1) con el `.exe` como asset.
4. Verificar con sesión iniciada (Supabase Auth) que el enlace de
   Descargas muestra nombre, tamaño y SHA nuevos y descarga el
   asset; sin sesión el enlace sigue sin revelarse.
5. Solo entonces se considera desplegada la beta.2. Rollback: no
   publicar la Release; la beta.1 sigue siendo la vigente.
