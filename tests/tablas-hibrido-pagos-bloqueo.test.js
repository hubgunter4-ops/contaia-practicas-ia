// Fase 3, Paso 10 — Bloqueo de acceso directo: permisos y RLS en modo denegar.
//
// La migración `supabase/migrations/20261125120000_pagos.sql` cierra
// las ocho tablas (Pasos 1-8) al acceso directo desde el navegador:
// revoca todos los permisos de lectura y escritura sobre las ocho
// para anon y authenticated, los roles de acceso directo, y activa
// RLS en las ocho SIN crear ninguna política permisiva para esos
// roles. Con RLS activo y sin política que conceda nada, una SELECT
// o un INSERT con la clave de acceso directo devuelve cero filas o
// error de permiso, en las ocho tablas.
//
// La función de RLS aquí es cerrar, no modelar personas: no hay
// ninguna política basada en usuarios ni integración con Auth,
// porque no hay login en este plan. El único rol con acceso es el
// de servicio, que solo usa el servidor y pasa por encima de RLS
// por diseño; no se le concede ni se le revoca nada en este
// archivo, así que el SQL ni lo nombra.
//
// Este test fija el contrato del SQL en el archivo: RLS activado
// en las ocho tablas, permisos revocados para anon y authenticated
// en las ocho, ninguna política permisiva ni concesión a esos
// roles, ninguna integración con Auth, el bloqueo al final del
// archivo y las ocho tablas y los once índices intactos.
//
// La verificación conductual del plan (con una clave de acceso
// directo, la que usaría un navegador: SELECT e INSERT sobre
// pagos_complementos deben devolver cero filas o error de permiso,
// en las ocho tablas) necesita un proyecto Supabase de prueba y NO
// se puede correr aquí: no hay Postgres local y el conector
// Supabase disponible es solo Management API. Esa verificación
// queda como paso manual pendiente con los comandos exactos en el
// PARCHE del paso.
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

// Las ocho tablas, en el orden en que el plan las creó.
const TABLAS = [
  "empresas",
  "pagos_sesiones",
  "pagos_uploads",
  "pagos_complementos",
  "pagos_operaciones",
  "pagos_documentos",
  "libro_diario",
  "pagos_borradores",
];

test("RLS activado en las ocho tablas, sin excepción", () => {
  for (const tabla of TABLAS) {
    assert.match(
      sql,
      new RegExp(`alter table public\\.${tabla} enable row level security`),
      `RLS activo en ${tabla}`,
    );
  }
  const enables = sql.match(
    /alter table public\.\S+ enable row level security/g,
  );
  assert.equal(
    enables?.length,
    8,
    "exactamente ocho activaciones de RLS: una por tabla, ni una más",
  );
});

test("permisos revocados para anon y authenticated en las ocho tablas", () => {
  for (const tabla of TABLAS) {
    assert.match(
      sql,
      new RegExp(
        `revoke all on public\\.${tabla} from anon, authenticated`,
      ),
      `todo permiso de lectura y escritura revocado en ${tabla} para los dos roles de acceso directo`,
    );
  }
  const revokes = sql.match(
    /revoke all on public\.\S+ from anon, authenticated/g,
  );
  assert.equal(
    revokes?.length,
    8,
    "exactamente ocho revocaciones: una por tabla, ni una más",
  );
});

test("sin ninguna política permisiva ni concesión a los roles de acceso directo", () => {
  assert.doesNotMatch(
    sql,
    /create policy/i,
    "RLS en modo denegar: ninguna política que conceda nada a nadie",
  );
  assert.doesNotMatch(
    sql,
    /grant /i,
    "ninguna concesión de permisos en este archivo",
  );
  assert.doesNotMatch(
    sql,
    /to anon|to authenticated/i,
    "ningún permiso concedido a los roles de acceso directo",
  );
});

test("sin integración con Auth ni políticas basadas en usuarios", () => {
  assert.doesNotMatch(
    sql,
    /auth\./i,
    "ninguna referencia al esquema de Auth: no hay login en este plan",
  );
  assert.doesNotMatch(
    sql,
    /service_role/i,
    "el rol de servicio no se nombra: no se le concede ni se le revoca nada; pasa por encima de RLS por diseño",
  );
  assert.doesNotMatch(
    sql,
    /current_user|session_user|auth\.uid/i,
    "ninguna política basada en el usuario de la sesión",
  );
});

test("el bloqueo va al final del archivo, tras las ocho tablas y los once índices", () => {
  const idxUltimoIndice = sql.indexOf(
    "create index pagos_borradores_usuario_rfc_sesion_idx",
  );
  assert.ok(idxUltimoIndice >= 0, "el último índice existe (Paso 9)");
  const idxPrimerRevoke = sql.indexOf(
    "revoke all on public.empresas from anon, authenticated",
  );
  assert.ok(
    idxPrimerRevoke > idxUltimoIndice,
    "las revocaciones van tras el último índice",
  );
  const idxPrimerEnable = sql.indexOf(
    "alter table public.empresas enable row level security",
  );
  assert.ok(
    idxPrimerEnable > idxPrimerRevoke,
    "las activaciones de RLS van tras las revocaciones, en el orden del plan",
  );
});

test("las ocho tablas y los once índices siguen intactos tras añadir el bloqueo", () => {
  assert.equal(
    (sql.match(/create table/gi) ?? []).length,
    8,
    "empresas + pagos_sesiones + pagos_uploads + pagos_complementos + pagos_operaciones + pagos_documentos + libro_diario + pagos_borradores",
  );
  assert.equal(
    (sql.match(/create index/gi) ?? []).length,
    11,
    "4 de los Pasos 5-7 + 7 del Paso 9",
  );
  assert.match(
    sql,
    /constraint empresas_usuario_rfc_unique unique \(usuario_ref, rfc\)/,
  );
  assert.match(
    sql,
    /imp_saldo_insoluto numeric\(18,2\) generated always as \(imp_saldo_ant - imp_pagado\) stored/,
  );
  assert.match(
    sql,
    /referencia_id uuid not null references public\.pagos_operaciones\(id\)/,
  );
  assert.match(
    sql,
    /constraint pagos_borradores_usuario_rfc_sesion_unique unique \(usuario_ref, rfc, sesion_id\)/,
  );
  assert.doesNotMatch(sql, /insert into/i, "sin datos sembrados");
});
