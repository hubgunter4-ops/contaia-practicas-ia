// Fase 3, Paso 8 — Tabla pagos_borradores: un borrador vigente por sesión.
//
// La migración `supabase/migrations/20261125120000_pagos.sql` añade
// `public.pagos_borradores` tras `public.libro_diario` (Paso 7),
// `public.pagos_documentos` (Paso 6), `public.pagos_operaciones`
// (Paso 5), `public.pagos_complementos` (Paso 4),
// `public.pagos_uploads` (Paso 3), `public.pagos_sesiones` (Paso 2)
// y `public.empresas` (Paso 1): el borrador persistente de la sesión
// activa, que reemplaza al borrador de sessionStorage. Es la ÚLTIMA
// tabla de la migración (Pasos 1-8).
//
// El punto del paso: una sesión, un borrador. UNIQUE(usuario_ref,
// rfc, sesion_id) — al abrir la sesión nunca hay que "elegir" cuál
// vale, y el segundo guardado se resuelve como actualización por la
// unicidad, nunca como segunda fila.
//
// La unicidad es la que hace posible el upsert, no el upsert mismo:
// un INSERT plano repetido para la misma sesión FALLA por el UNIQUE;
// la actualización es el ON CONFLICT de la ruta PUT
// /api/pagos/borrador (Paso 18: "PUT guarda el estado de trabajo de
// la sesión activa (upsert sobre la unicidad usuario, RFC, sesion de
// pagos_borradores)"). La tabla solo pone el UNIQUE; la ruta hace el
// upsert. No se migra ningún borrador de sessionStorage en este paso:
// eso es la Fase 6.
//
// Este test fija el contrato del SQL en el archivo: columnas, tipos
// y orden, la FK a sesión, el UNIQUE por sesión, estado jsonb y
// updated_at. No fija el contenido de ningún borrador real.
//
// La verificación conductual del plan (insertar dos borradores para
// la misma sesión: el segundo se resuelve como actualización por la
// unicidad con ON CONFLICT, nunca como segunda fila; un INSERT plano
// repetido debe fallar por UNIQUE; otra sesión sí admite su propio
// borrador) necesita un proyecto Postgres de prueba y NO se puede
// correr aquí: no hay Postgres local y el conector Supabase
// disponible es solo Management API. Esa verificación queda como
// paso manual pendiente con los comandos exactos en el PARCHE del
// paso.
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
// resto del archivo (el encabezado habla de "borrador" en prosa).
const bloqueBorradores = sql.match(
  /create table public\.pagos_borradores \((.*?)\);/s,
);
assert.ok(bloqueBorradores, "la migración debe crear public.pagos_borradores");
const cuerpo = bloqueBorradores[1];

test("pagos_borradores se crea después de sus siete tablas padre", () => {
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
  const idxBorradores = sql.indexOf("create table public.pagos_borradores (");
  assert.ok(idxEmpresas >= 0, "empresas existe (Paso 1)");
  assert.ok(idxSesiones >= 0, "pagos_sesiones existe (Paso 2)");
  assert.ok(idxUploads >= 0, "pagos_uploads existe (Paso 3)");
  assert.ok(idxComplementos >= 0, "pagos_complementos existe (Paso 4)");
  assert.ok(idxOperaciones >= 0, "pagos_operaciones existe (Paso 5)");
  assert.ok(idxDocumentos >= 0, "pagos_documentos existe (Paso 6)");
  assert.ok(idxLibro >= 0, "libro_diario existe (Paso 7)");
  assert.ok(idxBorradores >= 0, "pagos_borradores existe (Paso 8)");
  assert.ok(
    idxEmpresas < idxSesiones &&
      idxSesiones < idxUploads &&
      idxUploads < idxComplementos &&
      idxComplementos < idxOperaciones &&
      idxOperaciones < idxDocumentos &&
      idxDocumentos < idxLibro &&
      idxLibro < idxBorradores,
    "la FK exige que las tablas padre existan antes: empresas, sesiones, cargas, complementos, operaciones, documentos, libro, borradores",
  );
  assert.doesNotMatch(sql, /insert into/i, "sin datos sembrados");
});

test("columnas, tipos y valores por defecto de pagos_borradores, en el orden del plan", () => {
  const orden = [
    "id uuid primary key default gen_random_uuid()",
    "usuario_ref text,",
    "rfc text,",
    "sesion_id uuid references public.pagos_sesiones(id),",
    "estado jsonb,",
    "updated_at timestamptz,",
    "created_at timestamptz not null default now()",
  ];
  let desde = -1;
  for (const columna of orden) {
    const idx = cuerpo.indexOf(columna);
    assert.ok(idx >= 0, `pagos_borradores lleva ${columna}`);
    assert.ok(idx > desde, `${columna} va después de la columna anterior`);
    desde = idx;
  }
  assert.doesNotMatch(cuerpo, /empresa_id/, "el plan no lista empresa_id aquí");
  assert.doesNotMatch(cuerpo, /upload_id/, "el plan no lista upload_id aquí");
  assert.doesNotMatch(cuerpo, /complemento_id/, "el plan no lista complemento_id aquí");
  assert.doesNotMatch(cuerpo, /operacion_id/, "el plan no lista operacion_id aquí");
});

test("sesion_id es FK a pagos_sesiones", () => {
  assert.match(
    cuerpo,
    /sesion_id uuid references public\.pagos_sesiones\(id\)/,
    "todo borrador queda rastreable hasta su sesión",
  );
});

test("UNIQUE(usuario_ref, rfc, sesion_id): un solo borrador vigente por sesión", () => {
  assert.match(
    cuerpo,
    /constraint pagos_borradores_usuario_rfc_sesion_unique unique \(usuario_ref, rfc, sesion_id\)/,
    "una sesión, un borrador: al abrir la sesión nunca hay que elegir cuál vale",
  );
  assert.doesNotMatch(
    cuerpo,
    /unique \(sesion_id\)/,
    "la unicidad es por la jerarquía completa (usuario, RFC, sesión), no solo por la sesión",
  );
});

test("estado es jsonb y updated_at timestamptz: la ruta escribe ambos en cada guardado", () => {
  assert.match(
    cuerpo,
    /estado jsonb,/,
    "el estado de trabajo vive en jsonb, no en texto",
  );
  assert.doesNotMatch(cuerpo, /estado text/, "jsonb, nunca texto");
  assert.doesNotMatch(
    cuerpo,
    /check \(estado/,
    "sin CHECK sobre la forma del estado: su forma es la del borrador de la app y la valida la ruta (Paso 18), no la tabla",
  );
  assert.match(
    cuerpo,
    /updated_at timestamptz,/,
    "updated_at dice cuándo se guardó el borrador por última vez",
  );
  assert.doesNotMatch(
    cuerpo,
    /updated_at timestamptz not null/,
    "sin NOT NULL: el plan no lo marca y la ruta PUT escribe updated_at en cada guardado",
  );
  assert.doesNotMatch(
    cuerpo,
    /updated_at timestamptz default now\(\)/,
    "sin default: updated_at lo escribe la ruta en cada guardado, no la base",
  );
});

test("las siete tablas anteriores siguen intactas tras añadir pagos_borradores", () => {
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
  assert.match(sql, /create table public\.libro_diario \(/);
  assert.match(
    sql,
    /referencia_id uuid not null references public\.pagos_operaciones\(id\)/,
  );
  assert.match(
    sql,
    /create index libro_diario_usuario_rfc_sesion_fecha_idx/,
  );
  assert.match(
    sql,
    /create index libro_diario_rfc_sesion_folio_idx/,
  );
});
