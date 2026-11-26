// Fase 3, Paso 9 — Índices compuestos y bucket privado.
//
// La migración `supabase/migrations/20261125120000_pagos.sql` añade
// a las ocho tablas (Pasos 1-8) los índices compuestos del Paso 9:
// el índice base de la partición (usuario_ref, rfc, sesion_id) en
// uploads, complementos, operaciones, documentos, libro_diario y
// borradores — la consulta base de toda la API — más el índice
// (rfc, sesion_id, rfc_receptor) en complementos.
//
// El índice base es otro índice, más corto, que los índices de
// consulta de los Pasos 5-7 (que añaden una cuarta columna:
// fecha_pago, id_documento, fecha o folio): no los sustituye ni los
// duplica. El bucket privado pagos-zip NO se crea en el SQL: es
// configuración de Supabase Storage, documentada como paso manual
// en el PARCHE del paso; este test fija que el archivo no intenta
// crearlo ni abre ninguna política pública.
//
// Este test fija el contrato del SQL en el archivo: los siete
// índices nuevos con su nombre, su tabla y sus columnas exactas, el
// total de índices del archivo y que las ocho tablas y los cuatro
// índices anteriores siguen intactos.
//
// La verificación conductual del plan (listar los índices creados
// en el proyecto de prueba y comprobar el bucket como privado
// intentando una lectura sin el rol de servicio: debe fallar)
// necesita un proyecto Postgres/Supabase de prueba y NO se puede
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

// Las seis tablas que llevan el índice base de la partición, en el
// orden en que el plan las lista, con el nombre que sigue la
// convención de la casa (<tabla>_<columnas>_idx).
const PARTICION = [
  ["pagos_uploads", "pagos_uploads_usuario_rfc_sesion_idx"],
  ["pagos_complementos", "pagos_complementos_usuario_rfc_sesion_idx"],
  ["pagos_operaciones", "pagos_operaciones_usuario_rfc_sesion_idx"],
  ["pagos_documentos", "pagos_documentos_usuario_rfc_sesion_idx"],
  ["libro_diario", "libro_diario_usuario_rfc_sesion_idx"],
  ["pagos_borradores", "pagos_borradores_usuario_rfc_sesion_idx"],
];

test("índice base (usuario_ref, rfc, sesion_id) en las seis tablas que cuelgan de la sesión", () => {
  for (const [tabla, nombre] of PARTICION) {
    assert.match(
      sql,
      new RegExp(
        `create index ${nombre}\\s+on public\\.${tabla} \\(usuario_ref, rfc, sesion_id\\)`,
      ),
      `la consulta base de toda la API tiene su índice en ${tabla}`,
    );
  }
  const indicesParticion = sql.match(
    /create index \S+_usuario_rfc_sesion_idx\s+on public\.\S+ \(usuario_ref, rfc, sesion_id\)/g,
  );
  assert.equal(
    indicesParticion?.length,
    6,
    "exactamente seis índices base de partición: uno por tabla, ni uno más",
  );
});

test("índice (rfc, sesion_id, rfc_receptor) en complementos", () => {
  assert.match(
    sql,
    /create index pagos_complementos_rfc_sesion_rfc_receptor_idx\s+on public\.pagos_complementos \(rfc, sesion_id, rfc_receptor\)/,
    "buscar los comprobantes de un receptor dentro de una sesión",
  );
});

test("los índices del Paso 9 van después de las ocho tablas, no entre ellas", () => {
  const idxBorradores = sql.indexOf("create table public.pagos_borradores (");
  assert.ok(idxBorradores >= 0, "pagos_borradores existe (Paso 8)");
  for (const [, nombre] of PARTICION) {
    const idx = sql.indexOf(`create index ${nombre}`);
    assert.ok(idx > idxBorradores, `${nombre} va tras la última tabla`);
  }
  const idxReceptor = sql.indexOf(
    "create index pagos_complementos_rfc_sesion_rfc_receptor_idx",
  );
  assert.ok(
    idxReceptor > idxBorradores,
    "el índice por receptor va tras la última tabla",
  );
});

test("el archivo tiene 11 CREATE INDEX: 4 de los Pasos 5-7 y 7 del Paso 9", () => {
  const indices = sql.match(/create index/gi) ?? [];
  assert.equal(indices.length, 11, "4 anteriores + 7 nuevos");
  assert.match(
    sql,
    /create index pagos_operaciones_usuario_rfc_sesion_fecha_idx\s+on public\.pagos_operaciones \(usuario_ref, rfc, sesion_id, fecha_pago\)/,
    "el índice del Registro (Paso 5) sigue",
  );
  assert.match(
    sql,
    /create index pagos_documentos_rfc_sesion_id_documento_idx\s+on public\.pagos_documentos \(rfc, sesion_id, id_documento\)/,
    "el índice del Detalle (Paso 6) sigue",
  );
  assert.match(
    sql,
    /create index libro_diario_usuario_rfc_sesion_fecha_idx\s+on public\.libro_diario \(usuario_ref, rfc, sesion_id, fecha\)/,
    "el índice por jerarquía y periodo (Paso 7) sigue",
  );
  assert.match(
    sql,
    /create index libro_diario_rfc_sesion_folio_idx\s+on public\.libro_diario \(rfc, sesion_id, folio\)/,
    "el índice por folio (Paso 7) sigue",
  );
});

