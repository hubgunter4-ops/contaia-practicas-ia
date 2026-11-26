// Fase 3, Paso 4 — Tabla pagos_complementos: el CFDI de pago.
//
// La migración `supabase/migrations/20261125120000_pagos.sql` añade
// `public.pagos_complementos` tras `public.pagos_uploads` (Paso 3),
// `public.pagos_sesiones` (Paso 2) y `public.empresas` (Paso 1): una
// fila por comprobante, con su UUID, fecha, RFC emisor y receptor,
// folio y total. La partición es usuario + RFC + sesión: el mismo
// comprobante puede existir en dos sesiones o dos RFC, nunca dos
// veces en la misma sesión — UNIQUE(usuario_ref, rfc, sesion_id,
// uuid_cfdi), espejo de la validación V7 (UUIDs presentes y únicos
// por sesión). La unicidad global por UUID rechazaría cargas
// legítimas entre clasificaciones y el error aparecería lejos de su
// causa.
//
// Este test fija el contrato del SQL en el archivo: columnas, tipos,
// las FK a sesión, empresa y carga, el UNIQUE por sesión y el total
// como numeric(18,2). No se crean operaciones todavía: llegan en el
// Paso 5.
//
// La verificación conductual del plan (misma sesión: falla; otra
// sesión: funciona; otro RFC: funciona) necesita un proyecto
// Postgres de prueba y NO se puede correr aquí: no hay Postgres
// local y el conector Supabase disponible es solo Management API.
// Esa verificación queda como paso manual pendiente con los comandos
// exactos en el PARCHE del paso.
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
// resto del archivo (el encabezado habla de "total" en prosa).
const bloqueComplementos = sql.match(
  /create table public\.pagos_complementos \((.*?)\);/s,
);
assert.ok(
  bloqueComplementos,
  "la migración debe crear public.pagos_complementos",
);
const cuerpo = bloqueComplementos[1];

test("pagos_complementos se crea después de sus tablas padre, sesión, empresa y carga", () => {
  const idxEmpresas = sql.indexOf("create table public.empresas (");
  const idxSesiones = sql.indexOf("create table public.pagos_sesiones (");
  const idxUploads = sql.indexOf("create table public.pagos_uploads (");
  const idxComplementos = sql.indexOf(
    "create table public.pagos_complementos (",
  );
  assert.ok(idxEmpresas >= 0, "empresas existe (Paso 1)");
  assert.ok(idxSesiones >= 0, "pagos_sesiones existe (Paso 2)");
  assert.ok(idxUploads >= 0, "pagos_uploads existe (Paso 3)");
  assert.ok(idxComplementos >= 0, "pagos_complementos existe (Paso 4)");
  assert.ok(
    idxEmpresas < idxSesiones &&
      idxSesiones < idxUploads &&
      idxUploads < idxComplementos,
    "la FK exige que las tablas padre existan antes: empresas, sesiones, cargas, complementos",
  );
  assert.doesNotMatch(sql, /create table public\.pagos_operaciones/);
  assert.doesNotMatch(sql, /create table public\.pagos_documentos/);
  assert.doesNotMatch(sql, /create table public\.pagos_borradores/);
  assert.doesNotMatch(sql, /create table public\.libro_diario/);
  assert.doesNotMatch(sql, /insert into/i, "sin datos sembrados");
});

test("columnas, tipos y valores por defecto de pagos_complementos", () => {
  assert.match(sql, /id uuid primary key default gen_random_uuid\(\)/);
  assert.match(cuerpo, /usuario_ref text,/);
  assert.match(cuerpo, /rfc text,/);
  assert.match(cuerpo, /rfc_emisor text,/);
  assert.match(cuerpo, /rfc_receptor text,/);
  assert.match(cuerpo, /uuid_cfdi text,/);
  assert.match(cuerpo, /folio text,/);
  assert.match(cuerpo, /fecha timestamptz,/);
  assert.match(cuerpo, /total numeric\(18,2\),/);
  assert.match(sql, /created_at timestamptz not null default now\(\)/);
});

test("sesion_id, empresa_id y upload_id son FK a sus tablas padre", () => {
  assert.match(
    cuerpo,
    /sesion_id uuid references public\.pagos_sesiones\(id\)/,
    "todo comprobante queda rastreable hasta su sesión",
  );
  assert.match(
    cuerpo,
    /empresa_id uuid references public\.empresas\(id\)/,
    "la FK a empresas respalda la comprobación de RFC",
  );
  assert.match(
    cuerpo,
    /upload_id uuid references public\.pagos_uploads\(id\)/,
    "todo comprobante queda rastreable hasta la carga que lo metió",
  );
});

test("UNIQUE(usuario_ref, rfc, sesion_id, uuid_cfdi): espejo de la V7", () => {
  assert.match(
    cuerpo,
    /constraint pagos_complementos_usuario_rfc_sesion_uuid_unique unique \(usuario_ref, rfc, sesion_id, uuid_cfdi\)/,
    "el mismo comprobante puede existir en dos sesiones o dos RFC, nunca dos veces en la misma sesión",
  );
  // La unicidad es por sesión, no global: un UNIQUE solo por
  // uuid_cfdi rechazaría cargas legítimas entre clasificaciones.
  assert.doesNotMatch(
    cuerpo,
    /unique \(uuid_cfdi\)/,
    "nunca unicidad global por UUID",
  );
});

test("total es numeric(18,2), nunca texto ni flotante", () => {
  assert.match(cuerpo, /total numeric\(18,2\)/);
  assert.doesNotMatch(cuerpo, /total (text|real|double|float)/);
});

test("empresas, pagos_sesiones y pagos_uploads siguen intactas tras añadir pagos_complementos", () => {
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
});
