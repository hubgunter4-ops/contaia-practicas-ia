# Modo local de Nora (tutor sin modelo)

Nora puede funcionar sin ningún modelo de IA ni llamada de red. Es un motor
por reglas en `src/tutor/local-tutor.js`: detecta la intención por palabras
clave y sinónimos, responde desde una base de conocimiento redactada
(México) y calcula con tablas fiscales. La ruta con modelo (OpenAI /
Anthropic vía Vercel AI Gateway) sigue intacta y no se eliminó nada de ella.

## Cómo se activa

No necesita configuración ni claves.

- **Automático (fallback):** si `/api/tutor/config` no devuelve ningún
  proveedor remoto, o si el backend no responde, Nora arranca en
  **Modo local · sin modelo**. Es el comportamiento por defecto en
  desarrollo local sin `.env` y en GitHub Pages sin backend.
- **Manual (seleccionable):** cuando sí hay proveedores remotos, el panel
  de Nora muestra un selector **Modo** con las opciones remotas y
  **Local · sin modelo**. Cambiar de modo no recarga la página.
- **Indicador:** cuando el modo local está activo, el panel muestra el
  distintivo `Modo local · sin modelo` junto al estado de Nora, y en la
  conversación abierta el estado dice lo mismo. La nota de documentos
  cambia para avisar que en modo local los documentos adjuntos no se
  leen ni se envían.

El modo local también se usa en los asistentes de Diario y DIOT, porque
ambos llaman a `requestTutorReply()` con el proveedor seleccionado.

## Qué sabe hacer

- **Base de conocimiento: 18 temas de México**, cada uno con respuesta
  redactada y fundamento: RESICO, IVA, ISR de sueldos, CFDI, declaración
  anual, deducciones personales, aguinaldo, PTU, e.firma, retenciones,
  nómina, DIOT, conciliación bancaria, balanza de comprobación, pólizas,
  opinión de cumplimiento (32-D), contabilidad general y el propio curso.
- **Calculadoras:**
  - ISR RESICO (LISR Art. 113-E): 1.00% hasta $25,000; 1.10% hasta
    $50,000; 1.50% hasta $83,333.33; 2.00% hasta $208,333.33; 2.50%
    hasta $291,666.67 mensuales. Tope anual: $3,500,000. La tasa se
    aplica sobre el total de ingresos del mes.
  - IVA: agregar o desglosar al 16%, 8% o 0%.
  - ISR mensual de sueldos (LISR Art. 96): cuota fija + porcentaje
    sobre el excedente del límite inferior.
- **Flujos guiados:** si falta un dato, lo pregunta en vez de inventarlo
  (por ejemplo, `¿cuánto ISR pago en RESICO?` → pide el monto del mes;
  luego basta escribir `30000`). Si no entiende, no inventa: ofrece la
  lista de temas que sí sabe.
- **Sin red:** todo corre en el navegador. No se envían preguntas, datos
  ni documentos a ningún proveedor.

Ejemplo verificado:

```
> resico 30000
Con $30,000.00 de ingresos en el mes, tu ISR en RESICO es de $330.00.

Desglose: tasa 1.10% sobre $30,000.00 (tramo $25,000.01 a $50,000.00
mensuales, LISR Art. 113-E).
Proyección anual si mantienes ese ingreso: $360,000.00.
```

## Cómo añadir un tema nuevo

Edita `LOCAL_TOPICS` en `src/tutor/local-tutor.js`. Cada entrada es:

```js
{
  id: "mi_tema",            // único, en minúsculas
  title: "Mi tema",
  keywords: ["mi tema", "sinónimo", "palabra clave"],  // sin acentos: se normalizan solos
  answer: "Respuesta redactada, con fundamento y la advertencia de verificar la norma vigente.",
  followUp: "Pregunta siguiente que se le hace al usuario.",
}
```

Reglas para que se detecte bien:

- Pon primero las frases completas (`"declaración anual"`) y luego las
  palabras sueltas; las frases puntúan más.
- No repitas una palabra clave que ya pertenezca a otro tema, o el
  primer tema con mayor puntaje ganará.
- Si el tema es una calculadora, añade además una intención en
  `detectIntent()` y su función en el bloque de calculadoras, con su
  prueba correspondiente (ver abajo).

Después de añadirlo, corre `npm test` y prueba la frase en el chat.

## Cómo añadir una calculadora

1. Escribe la función pura en `src/tutor/local-tutor.js` (recibe números,
   devuelve un objeto con el resultado y el desglose; lanza `Error` con
   un mensaje claro si el monto no es válido).
2. Añade su intención en `detectIntent()` (palabras clave + cuándo se
   activa: solo con monto o pista de cálculo, para que una pregunta
   conceptual como "¿qué es el IVA?" devuelva el tema y no la
   calculadora).
3. Añade el caso en `runCalculator()` dentro de `createLocalTutor()` y
   su formato de respuesta (`format*`).
4. Añade pruebas en `tests/local-tutor.test.js`, con al menos un caso
   de borde de cada tramo.

## Pruebas

```bash
npm test                          # suite completa (node --test)
node --test tests/local-tutor.test.js   # solo el tutor local
npm run build:vercel              # build estático a dist/
```

`tests/local-tutor.test.js` cubre: el proveedor local en el selector,
los 18 temas, los tramos de RESICO (incluido el tope de $291,666.67),
IVA agregar/desglosar (16%, 8%, 0%), ISR de sueldos ($10,000 →
$770.90 de ISR), detección de intención, el flujo guiado
(pregunta sin monto → número → cálculo) y el caso "no entiendo".

## Límites (honestos)

- **No entiende lenguaje libre complejo.** Solo reconoce las palabras
  clave y sinónimos de su base. Una pregunta rara o muy larga caerá en
  la respuesta de "no encontré", con la lista de temas.
- **No verifica normas en tiempo real.** Las respuestas y tasas son las
  redactadas en el código; si cambia la ley, hay que actualizar
  `LOCAL_TOPICS` y las tablas. Cada respuesta pide verificar la norma
  vigente y consultar a un contador para casos reales.
- **No lee documentos.** En modo local, un PDF o CSV adjunto no se
  procesa: el tutor lo indica en la nota del panel.
- **No guarda historial.** El flujo guiado vive solo mientras la pestaña
  está abierta, igual que el resto de Nora.
- **No es asesoría profesional.** Es orientación educativa, como el resto
  del laboratorio.

## Archivos implicados

- `src/tutor/local-tutor.js` — motor, base de conocimiento y calculadoras.
- `src/tutor/api.js` — `LOCAL_PROVIDER`, `withLocalProvider()` y la
  rama local de `requestTutorReply()` (sin `fetch`).
- `src/main.js` — `initializeTutorConfig()` añade el modo local y usa
  el fallback; el panel y la conversación abierta muestran el distintivo.
- `src/styles.css` — estilo del distintivo `.tutor-local-badge`.
- `tests/local-tutor.test.js` — pruebas unitarias.
- `README.md` — sección "Modo local de Nora (sin modelo)".
