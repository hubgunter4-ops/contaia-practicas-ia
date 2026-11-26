// Fase 3, Paso 2 — Tabla pagos_sesiones: el tercer nivel, explícito.
//
// La migración `supabase/migrations/20261125120000_pagos.sql` añade
// `public.pagos_sesiones` tras `public.empresas` (Paso 1): el nombre
// lo pone el usuario, es su clasificación ("Cobranza enero"). Una
// clasificación se llama igual en dos empresas sin chocar, y no puede
// repetirse dentro de la suya: UNIQUE(usuario_ref, rfc, nombre).
//
// Este test fija el contrato del SQL en el archivo: columnas, tipos,
// la FK a empresas, el CHECK de tipo ('sesion' | 'clasificacion') y el
// UNIQUE. La lista de tipos se extrae del propio SQL y se prueba por
// pertenencia, así el test sigue al archivo si la lista cambia y a la
// vez la fija literalmente.
//
// La verificación conductual del plan (dos sesiones con el mismo nombre
// bajo RFC distintos, y bajo el mismo RFC y usuario) necesita un
// proyecto Postgres de prueba y NO se puede correr aquí: no hay
// Postgres local y el conector Supabase disponible es solo Management
// API. Esa verificación queda como paso manual pendiente con los
// comandos exactos en el PARCHE del paso.
//
// Los nombres de prueba son genéricos ("Cobranza enero" es el ejemplo
// del plan): ninguna cifra de la fixture del video aparece aquí.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const MIGRACION = "supabase/migrations/20261125120000_pagos.sql";
const sql = readFileSync(join(root, MIGRACION), "utf8");

// La lista de tipos del CHECK, extraída del SQL: 'sesion' o
// 'clasificacion'. En Postgres el IN es sensible a mayúsculas, así
// que 'Sesion' no pasa: las rutas siempre escribirán en minúsculas,
// como ya hace el estado de sesión en la app (Fase 2).
const tiposSql = sql.match(/tipo in \(([^)]+)\)/);
assert.ok(tiposSql, "la migración debe declarar el CHECK de tipo");
const tiposAdmitidos = tiposSql[1].match(/'([^']+)'/g).map((s) => s.slice(1, -1));

function esTipoValido(tipo) {
  return tiposAdmitidos.includes(tipo);
}

test("pagos_sesiones se crea después de empresas, su tabla padre", () => {
  const idxEmpresas = sql.indexOf("create table public.empresas (");
  const idxSesiones = sql.indexOf("create table public.pagos_sesiones (");
  assert.ok(idxEmpresas >= 0, "empresas existe (Paso 1)");
  assert.ok(idxSesiones >= 0, "pagos_sesiones existe (Paso 2)");
  assert.ok(
    idxEmpresas < idxSesiones,
    "la FK exige que la tabla padre exista antes: empresas primero",
  );
  assert.doesNotMatch(sql, /create table public\.pagos_uploads/);
  assert.doesNotMatch(sql, /create table public\.pagos_complementos/);
  assert.doesNotMatch(sql, /create table public\.pagos_operaciones/);
  assert.doesNotMatch(sql, /create table public\.pagos_documentos/);
  assert.doesNotMatch(sql, /create table public\.pagos_borradores/);
  assert.doesNotMatch(sql, /create table public\.libro_diario/);
  assert.doesNotMatch(sql, /insert into/i, "sin datos sembrados");
});

test("columnas, tipos y valores por defecto de pagos_sesiones", () => {
  assert.match(sql, /id uuid primary key default gen_random_uuid\(\)/);
  assert.match(sql, /usuario_ref text not null/);
  assert.match(sql, /empresa_id uuid references public\.empresas\(id\)/);
  assert.match(sql, /rfc text not null/);
  assert.match(sql, /tipo text check \(tipo in \('sesion', 'clasificacion'\)\)/);
  assert.match(sql, /nombre text not null/);
  assert.match(sql, /descripcion text,/);
  assert.doesNotMatch(sql, /descripcion text not null/);
  assert.match(sql, /created_at timestamptz not null default now\(\)/);
});

test("UNIQUE(usuario_ref, rfc, nombre): el mismo nombre vive en dos RFC, nunca dos veces en uno", () => {
  assert.match(
    sql,
    /constraint pagos_sesiones_usuario_rfc_nombre_unique unique \(usuario_ref, rfc, nombre\)/,
  );
});

test("CHECK de tipo: solo 'sesion' o 'clasificacion'", () => {
  assert.deepEqual(
    tiposAdmitidos,
    ["sesion", "clasificacion"],
    "la lista de tipos queda fijada literalmente",
  );
});

test("el CHECK acepta los dos tipos y rechaza el resto", () => {
  assert.equal(esTipoValido("sesion"), true);
  assert.equal(esTipoValido("clasificacion"), true);
  assert.equal(esTipoValido("otro"), false, "tipo no listado");
  assert.equal(esTipoValido("Sesion"), false, "sensible a mayúsculas");
  assert.equal(esTipoValido("sesion "), false, "espacio final");
  assert.equal(esTipoValido(""), false, "vacío");
});

test("empresas sigue intacta tras añadir pagos_sesiones", () => {
  assert.match(sql, /create table public\.empresas \(/);
  assert.match(
    sql,
    /constraint empresas_usuario_rfc_unique unique \(usuario_ref, rfc\)/,
  );
  assert.match(sql, /constraint empresas_rfc_formato check \(/);
});
