// Fase 3, Paso 5 — Tabla pagos_operaciones: cada subnodo Pago.
//
// La migración `supabase/migrations/20261125120000_pagos.sql` añade
// `public.pagos_operaciones` tras `public.pagos_complementos` (Paso 4),
// `public.pagos_uploads` (Paso 3), `public.pagos_sesiones` (Paso 2) y
// `public.empresas` (Paso 1): una fila por subnodo <Pago> del
// complemento, colgando de su complemento por complemento_id, con
// fecha de pago, forma de pago SAT, moneda, monto, número de
// operación y banco/cuentas. La partición es usuario + RFC + sesión,
// y el índice compuesto por usuario, RFC, sesión y fecha de pago es
// la consulta del Registro. `monto` es numeric(18,2): guardar
// importes como texto o flotante arruina saldos de centavos con los
// redondeos de float. No se crean documentos todavía: llegan en el
// Paso 6.
//
// Este test fija el contrato del SQL en el archivo: columnas, tipos,
// las FK a sesión y complemento, el monto como numeric(18,2) y el
// índice compuesto. No fija el contenido de ninguna operación real.
//
// La verificación conductual del plan (insertar dos operaciones de
// un complemento de prueba y consultarlas por el índice compuesto:
// la consulta por usuario, RFC, sesión y fecha devuelve solo esas
// dos) necesita un proyecto Postgres de prueba y NO se puede correr
// aquí: no hay Postgres local y el conector Supabase disponible es
// solo Management API. Esa verificación queda como paso manual
// pendiente con los comandos exactos en el PARCHE del paso.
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
// resto del archivo (el encabezado habla de "monto" en prosa).
const bloqueOperaciones = sql.match(
  /create table public\.pagos_operaciones \((.*?)\);/s,
);
assert.ok(
  bloqueOperaciones,
  "la migración debe crear public.pagos_operaciones",
);
const cuerpo = bloqueOperaciones[1];

test("pagos_operaciones se crea después de sus tablas padre, sesión y complemento", () => {
  const idxEmpresas = sql.indexOf("create table public.empresas (");
  const idxSesiones = sql.indexOf("create table public.pagos_sesiones (");
  const idxUploads = sql.indexOf("create table public.pagos_uploads (");
  const idxComplementos = sql.indexOf(
    "create table public.pagos_complementos (",
  );
  const idxOperaciones = sql.indexOf(
    "create table public.pagos_operaciones (",
  );
  assert.ok(idxEmpresas >= 0, "empresas existe (Paso 1)");
  assert.ok(idxSesiones >= 0, "pagos_sesiones existe (Paso 2)");
  assert.ok(idxUploads >= 0, "pagos_uploads existe (Paso 3)");
  assert.ok(idxComplementos >= 0, "pagos_complementos existe (Paso 4)");
  assert.ok(idxOperaciones >= 0, "pagos_operaciones existe (Paso 5)");
  assert.ok(
    idxEmpresas < idxSesiones &&
      idxSesiones < idxUploads &&
      idxUploads < idxComplementos &&
      idxComplementos < idxOperaciones,
    "la FK exige que las tablas padre existan antes: empresas, sesiones, cargas, complementos, operaciones",
  );
  assert.doesNotMatch(sql, /create table public\.pagos_documentos/);
  assert.doesNotMatch(sql, /create table public\.pagos_borradores/);
  assert.doesNotMatch(sql, /create table public\.libro_diario/);
  assert.doesNotMatch(sql, /insert into/i, "sin datos sembrados");
});

test("columnas, tipos y valores por defecto de pagos_operaciones", () => {
  assert.match(sql, /id uuid primary key default gen_random_uuid\(\)/);
  assert.match(cuerpo, /usuario_ref text,/);
  assert.match(cuerpo, /rfc text,/);
  assert.match(cuerpo, /fecha_pago date,/);
  assert.match(cuerpo, /forma_pago text,/);
  assert.match(cuerpo, /moneda_p text,/);
  assert.match(cuerpo, /monto numeric\(18,2\),/);
  assert.match(cuerpo, /num_operacion text,/);
  assert.match(cuerpo, /banco_ordenante text,/);
  assert.match(cuerpo, /cuenta_ordenante text,/);
  assert.match(cuerpo, /cuenta_beneficiario text,/);
  assert.match(sql, /created_at timestamptz not null default now\(\)/);
});

test("sesion_id y complemento_id son FK a sus tablas padre", () => {
  assert.match(
    cuerpo,
    /sesion_id uuid references public\.pagos_sesiones\(id\)/,
    "toda operación queda rastreable hasta su sesión",
  );
  assert.match(
    cuerpo,
    /complemento_id uuid references public\.pagos_complementos\(id\)/,
    "toda operación queda rastreable hasta el comprobante que la contiene",
  );
});

test("monto es numeric(18,2), nunca texto ni flotante", () => {
  assert.match(cuerpo, /monto numeric\(18,2\)/);
  assert.doesNotMatch(cuerpo, /monto (text|real|double|float)/);
});

test("índice compuesto (usuario_ref, rfc, sesion_id, fecha_pago): la consulta del Registro", () => {
  assert.match(
    sql,
    /create index pagos_operaciones_usuario_rfc_sesion_fecha_idx\s+on public\.pagos_operaciones \(usuario_ref, rfc, sesion_id, fecha_pago\)/,
    "la consulta por usuario, RFC, sesión y fecha usa el índice, no un barrido",
  );
});

test("empresas, pagos_sesiones, pagos_uploads y pagos_complementos siguen intactos tras añadir pagos_operaciones", () => {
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
});
