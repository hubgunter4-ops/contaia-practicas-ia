// Fase 3, Paso 1 — Tabla empresas: el catálogo de RFC por usuario.
//
// La migración `supabase/migrations/20261125120000_pagos.sql` crea solo
// `public.empresas` en este paso: el primer nivel de la jerarquía
// Usuario → RFC/cliente → Sesión o clasificación. Todo lo demás cuelga
// de ella.
//
// Este test fija el contrato del SQL en el archivo: columnas, tipos,
// UNIQUE(usuario_ref, rfc) y el CHECK de formato de RFC (12 o 13
// caracteres, patrón SAT). El patrón se extrae del propio SQL y se
// prueba con RFC válidos e inválidos, así el test sigue al archivo si
// el patrón cambia y a la vez lo fija literalmente.
//
// La verificación conductual del plan (insertar el mismo RFC para dos
// usuarios distintos, dos veces para el mismo usuario, y un RFC con
// formato inválido) necesita un proyecto Postgres de prueba y NO se
// puede correr aquí: no hay Postgres local y el conector Supabase
// disponible es solo Management API. Esa verificación queda como paso
// manual pendiente con los comandos exactos en el PARCHE del paso.
//
// Los RFC de prueba son genéricos y anonimizados (AAA010101AAA y
// compañía, como en los tests de alcance): ninguna cifra de la fixture
// del video aparece aquí.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const MIGRACION = "supabase/migrations/20261125120000_pagos.sql";
const sql = readFileSync(join(root, MIGRACION), "utf8");

// El patrón SAT del CHECK, extraído del SQL: 3 o 4 letras (con Ñ y &),
// 6 dígitos y 3 alfanuméricos. En SQL va con `~*` (sin distinguir
// mayúsculas de minúsculas); en JS se reproduce con el flag `i`.
const patronSql = sql.match(/rfc ~\* '([^']+)'/);
assert.ok(patronSql, "la migración debe declarar el patrón de RFC con ~*");
const patronRfc = new RegExp(patronSql[1], "i");

function esRfcValido(rfc) {
  return patronRfc.test(rfc) && (rfc.length === 12 || rfc.length === 13);
}

// Paso 9 (Fase 3): el archivo crece tabla por tabla; ahora crea empresas,
// pagos_sesiones, pagos_uploads, pagos_complementos, pagos_operaciones,
// pagos_documentos, libro_diario y pagos_borradores, y el Paso 9 añade
// siete índices compuestos (seis de partición + uno por receptor en
// complementos): 11 CREATE INDEX en total, sin tablas nuevas.
// Lo que este test sigue fijando es que no hay otras tablas, ni datos
// sembrados, ni RLS/permisos (Paso 10).
test("la migración crea empresas, pagos_sesiones, pagos_uploads, pagos_complementos, pagos_operaciones, pagos_documentos, libro_diario y pagos_borradores, sin datos ni permisos", () => {
  const creates = sql.match(/create table/gi) ?? [];
  assert.equal(creates.length, 8, "empresas + pagos_sesiones + pagos_uploads + pagos_complementos + pagos_operaciones + pagos_documentos + libro_diario + pagos_borradores en este paso");
  assert.match(sql, /create table public\.empresas \(/);
  assert.match(sql, /create table public\.pagos_sesiones \(/);
  assert.match(sql, /create table public\.pagos_uploads \(/);
  assert.match(sql, /create table public\.pagos_complementos \(/);
  assert.match(sql, /create table public\.pagos_operaciones \(/);
  assert.match(sql, /create table public\.pagos_documentos \(/);
  assert.match(sql, /create table public\.libro_diario \(/);
  assert.match(sql, /create table public\.pagos_borradores \(/);
  assert.doesNotMatch(sql, /insert into/i, "sin datos sembrados");
  assert.doesNotMatch(sql, /enable row level security/i, "RLS es el Paso 10");
  assert.doesNotMatch(sql, /create policy/i, "políticas son el Paso 10");
  assert.doesNotMatch(sql, /grant |revoke /i, "permisos son el Paso 10");
});

test("columnas, tipos y valores por defecto de empresas", () => {
  assert.match(sql, /id uuid primary key default gen_random_uuid\(\)/);
  assert.match(sql, /usuario_ref text not null/);
  assert.match(sql, /rfc text not null/);
  assert.match(sql, /razon_social text,/);
  assert.doesNotMatch(sql, /razon_social text not null/);
  assert.match(sql, /created_at timestamptz not null default now\(\)/);
});

test("UNIQUE(usuario_ref, rfc): el mismo RFC vive en dos usuarios, nunca dos veces en uno", () => {
  assert.match(
    sql,
    /constraint empresas_usuario_rfc_unique unique \(usuario_ref, rfc\)/,
  );
});

test("CHECK de formato de RFC: 12 o 13 caracteres, patrón SAT", () => {
  assert.match(sql, /constraint empresas_rfc_formato check \(/);
  assert.match(sql, /char_length\(rfc\) in \(12, 13\)/);
  assert.equal(
    patronSql[1],
    "^[A-ZÑ&]{3,4}[0-9]{6}[A-Z0-9]{3}$",
    "el patrón SAT queda fijado literalmente",
  );
});

test("el patrón acepta RFC válidos de 12 y 13 caracteres", () => {
  // Persona moral (12): 3 letras + 6 dígitos + 3 alfanuméricos.
  assert.equal(esRfcValido("AAA010101AAA"), true);
  // Persona física (13): 4 letras + 6 dígitos + 3 alfanuméricos.
  assert.equal(esRfcValido("AAAA010101AAA"), true);
  // Genérico del SAT, 13 caracteres.
  assert.equal(esRfcValido("XAXX010101000"), true);
  // La `&` forma parte del patrón SAT y del formulario de perfil.
  assert.equal(esRfcValido("X&X010101000"), true);
  // Sin distinguir caja: el formulario de perfil acepta minúsculas
  // y el CHECK usa `~*`, así que la base no rechaza lo que la app admite.
  assert.equal(esRfcValido("aaa010101aaa"), true);
});

test("el patrón rechaza RFC con formato inválido", () => {
  assert.equal(esRfcValido("AAA010101AA"), false, "11 caracteres");
  assert.equal(esRfcValido("AAAAA010101AAA"), false, "14 caracteres");
  assert.equal(esRfcValido("AAA01010AAAA"), false, "letras donde van dígitos");
  assert.equal(esRfcValido("AAA010101AA!"), false, "carácter no admitido");
  assert.equal(esRfcValido(" AAA010101AAA"), false, "espacio inicial");
  assert.equal(esRfcValido("AAA010101AAA "), false, "espacio final");
  assert.equal(esRfcValido(""), false, "vacío");
});
