// Fase 3, Paso 7 — Tabla libro_diario: el asiento derivado, con
// referencia al pago.
//
// La migración `supabase/migrations/20261125120000_pagos.sql` añade
// `public.libro_diario` tras `public.pagos_documentos` (Paso 6),
// `public.pagos_operaciones` (Paso 5), `public.pagos_complementos`
// (Paso 4), `public.pagos_uploads` (Paso 3), `public.pagos_sesiones`
// (Paso 2) y `public.empresas` (Paso 1): una fila por línea del
// asiento derivado de cada pago (Debe a Bancos por el monto, Haber a
// Clientes por el mismo monto, fecha igual a fecha_pago). La
// partición es usuario + RFC + sesión, y los dos índices son la
// consulta por jerarquía y periodo y la consulta por folio.
//
// El punto del paso: todo asiento de pago nace referenciado o no
// nace. `referencia_id` es FK a `pagos_operaciones` y NOT NULL: una
// FK anulable NO rechaza NULL en Postgres, así que la lectura
// literal del plan (FK sin NOT NULL) no pasaría su propia
// verificación inmediata (un asiento sin referencia a operación debe
// ser rechazado cuando referencia_tipo es 'pago'). El NOT NULL es la
// corrección funcional que exige la regla de Manuel, no un desvío:
// sin él, la tabla aceptaría el asiento huérfano que el plan quiere
// evitar. `referencia_tipo` lleva default 'pago', el valor que
// ordena el plan, sin CHECK que lo fije: el Paso 17 ("No se genera
// ningun asiento de conceptos que no sean pagos en esta fase")
// anticipa otros conceptos en fases posteriores, y un CHECK los
// bloquearía.
//
// Sin UNIQUE: cada operación genera dos filas (Debe y Haber) con la
// misma referencia_id, así que un UNIQUE sobre referencia_id rompería
// el modelo; la idempotencia es trabajo del generador (Paso 17), que
// comprueba por referencia_id si el asiento de esa operación ya
// existe en esa sesión antes de insertar. Sin CHECK de Debe = Haber:
// el cuadre es entre las filas del asiento y por periodo (spec §13:
// "suma Debe = suma Haber; un descuadre bloquea el cierre del lote"),
// y se verifica al generar y al cerrar, no en la tabla. No se genera
// ningún asiento en este paso: solo la tabla.
//
// Este test fija el contrato del SQL en el archivo: columnas, tipos
// y orden, las FK a sesión y operación, el default 'pago', el NOT
// NULL de referencia_id, la ausencia de UNIQUE sobre la referencia
// y los dos índices. No fija el contenido de ningún asiento real.
//
// La verificación conductual del plan (insertar un asiento sin
// referencia con referencia_tipo 'pago' debe fallar; insertar uno
// con referencia a una operación existente debe funcionar; insertar
// con referencia a una operación inexistente debe fallar por FK)
// necesita un proyecto Postgres de prueba y NO se puede correr aquí:
// no hay Postgres local y el conector Supabase disponible es solo
// Management API. Esa verificación queda como paso manual pendiente
// con los comandos exactos en el PARCHE del paso.
//
// Los nombres de prueba son genéricos: ninguna cifra de la fixture
// del video aparece aquí.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const MIGRACION = "supabase/migrations/20261125120000_pagos.sql";
const sql = readFileSync(join(root, MIGRACION), "utf8");

// El cuerpo de la tabla, para las aserciones que no deben mirar el
// resto del archivo (el encabezado habla de "referencia" en prosa).
const bloqueLibro = sql.match(
  /create table public\.libro_diario \((.*?)\);/s,
);
assert.ok(bloqueLibro, "la migración debe crear public.libro_diario");
const cuerpo = bloqueLibro[1];

