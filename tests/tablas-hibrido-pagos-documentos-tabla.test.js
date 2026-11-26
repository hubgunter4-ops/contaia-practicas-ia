// Fase 3, Paso 6 — Tabla pagos_documentos: cada DoctoRelacionado, con
// insoluto generado.
//
// La migración `supabase/migrations/20261125120000_pagos.sql` añade
// `public.pagos_documentos` tras `public.pagos_operaciones` (Paso 5),
// `public.pagos_complementos` (Paso 4), `public.pagos_uploads`
// (Paso 3), `public.pagos_sesiones` (Paso 2) y `public.empresas`
// (Paso 1): una fila por DoctoRelacionado de un Pago, colgando de su
// operación por operacion_id, con saldos e importe pagado. La
// partición es usuario + RFC + sesión, y el índice por RFC, sesión e
// id_documento es la consulta del Detalle (las facturas de una
// sesión).
//
// El punto del paso: el saldo insoluto persistido es GENERADO, nunca
// capturado. `imp_saldo_insoluto` es GENERATED ALWAYS AS
// (imp_saldo_ant - imp_pagado) STORED: no puede discrepar de sus dos
// operandos desde ningún cliente, incluido un bug propio. El insoluto
// que trae el XML no se guarda en esta columna: ese vive en el modelo
// de cliente, para la validación V2 (Fase 2, Paso 13); aquí manda la
// aritmética. Intentar escribir el insoluto a mano debe fallar.
//
// Este test fija el contrato del SQL en el archivo: columnas, tipos,
// las FK a sesión y operación, la columna generada con su expresión
// exacta, los tres importes como numeric(18,2) y el índice. No fija
// el contenido de ningún documento real.
//
// El nombre lleva el sufijo `-tabla` porque
// `tablas-hibrido-pagos-documentos.test.js` ya existe: es el test del
// parser de la Fase 1, Paso 6, que extrae cada DoctoRelacionado del
// XML tal como viene (sin recalcular el insoluto, para que la V2 lo
// juzgue). Este archivo es el contrato de la tabla de Supabase, no
// del parser; los dos conviven y no se tocan.
//
// La verificación conductual del plan (insertar un documento con
// saldo anterior 1,000.00 y pagado 400.00 y leer 600.00 sin haberlo
// escrito; intentar escribir el insoluto a mano debe fallar) necesita
// un proyecto Postgres de prueba y NO se puede correr aquí: no hay
// Postgres local y el conector Supabase disponible es solo Management
// API. Esa verificación queda como paso manual pendiente con los
// comandos exactos en el PARCHE del paso.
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
// resto del archivo (el encabezado habla de "insoluto" en prosa).
const bloqueDocumentos = sql.match(
  /create table public\.pagos_documentos \((.*?)\);/s,
);
assert.ok(
  bloqueDocumentos,
  "la migración debe crear public.pagos_documentos",
);
const cuerpo = bloqueDocumentos[1];

test("pagos_documentos se crea después de sus tablas padre, sesión y operación", () => {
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
  assert.ok(idxEmpresas >= 0, "empresas existe (Paso 1)");
  assert.ok(idxSesiones >= 0, "pagos_sesiones existe (Paso 2)");
  assert.ok(idxUploads >= 0, "pagos_uploads existe (Paso 3)");
  assert.ok(idxComplementos >= 0, "pagos_complementos existe (Paso 4)");
  assert.ok(idxOperaciones >= 0, "pagos_operaciones existe (Paso 5)");
  assert.ok(idxDocumentos >= 0, "pagos_documentos existe (Paso 6)");
  assert.ok(
    idxEmpresas < idxSesiones &&
      idxSesiones < idxUploads &&
      idxUploads < idxComplementos &&
      idxComplementos < idxOperaciones &&
      idxOperaciones < idxDocumentos,
    "la FK exige que las tablas padre existan antes: empresas, sesiones, cargas, complementos, operaciones, documentos",
  );
  assert.doesNotMatch(sql, /create table public\.pagos_borradores/);
  assert.doesNotMatch(sql, /create table public\.libro_diario/);
  assert.doesNotMatch(sql, /insert into/i, "sin datos sembrados");
});

test("columnas, tipos y valores por defecto de pagos_documentos", () => {
  assert.match(sql, /id uuid primary key default gen_random_uuid\(\)/);
  assert.match(cuerpo, /usuario_ref text,/);
  assert.match(cuerpo, /rfc text,/);
  assert.match(cuerpo, /id_documento text,/);
  assert.match(cuerpo, /serie text,/);
  assert.match(cuerpo, /folio text,/);
  assert.match(cuerpo, /num_parcialidad int,/);
  assert.match(cuerpo, /imp_saldo_ant numeric\(18,2\),/);
  assert.match(cuerpo, /imp_pagado numeric\(18,2\),/);
  assert.match(cuerpo, /moneda_dr text,/);
  assert.match(sql, /created_at timestamptz not null default now\(\)/);
});

test("sesion_id y operacion_id son FK a sus tablas padre", () => {
  assert.match(
    cuerpo,
    /sesion_id uuid references public\.pagos_sesiones\(id\)/,
    "todo documento queda rastreable hasta su sesión",
  );
  assert.match(
    cuerpo,
    /operacion_id uuid references public\.pagos_operaciones\(id\)/,
    "todo documento queda rastreable hasta el Pago que lo liquida",
  );
});

test("imp_saldo_insoluto es GENERATED ALWAYS AS (imp_saldo_ant - imp_pagado) STORED, nunca capturado", () => {
  assert.match(
    cuerpo,
    /imp_saldo_insoluto numeric\(18,2\) generated always as \(imp_saldo_ant - imp_pagado\) stored/,
    "el insoluto persistido es generado, no puede discrepar de sus dos operandos",
  );
  assert.doesNotMatch(
    cuerpo,
    /imp_saldo_insoluto numeric\(18,2\),/,
    "sin columna plana de insoluto: no hay dos sitios donde capturarlo",
  );
});

test("los tres importes son numeric(18,2), nunca texto ni flotante", () => {
  assert.match(cuerpo, /imp_saldo_ant numeric\(18,2\)/);
  assert.match(cuerpo, /imp_pagado numeric\(18,2\)/);
  assert.match(cuerpo, /imp_saldo_insoluto numeric\(18,2\)/);
  assert.doesNotMatch(cuerpo, /imp_saldo_ant (text|real|double|float)/);
  assert.doesNotMatch(cuerpo, /imp_pagado (text|real|double|float)/);
});

test("índice (rfc, sesion_id, id_documento): la consulta del Detalle", () => {
  assert.match(
    sql,
    /create index pagos_documentos_rfc_sesion_id_documento_idx\s+on public\.pagos_documentos \(rfc, sesion_id, id_documento\)/,
    "las facturas de una sesión se consultan por RFC, sesión e id de documento",
  );
});

test("empresas, pagos_sesiones, pagos_uploads, pagos_complementos y pagos_operaciones siguen intactos tras añadir pagos_documentos", () => {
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
});
