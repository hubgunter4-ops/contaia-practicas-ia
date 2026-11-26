// Fase 3, Paso 3 — Tabla pagos_uploads: auditoría de cada carga.
//
// La migración `supabase/migrations/20261125120000_pagos.sql` añade
// `public.pagos_uploads` tras `public.pagos_sesiones` (Paso 2) y
// `public.empresas` (Paso 1): una fila por ZIP procesado, que dice
// quién subió qué, a qué RFC y a qué sesión, y con cuántos XML.
// Cuando un número no cuadre, esta tabla dice qué ZIP lo metió y en
// qué clasificación.
//
// Este test fija el contrato del SQL en el archivo: columnas, tipos,
// las FK a sesiones y a empresas, y que no se guarda el contenido de
// ningún XML (solo nombre de archivo, conteo y total). El total es
// numeric(18,2), nunca texto ni flotante: los redondeos de float
// arruinan saldos de centavos.
//
// La verificación conductual del plan (insertar una fila ligada a
// una sesión, y comprobar que no se puede insertar con una sesión
// de otro RFC) necesita un proyecto Postgres de prueba y NO se puede
// correr aquí: no hay Postgres local y el conector Supabase
// disponible es solo Management API. Esa verificación queda como
// paso manual pendiente con los comandos exactos en el PARCHE del
// paso. La comprobación de sesión contra RFC es trabajo de la ruta
// (Pasos 12-13); la FK a empresas más la columna rfc la respaldan.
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
// resto del archivo (el encabezado habla de "contenido" en prosa).
const bloqueUploads = sql.match(
  /create table public\.pagos_uploads \((.*?)\);/s,
);
assert.ok(bloqueUploads, "la migración debe crear public.pagos_uploads");
const cuerpo = bloqueUploads[1];

test("pagos_uploads se crea después de sus tablas padre, sesión y empresa", () => {
  const idxEmpresas = sql.indexOf("create table public.empresas (");
  const idxSesiones = sql.indexOf("create table public.pagos_sesiones (");
  const idxUploads = sql.indexOf("create table public.pagos_uploads (");
  assert.ok(idxEmpresas >= 0, "empresas existe (Paso 1)");
  assert.ok(idxSesiones >= 0, "pagos_sesiones existe (Paso 2)");
  assert.ok(idxUploads >= 0, "pagos_uploads existe (Paso 3)");
  assert.ok(
    idxEmpresas < idxSesiones && idxSesiones < idxUploads,
    "la FK exige que las tablas padre existan antes: empresas, sesiones, cargas",
  );
  assert.doesNotMatch(sql, /create table public\.pagos_complementos/);
  assert.doesNotMatch(sql, /create table public\.pagos_operaciones/);
  assert.doesNotMatch(sql, /create table public\.pagos_documentos/);
  assert.doesNotMatch(sql, /create table public\.pagos_borradores/);
  assert.doesNotMatch(sql, /create table public\.libro_diario/);
  assert.doesNotMatch(sql, /insert into/i, "sin datos sembrados");
});

test("columnas, tipos y valores por defecto de pagos_uploads", () => {
  assert.match(sql, /id uuid primary key default gen_random_uuid\(\)/);
  assert.match(sql, /usuario_ref text,/);
  assert.match(sql, /rfc text,/);
  assert.match(sql, /file_name text,/);
  assert.match(sql, /total_xml int,/);
  assert.match(sql, /total_pagado numeric\(18,2\),/);
  assert.match(sql, /created_at timestamptz not null default now\(\)/);
});

test("sesion_id FK a pagos_sesiones y empresa_id FK a empresas", () => {
  assert.match(
    sql,
    /sesion_id uuid references public\.pagos_sesiones\(id\)/,
    "toda carga queda rastreable hasta su sesión",
  );
  assert.match(
    sql,
    /empresa_id uuid references public\.empresas\(id\)/,
    "la FK a empresas respalda la comprobación de RFC",
  );
});

test("la auditoría no guarda el contenido de ningún XML", () => {
  assert.doesNotMatch(cuerpo, /contenido/, "sin columna de contenido");
  assert.doesNotMatch(cuerpo, /xml_text|xml_content/, "sin XML guardado");
  assert.match(cuerpo, /file_name text/, "solo el nombre del archivo");
  assert.match(cuerpo, /total_xml int/, "solo el conteo de XML");
});

test("total_pagado es numeric(18,2), nunca texto ni flotante", () => {
  assert.match(cuerpo, /total_pagado numeric\(18,2\)/);
  assert.doesNotMatch(cuerpo, /total_pagado (text|real|double|float)/);
});

test("empresas y pagos_sesiones siguen intactas tras añadir pagos_uploads", () => {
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
});
