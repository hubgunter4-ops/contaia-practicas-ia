-- Pagos 2.0 (plan de integración, Fase 3, Pasos 1-6): tablas empresas,
-- pagos_sesiones, pagos_uploads, pagos_complementos, pagos_operaciones
-- y pagos_documentos.
--
-- La migración es un solo archivo, supabase/migrations/20261125120000_pagos.sql,
-- que se escribe tabla por tabla (Fase 3, Pasos 1-8) y se prueba en un proyecto
-- de prueba antes de aplicarla en NoraCFDI (ref rjdhfajtttejskhuplzq, Paso 11).
-- El Paso 1 creó empresas: el catálogo de RFC por usuario, primer nivel de la
-- jerarquía Usuario → RFC/cliente → Sesión o clasificación. El Paso 2 añadió
-- pagos_sesiones: el tercer nivel, explícito, con el nombre que pone el usuario.
-- El Paso 3 añade pagos_uploads: la auditoría de cada carga (una fila por ZIP
-- procesado). El Paso 4 añade pagos_complementos: el CFDI de pago (una fila
-- por comprobante, con su UUID, fecha, RFC emisor y receptor, folio y total),
-- con UNIQUE por usuario, RFC, sesión y UUID — espejo de la validación V7.
-- El Paso 5 añade pagos_operaciones: un subnodo Pago por fila, colgando
-- de su complemento, con fecha de pago, forma de pago SAT, moneda, monto,
-- número de operación y banco/cuentas, más el índice compuesto por usuario,
-- RFC, sesión y fecha de pago, que es la consulta del Registro.
-- El Paso 6 añade pagos_documentos: un DoctoRelacionado por fila, colgando
-- de su operación, con saldos e importe pagado, y el saldo insoluto
-- GENERATED ALWAYS AS (imp_saldo_ant - imp_pagado) STORED: el insoluto
-- persistido es generado, nunca capturado, y no puede discrepar de sus
-- dos operandos; el insoluto que trae el XML vive solo en el modelo de
-- cliente, para la validación V2.
-- Todo lo demás cuelga de ellas.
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