test("el índice base no sustituye a los de consulta: operaciones, documentos y libro_diario llevan los dos", () => {
  assert.match(sql, /create index pagos_operaciones_usuario_rfc_sesion_idx/);
  assert.match(
    sql,
    /create index pagos_operaciones_usuario_rfc_sesion_fecha_idx/,
  );
  assert.match(sql, /create index pagos_documentos_usuario_rfc_sesion_idx/);
  assert.match(
    sql,
    /create index pagos_documentos_rfc_sesion_id_documento_idx/,
  );
  assert.match(sql, /create index libro_diario_usuario_rfc_sesion_idx/);
  assert.match(sql, /create index libro_diario_usuario_rfc_sesion_fecha_idx/);
  assert.match(sql, /create index libro_diario_rfc_sesion_folio_idx/);
});

test("sin índice de partición en empresas ni en pagos_sesiones: la partición se define en ellas", () => {
  assert.doesNotMatch(
    sql,
    /create index \S+\s+on public\.empresas \(/,
    "empresas no lleva columna sesion_id: su partición es su UNIQUE por usuario y RFC",
  );
  assert.doesNotMatch(
    sql,
    /create index \S+\s+on public\.pagos_sesiones \(/,
    "pagos_sesiones no lleva columna sesion_id: es la sesión misma; su partición es su UNIQUE por usuario, RFC y nombre",
  );
});

test("el bucket pagos-zip no se crea en el SQL: es configuración de Storage, sin política pública", () => {
  assert.doesNotMatch(sql, /storage\.buckets/i, "el bucket no es SQL de la migración");
  assert.doesNotMatch(sql, /create bucket/i, "el bucket se crea en Storage, no en la migración");
  assert.doesNotMatch(
    sql,
    /storage\.objects/i,
    "ninguna política sobre objetos de Storage en este archivo",
  );
  assert.doesNotMatch(sql, /insert into/i, "sin datos sembrados");
  assert.doesNotMatch(sql, /enable row level security/i, "RLS es el Paso 10");
  assert.doesNotMatch(sql, /create policy/i, "políticas son el Paso 10");
  assert.doesNotMatch(sql, /grant |revoke /i, "permisos son el Paso 10");
});

test("las ocho tablas siguen intactas tras añadir los índices", () => {
  assert.equal(
    (sql.match(/create table/gi) ?? []).length,
    8,
    "empresas + pagos_sesiones + pagos_uploads + pagos_complementos + pagos_operaciones + pagos_documentos + libro_diario + pagos_borradores",
  );
  assert.match(sql, /create table public\.empresas \(/);
  assert.match(
    sql,
    /constraint empresas_usuario_rfc_unique unique \(usuario_ref, rfc\)/,
  );
  assert.match(sql, /create table public\.pagos_sesiones \(/);
  assert.match(
    sql,
    /constraint pagos_sesiones_usuario_rfc_nombre_unique unique \(usuario_ref, rfc, nombre\)/,
  );
  assert.match(sql, /create table public\.pagos_uploads \(/);
  assert.match(sql, /total_pagado numeric\(18,2\),/);
  assert.match(sql, /create table public\.pagos_complementos \(/);
  assert.match(
    sql,
    /constraint pagos_complementos_usuario_rfc_sesion_uuid_unique unique \(usuario_ref, rfc, sesion_id, uuid_cfdi\)/,
  );
  assert.match(sql, /create table public\.pagos_operaciones \(/);
  assert.match(sql, /monto numeric\(18,2\),/);
  assert.match(sql, /create table public\.pagos_documentos \(/);
  assert.match(
    sql,
    /imp_saldo_insoluto numeric\(18,2\) generated always as \(imp_saldo_ant - imp_pagado\) stored/,
  );
  assert.match(sql, /create table public\.libro_diario \(/);
  assert.match(
    sql,
    /referencia_id uuid not null references public\.pagos_operaciones\(id\)/,
  );
  assert.match(sql, /create table public\.pagos_borradores \(/);
  assert.match(
    sql,
    /constraint pagos_borradores_usuario_rfc_sesion_unique unique \(usuario_ref, rfc, sesion_id\)/,
  );
});
