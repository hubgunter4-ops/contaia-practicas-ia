-- Pagos 2.0 (plan de integración, Fase 3, Pasos 1-3): tablas empresas,
-- pagos_sesiones y pagos_uploads.
--
-- La migración es un solo archivo, supabase/migrations/20261125120000_pagos.sql,
-- que se escribe tabla por tabla (Fase 3, Pasos 1-8) y se prueba en un proyecto
-- de prueba antes de aplicarla en NoraCFDI (ref rjdhfajtttejskhuplzq, Paso 11).
-- El Paso 1 creó empresas: el catálogo de RFC por usuario, primer nivel de la
-- jerarquía Usuario → RFC/cliente → Sesión o clasificación. El Paso 2 añadió
-- pagos_sesiones: el tercer nivel, explícito, con el nombre que pone el usuario.
-- El Paso 3 añade pagos_uploads: la auditoría de cada carga (una fila por ZIP
-- procesado). Todo lo demás cuelga de ellas.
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

-- Paso 2 (Fase 3): tabla pagos_sesiones.
--
-- El tercer nivel, explícito: el nombre lo pone el usuario, es su
-- clasificación ("Cobranza enero"). Una clasificación se llama igual
-- en dos empresas sin chocar, y no puede repetirse dentro de la suya:
-- UNIQUE(usuario_ref, rfc, nombre). empresa_id es la FK a empresas;
-- tipo es 'sesion' o 'clasificacion' (CHECK). Sin datos colgando de
-- sesiones todavía: las cargas, complementos y demás llegan en los
-- Pasos 3-8.
--
-- NOT NULL solo donde lo ordena el plan: usuario_ref, rfc y nombre.
-- empresa_id y tipo quedan sin NOT NULL, como los escribe el plan;
-- las rutas /api/pagos/* (Pasos 12-13) siempre los escribirán, y un
-- paso posterior puede endurecerlos si hace falta.
create table public.pagos_sesiones (
  id uuid primary key default gen_random_uuid(),
  usuario_ref text not null,
  empresa_id uuid references public.empresas(id),
  rfc text not null,
  tipo text check (tipo in ('sesion', 'clasificacion')),
  nombre text not null,
  descripcion text,
  created_at timestamptz not null default now(),
  constraint pagos_sesiones_usuario_rfc_nombre_unique unique (usuario_ref, rfc, nombre)
);

-- Paso 3 (Fase 3): tabla pagos_uploads.
--
-- La auditoría de cada carga: una fila por ZIP procesado, que dice
-- quién subió qué, a qué RFC y a qué sesión, y con cuántos XML.
-- Cuando un número no cuadre, esta tabla dice qué ZIP lo metió y en
-- qué clasificación. No guarda el contenido de ningún XML: solo el
-- nombre del archivo, el conteo y el total pagado del lote.
--
-- NOT NULL solo donde lo ordena el plan: el plan no marca NOT NULL
-- en ninguna columna de esta tabla, así que usuario_ref, sesion_id,
-- empresa_id, rfc, file_name, total_xml y total_pagado quedan sin
-- NOT NULL, como los escribe el plan; las rutas /api/pagos/*
-- (Pasos 12-13) siempre los escribirán, y un paso posterior puede
-- endurecerlos si hace falta. La comprobación de que una sesión
-- pertenece a su RFC es trabajo de la ruta, y la FK a empresas más
-- la columna rfc la respaldan; la base no la impone con un CHECK.
create table public.pagos_uploads (
  id uuid primary key default gen_random_uuid(),
  usuario_ref text,
  sesion_id uuid references public.pagos_sesiones(id),
  empresa_id uuid references public.empresas(id),
  rfc text,
  file_name text,
  total_xml int,
  total_pagado numeric(18,2),
  created_at timestamptz not null default now()
);