test("libro_diario se crea después de sus seis tablas padre", () => {
  const idxEmpresas = sql.indexOf("create table public.empresas (");
  const idxSesiones = sql.indexOf("create table public.pagos_sesiones (");
  const idxUploads = sql.indexOf("create table public.pagos_uploads (");
  const idxComplementos = sql.indexOf(
    "create table public.pagos_complementos (",
  );
  const idxOperaciones = sql.indexOf(
    "create table public.pagos_operaciones (",
  );
  const idxDocumentos = sql.indexOf(
    "create table public.pagos_documentos (",
  );
  const idxLibro = sql.indexOf("create table public.libro_diario (");
  assert.ok(idxEmpresas >= 0, "empresas existe (Paso 1)");
  assert.ok(idxSesiones >= 0, "pagos_sesiones existe (Paso 2)");
  assert.ok(idxUploads >= 0, "pagos_uploads existe (Paso 3)");
  assert.ok(idxComplementos >= 0, "pagos_complementos existe (Paso 4)");
  assert.ok(idxOperaciones >= 0, "pagos_operaciones existe (Paso 5)");
  assert.ok(idxDocumentos >= 0, "pagos_documentos existe (Paso 6)");
  assert.ok(idxLibro >= 0, "libro_diario existe (Paso 7)");
  assert.ok(
    idxEmpresas < idxSesiones &&
      idxSesiones < idxUploads &&
      idxUploads < idxComplementos &&
      idxComplementos < idxOperaciones &&
      idxOperaciones < idxDocumentos &&
      idxDocumentos < idxLibro,
    "la FK exige que las tablas padre existan antes: empresas, sesiones, cargas, complementos, operaciones, documentos, libro",
  );
  assert.doesNotMatch(sql, /create table public\.pagos_borradores/);
  assert.doesNotMatch(sql, /insert into/i, "sin datos sembrados");
});

test("columnas, tipos y valores por defecto de libro_diario, en el orden del plan", () => {
  const orden = [
    "id uuid primary key default gen_random_uuid()",
    "usuario_ref text,",
    "sesion_id uuid references public.pagos_sesiones(id),",
    "rfc text,",
    "fecha date,",
    "cuenta text,",
    "concepto text,",
    "debe numeric(18,2),",
    "haber numeric(18,2),",
    "referencia_tipo text default 'pago',",
    "referencia_id uuid not null references public.pagos_operaciones(id),",
    "folio text,",
    "created_at timestamptz not null default now()",
  ];
  let desde = -1;
  for (const columna of orden) {
    const idx = cuerpo.indexOf(columna);
    assert.ok(idx >= 0, `libro_diario lleva ${columna}`);
    assert.ok(idx > desde, `${columna} va después de la columna anterior`);
    desde = idx;
  }
  assert.match(cuerpo, /debe numeric\(18,2\)/);
  assert.match(cuerpo, /haber numeric\(18,2\)/);
  assert.doesNotMatch(cuerpo, /debe (text|real|double|float)/);
  assert.doesNotMatch(cuerpo, /haber (text|real|double|float)/);
  assert.doesNotMatch(cuerpo, /empresa_id/, "el plan no lista empresa_id aquí");
  assert.doesNotMatch(cuerpo, /upload_id/, "el plan no lista upload_id aquí");
  assert.doesNotMatch(cuerpo, /complemento_id/, "el plan no lista complemento_id aquí");
});

test("sesion_id y referencia_id son FK a sus tablas padre", () => {
  assert.match(
    cuerpo,
    /sesion_id uuid references public\.pagos_sesiones\(id\)/,
    "todo asiento queda rastreable hasta su sesión",
  );
  assert.match(
    cuerpo,
    /referencia_id uuid not null references public\.pagos_operaciones\(id\)/,
    "todo asiento queda rastreable hasta el Pago que lo origina",
  );
});

test("referencia_tipo lleva default 'pago', el valor que ordena el plan", () => {
  assert.match(
    cuerpo,
    /referencia_tipo text default 'pago',/,
    "el tipo de referencia es 'pago': el asiento deriva de un pago",
  );
  assert.doesNotMatch(
    cuerpo,
    /check \(referencia_tipo = 'pago'\)/,
    "sin CHECK que fije el tipo: el Paso 17 anticipa conceptos que no sean pagos en fases posteriores",
  );
});

