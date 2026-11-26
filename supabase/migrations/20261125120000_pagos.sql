-- Pagos 2.0 (plan de integración, Fase 3, Paso 1): tabla empresas.
--
-- La migración es un solo archivo, supabase/migrations/20261125120000_pagos.sql,
-- que se escribe tabla por tabla (Fase 3, Pasos 1-8) y se prueba en un proyecto
-- de prueba antes de aplicarla en NoraCFDI (ref rjdhfajtttejskhuplzq, Paso 11).
-- Este paso crea solo empresas: el catálogo de RFC por usuario, primer nivel
-- de la jerarquía Usuario → RFC/cliente → Sesión o clasificación. Todo lo
-- demás cuelga de ella.
--
-- Sin Supabase Auth ni login en la app: usuario_ref clasifica, no autentica.
-- El navegador nunca habla con Supabase; solo las rutas /api/pagos/* del
-- servidor. Sin RLS ni permisos en este paso (eso es el Paso 10) y sin datos
-- sembrados: solo datos de prueba marcados como prueba, fuera de este archivo.
--
-- Para volver a aplicar el archivo en el proyecto de prueba tras añadir más
-- tablas, borrar primero las ya creadas (la inversa es el drop en orden
-- contrario a la creación); en NoraCFDI el archivo se aplica limpio una sola
-- vez (Paso 11).
create table public.empresas (
  id uuid primary key default gen_random_uuid(),
  usuario_ref text not null,
  rfc text not null,
  razon_social text,
  created_at timestamptz not null default now(),
  constraint empresas_usuario_rfc_unique unique (usuario_ref, rfc),
  constraint empresas_rfc_formato check (
    char_length(rfc) in (12, 13)
    and rfc ~* '^[A-ZÑ&]{3,4}[0-9]{6}[A-Z0-9]{3}$'
  )
);
