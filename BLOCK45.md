# Bloque 45: textos coherentes y confiables en toda la web

Solo copy visible al usuario. Sin cambios funcionales, sin estructura
nueva y sin tocar el curso/clases (congelado por decisión del usuario):
en Aprende solo se corrigió wording contradictorio.

## Qué se corrigió (auditoría en el código, no solo en el barrido)

1. **Diez módulos, no nueve capítulos**: «nueve capítulos» ya no existía
   en el código actual (héroe, tarjeta de Aprende, ficha y FAQ decían
   diez módulos). Queda test de regresión que lo prohíbe.
2. **Siete pasos, nueve herramientas**: el encabezado decía «Siete
   pasos, en orden» y mostraba 9 tarjetas. Ahora dice «Siete pasos,
   nueve herramientas» y la copia explica que el paso 4 reúne Pólizas
   y Libro diario y el paso 7 reúne Nómina y Monitor. No se inventaron
   pasos nuevos; «Paso N de 7» se mantiene.
3. **Términos §2**: Nómina y Monitor ya no van juntos. Nómina «no
   existe todavía como módulo»; el Monitor es «revisión local» y
   muestra las alertas y vencimientos reales de la sesión, sin inventar
   alertas, sin validar ante el SAT ni presentar declaraciones.
4. **Tarjeta de Nómina**: el cierre del flujo ahora es por herramienta.
   La tarjeta de Nómina dice solo «Nómina sigue en preparación»; la
   frase combinada con el Monitor quedó solo en la ficha y la tarjeta
   del Monitor y en la introducción del flujo, donde es contexto
   correcto.
5. **Papeles**: ficha, catálogo y panel dicen lo mismo — Fase 1 real en
   el navegador, solo en sesión, sin XLSX, sin auditoría ni caja, con
   etiqueta Demo hasta la Fase 2. La demo con datos ficticios sigue
   como modo «Práctica». Los códigos internos WP0–WP5 y E2–E6 ya no
   aparecen en copy visible.
6. **Asistente**: «ASISTENTE ABIERTO · NORA» pasa a «ASISTENTE · NORA»;
   en toda la web es «Asistente de Nora» y la ficha dice «Requiere
   cuenta». El botón ya pedía crear cuenta; ahora ficha y botón
   coinciden.
7. **Insignias**: una sola taxonomía — Listo, Revisión local, Demo, En
   preparación. «Demo disponible» pasa a «Demo»; los tres contadores
   («2 operativa», «2 lista», «2 Listo») quedan en «2 Listo · 5
   revisión local · 1 demo · 1 en preparación».
8. **Contacto**: sin correo inventado. El formulario y /terminos §9
   dicen que el mensaje se guarda solo en este navegador y que hoy no
   se puede responder por correo; ya no se promete que el formulario
   enviará el mensaje cuando se publique el canal.
9. **Ayuda**: la ruta /ayuda sí existe. El pie de las fichas
   /descripcion/* ahora la enlaza, como el resto de la web.
10. **Hashes de visitante**: #cfdi, #nora, #clases y #herramientas
    muestran un aviso en la portada («esa sección vive dentro de la
    app y requiere iniciar sesión») con enlace a su ficha pública y al
    registro, sin muro agresivo.
11. **404 de fichas**: /descripcion/asistente-ia → /descripcion/asistente
    y /descripcion/papeles → /descripcion/papeles-trabajo, con 301 en
    vercel.json, en server.js (local) y normalización en el router del
    SPA. Verificado en local: 301 a la ruta real; /descripcion/cfdi y
    / devuelven 200.
12. **«Lo que hace»**: Papeles entra en «Qué hace» con su alcance real
    de Fase 1 (antes solo aparecía en «Qué NO hace»).
13. **Hallazgos extra de la auditoría**:
    - La landing y la FAQ decían que «Contabilidad requiere conexión»,
      contradiciendo que Pólizas es revisión local sin conexión. Ahora
      ambas listan el estado real de cada herramienta.
    - La copia del flujo estaba repetida palabra por palabra en la
      landing y en el panel de Herramientas; la del panel se reescribió.
    - «Crea tu cuenta gratis» aparecía 3 veces en la landing; queda
      una sola vez, en la tarjeta de registro.
    - Pólizas y Libro diario repetían «con confirmación / Falta:
      contabilizar, exportar y guardar»; ahora dicen «guardar fuera
      de la sesión» con los mismos términos en toda la web.

## Verificación

- `npm test`: 868/868 en verde (antes 842 en Bloque 43 + Bloque 44;
  12 tests nuevos en tests/block45-copy.test.js).
- `npm run build:vercel`: en verde.
- Redirecciones verificadas en local con el servidor apagado después.

## Pendiente por decisión del usuario

- Correo oficial de soporte: sigue sin existir; el contacto depende
  solo del formulario local.
- Nómina: sigue sin módulo; su alcance (si se construye) no está
  definido.
- Papeles Fase 2 (XLSX, auditoría, caja, guardar fuera de sesión):
  sigue pendiente.