test("referencia_id es NOT NULL: un asiento de pago sin referencia es rechazado", () => {
  assert.match(
    cuerpo,
    /referencia_id uuid not null references public\.pagos_operaciones\(id\)/,
    "todo asiento de pago nace referenciado o no nace",
  );
  assert.doesNotMatch(
    cuerpo,
    /referencia_id uuid references public\.pagos_operaciones\(id\)/,
    "sin FK anulable: una FK no rechaza NULL en Postgres y la verificación del plan exige el rechazo",
  );
});

test("sin UNIQUE sobre referencia_id: dos filas por operación, Debe y Haber", () => {
  assert.doesNotMatch(
    cuerpo,
    /unique \([^)]*referencia_id[^)]*\)/,
    "cada operación genera dos filas (Debe a Bancos, Haber a Clientes) con la misma referencia_id",
  );
  assert.doesNotMatch(
    cuerpo,
    /unique \(usuario_ref, rfc, sesion_id, referencia_id\)/,
    "la idempotencia no es un UNIQUE de esta tabla: es el generador (Paso 17), que comprueba por referencia_id antes de insertar",
  );
});

test("índices (usuario_ref, rfc, sesion_id, fecha) y (rfc, sesion_id, folio)", () => {
  assert.match(
    sql,
    /create index libro_diario_usuario_rfc_sesion_fecha_idx\s+on public\.libro_diario \(usuario_ref, rfc, sesion_id, fecha\)/,
    "la consulta por jerarquía y periodo",
  );
  assert.match(
    sql,
    /create index libro_diario_rfc_sesion_folio_idx\s+on public\.libro_diario \(rfc, sesion_id, folio\)/,
    "la consulta por folio",
  );
});

test("empresas, pagos_sesiones, pagos_uploads, pagos_complementos, pagos_operaciones y pagos_documentos siguen intactos tras añadir libro_diario", () => {
  assert.match(sql, /create table public\.empresas \(/);
  assert.match(
    sql,
    /constraint empresas_usuario_rfc_unique unique \(usuario_ref, rfc\)/,
  );
  assert.match(sql, /constraint empresas_rfc_formato check \(/);
  assert.match(sql, /create table public\.pagos_sesiones \(/);
  assert.match(
    sql,
    /constraint pagos_sesiones_usuario_rfc_nombre_unique unique \(usuario_ref, rfc, nombre\)/,
  );
  assert.match(sql, /tipo text check \(tipo in \('sesion', 'clasificacion'\)\)/);
  assert.match(sql, /create table public\.pagos_uploads \(/);
  assert.match(
    sql,
    /sesion_id uuid references public\.pagos_sesiones\(id\)/,
  );
  assert.match(sql, /total_pagado numeric\(18,2\),/);
  assert.match(sql, /create table public\.pagos_complementos \(/);
  assert.match(
    sql,
    /constraint pagos_complementos_usuario_rfc_sesion_uuid_unique unique \(usuario_ref, rfc, sesion_id, uuid_cfdi\)/,
  );
  assert.match(sql, /total numeric\(18,2\),/);
  assert.match(sql, /create table public\.pagos_operaciones \(/);
  assert.match(
    sql,
    /complemento_id uuid references public\.pagos_complementos\(id\)/,
  );
  assert.match(sql, /monto numeric\(18,2\),/);
  assert.match(
    sql,
    /create index pagos_operaciones_usuario_rfc_sesion_fecha_idx/,
  );
  assert.match(sql, /create table public\.pagos_documentos \(/);
  assert.match(
    sql,
    /imp_saldo_insoluto numeric\(18,2\) generated always as \(imp_saldo_ant - imp_pagado\) stored/,
  );
  assert.match(
    sql,
    /create index pagos_documentos_rfc_sesion_id_documento_idx/,
  );
});