-- Paso 4 (Fase 3): tabla pagos_complementos.
--
-- El CFDI de pago: una fila por comprobante, con su UUID, fecha, RFC
-- emisor y receptor, folio y total. La partición es usuario + RFC +
-- sesión: el mismo comprobante puede existir en dos sesiones o dos
-- RFC, nunca dos veces en la misma sesión — UNIQUE(usuario_ref, rfc,
-- sesion_id, uuid_cfdi), espejo de la validación V7 (UUIDs presentes
-- y únicos por sesión). La unicidad global por UUID rechazaría cargas
-- legítimas entre clasificaciones y el error aparecería lejos de su
-- causa.
--
-- NOT NULL solo donde lo ordena el plan: el plan no marca NOT NULL
-- en ninguna columna de esta tabla, así que usuario_ref, sesion_id,
-- empresa_id, rfc, rfc_emisor, rfc_receptor, uuid_cfdi, folio, fecha,
-- total y upload_id quedan sin NOT NULL, como los escribe el plan;
-- las rutas /api/pagos/* (Pasos 12-13) siempre los escribirán, y un
-- paso posterior puede endurecerlos si hace falta. `fecha` es
-- timestamptz (la fecha de emisión del comprobante, que el parser
-- normaliza a ISO con hora) y `folio` es text (el folio del
-- comprobante puede ser alfanumérico); el plan escribe `date`
-- explícito donde lo quiere (Paso 5, fecha_pago) y aquí deja `fecha`
-- sin tipo, así que toma el tipo de fecha de la casa. No se crean
-- operaciones todavía: llegan en el Paso 5.
create table public.pagos_complementos (
  id uuid primary key default gen_random_uuid(),
  usuario_ref text,
  sesion_id uuid references public.pagos_sesiones(id),
  empresa_id uuid references public.empresas(id),
  rfc text,
  rfc_emisor text,
  rfc_receptor text,
  uuid_cfdi text,
  folio text,
  fecha timestamptz,
  total numeric(18,2),
  upload_id uuid references public.pagos_uploads(id),
  created_at timestamptz not null default now(),
  constraint pagos_complementos_usuario_rfc_sesion_uuid_unique unique (usuario_ref, rfc, sesion_id, uuid_cfdi)
);

-- Paso 5 (Fase 3): tabla pagos_operaciones.
--
-- Cada subnodo Pago: una fila por <Pago> del complemento, colgando de su
-- complemento por complemento_id. La partición es usuario + RFC + sesión,
-- como en todas las tablas de pagos; el índice compuesto por usuario, RFC,
-- sesión y fecha de pago es la consulta del Registro (por fecha
-- descendente) y lo ordena este paso, no el Paso 9: el Paso 9 añade el
-- índice base de la partición (usuario_ref, rfc, sesion_id), que es otro
-- índice, más corto.
--
-- NOT NULL solo donde lo ordena el plan: el plan no marca NOT NULL en
-- ninguna columna de esta tabla, así que usuario_ref, sesion_id, rfc,
-- complemento_id, fecha_pago, forma_pago, moneda_p, monto,
-- num_operacion, banco_ordenante, cuenta_ordenante y cuenta_beneficiario
-- quedan sin NOT NULL, como los escribe el plan; las rutas /api/pagos/*
-- (Pasos 12-13) siempre los escribirán, y un paso posterior puede
-- endurecerlos si hace falta. `fecha_pago` es date, como lo escribe el
-- plan explícito (a diferencia de `fecha` timestamptz del complemento).
-- `monto` es numeric(18,2): guardar importes como texto o flotante
-- arruina saldos de centavos con los redondeos de float. No se crean
-- documentos todavía: llegan en el Paso 6.
create table public.pagos_operaciones (
  id uuid primary key default gen_random_uuid(),
  usuario_ref text,
  sesion_id uuid references public.pagos_sesiones(id),
  rfc text,
  complemento_id uuid references public.pagos_complementos(id),
  fecha_pago date,
  forma_pago text,
  moneda_p text,
  monto numeric(18,2),
  num_operacion text,
  banco_ordenante text,
  cuenta_ordenante text,
  cuenta_beneficiario text,
  created_at timestamptz not null default now()
);

create index pagos_operaciones_usuario_rfc_sesion_fecha_idx
  on public.pagos_operaciones (usuario_ref, rfc, sesion_id, fecha_pago);

-- Paso 6 (Fase 3): tabla pagos_documentos.
--
-- Cada DoctoRelacionado: una fila por documento relacionado de un
-- Pago, colgando de su operación por operacion_id. La partición es
-- usuario + RFC + sesión, como en todas las tablas de pagos; el
-- índice por RFC, sesión e id_documento es la consulta del Detalle
-- (las facturas de una sesión) y lo ordena este paso, no el Paso 9:
-- el Paso 9 añade el índice base de la partición (usuario_ref, rfc,
-- sesion_id), que es otro índice, más corto.
--
-- El insoluto es generado, nunca capturado: imp_saldo_insoluto es
-- GENERATED ALWAYS AS (imp_saldo_ant - imp_pagado) STORED, así que
-- no puede discrepar de sus dos operandos desde ningún cliente,
-- incluido un bug propio. El insoluto que trae el XML no se guarda
-- en esta columna: ese vive en el modelo de cliente, para la
-- validación V2 (Fase 2, Paso 13); aquí manda la aritmética.
-- Intentar escribir el insoluto a mano debe fallar.
--
-- NOT NULL solo donde lo ordena el plan: el plan no marca NOT NULL
-- en ninguna columna de esta tabla, así que usuario_ref, sesion_id,
-- rfc, operacion_id, id_documento, serie, folio, num_parcialidad,
-- imp_saldo_ant, imp_pagado y moneda_dr quedan sin NOT NULL, como
-- los escribe el plan; las rutas /api/pagos/* (Pasos 12-13) siempre
-- los escribirán, y un paso posterior puede endurecerlos si hace
-- falta. `id` (PK) y `created_at` toman los valores de la casa.
-- La tabla no lleva empresa_id: el plan no la lista aquí (la
-- partición es usuario + RFC + sesión) y la empresa se alcanza por
-- la operación y su complemento.
create table public.pagos_documentos (
  id uuid primary key default gen_random_uuid(),
  usuario_ref text,
  sesion_id uuid references public.pagos_sesiones(id),
  rfc text,
  operacion_id uuid references public.pagos_operaciones(id),
  id_documento text,
  serie text,
  folio text,
  num_parcialidad int,
  imp_saldo_ant numeric(18,2),
  imp_pagado numeric(18,2),
  imp_saldo_insoluto numeric(18,2) generated always as (imp_saldo_ant - imp_pagado) stored,
  moneda_dr text,
  created_at timestamptz not null default now()
);

create index pagos_documentos_rfc_sesion_id_documento_idx
  on public.pagos_documentos (rfc, sesion_id, id_documento);
