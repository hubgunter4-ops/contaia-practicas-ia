-- Pagos 2.0 (plan de integración, Fase 3, Pasos 1-10): tablas empresas,
-- pagos_sesiones, pagos_uploads, pagos_complementos, pagos_operaciones,
-- pagos_documentos, libro_diario y pagos_borradores, más los índices
-- compuestos del Paso 9 y el bloqueo de acceso directo del Paso 10. El
-- bucket privado pagos-zip es configuración de Supabase Storage, no SQL
-- de esta migración (Paso 9, manual).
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
-- El Paso 7 añade libro_diario: el asiento derivado de cada pago (una
-- fila por línea: Debe a Bancos por el monto, Haber a Clientes por el
-- mismo monto, fecha igual a fecha_pago). Todo asiento de pago nace
-- referenciado o no nace: referencia_id es FK a pagos_operaciones y
-- NOT NULL — una FK anulable no rechaza NULL en Postgres, así que sin
-- el NOT NULL la verificación del propio plan (un asiento sin
-- referencia debe ser rechazado) no se cumpliría. referencia_tipo
-- lleva default 'pago', el valor que ordena el plan; sin CHECK que lo
-- fije, porque el Paso 17 anticipa conceptos que no sean pagos en
-- fases posteriores. Sin UNIQUE: cada operación genera dos filas
-- (Debe y Haber) con la misma referencia_id, así que un UNIQUE sobre
-- referencia_id rompería el modelo; la idempotencia es trabajo del
-- generador (Paso 17), que comprueba por referencia_id antes de
-- insertar. Sin CHECK de Debe = Haber: el cuadre es entre las filas
-- del asiento y por periodo, y se verifica al generar y al cerrar el
-- lote, no en la tabla. No se genera ningún asiento en este paso:
-- solo la tabla.
-- El Paso 8 añade pagos_borradores: el borrador persistente de la
-- sesión activa (una fila por sesión: usuario + RFC + sesión), con
-- UNIQUE(usuario_ref, rfc, sesion_id). El estado de trabajo vive en
-- estado jsonb y updated_at dice cuándo se guardó por última vez; el
-- segundo guardado de la misma sesión se resuelve como actualización
-- por la unicidad (ON CONFLICT), nunca como segunda fila — eso lo
-- hace la ruta PUT /api/pagos/borrador (Paso 18), la tabla solo pone
-- el UNIQUE que lo hace posible. Un INSERT plano repetido debe
-- fallar por la unicidad: la actualización no es automática, es el
-- ON CONFLICT de la ruta. No se migra ningún borrador de
-- sessionStorage en este paso: eso es la Fase 6.
-- El Paso 9 añade los índices compuestos de la consulta base de
-- toda la API: (usuario_ref, rfc, sesion_id) en uploads,
-- complementos, operaciones, documentos, libro_diario y borradores,
-- más (rfc, sesion_id, rfc_receptor) en complementos. El índice
-- base de la partición es otro índice, más corto, que los índices
-- de consulta de los Pasos 5-7 (que añaden una cuarta columna:
-- fecha_pago, id_documento o folio); no los sustituye ni los
-- duplica. Sin índice de partición en empresas ni en
-- pagos_sesiones: la partición se define en ellas (UNIQUE por
-- usuario y RFC, y por usuario, RFC y nombre), y ninguna de las dos
-- lleva columna sesion_id. El bucket privado pagos-zip NO se crea
-- en este archivo: es configuración de Supabase Storage (Paso 9,
-- manual): privado (public false), sin ninguna política de acceso
-- público, con la convención de ruta
-- {usuario_ref}/{rfc}/{sesion_id}/{upload_id}/archivo, que impone
-- la ruta de subida (Paso 14), no el bucket. No se sube ningún ZIP
-- real todavía.
-- El Paso 10 cierra el acceso directo: se revocan todos los permisos
-- de lectura y escritura sobre las ocho tablas para los roles de
-- acceso directo desde el navegador (anon y authenticated) y se
-- activa RLS en las ocho SIN crear ninguna política permisiva para
-- esos roles. Con RLS activo y sin política que conceda nada, una
-- SELECT o un INSERT con la clave de acceso directo devuelve cero
-- filas o error de permiso, en las ocho tablas. La función de RLS
-- aquí es cerrar, no modelar personas: no hay ninguna política
-- basada en usuarios ni integración con Auth, porque no hay login
-- en este plan. El único rol con acceso es el de servicio, que solo
-- usa el servidor y pasa por encima de RLS por diseño; no se le
-- concede ni se le revoca nada en este archivo.
-- Todo lo demás cuelga de ellas.
--
-- Sin Supabase Auth ni login en la app: usuario_ref clasifica, no autentica.
-- El navegador nunca habla con Supabase; solo las rutas /api/pagos/* del
-- servidor, con la clave de servicio. Sin datos sembrados: solo datos de
-- prueba marcados como prueba, fuera de este archivo.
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

-- Paso 7 (Fase 3): tabla libro_diario.
--
-- El asiento derivado de cada pago: una fila por línea del asiento
-- (Debe a Bancos por el monto, Haber a Clientes por el mismo monto,
-- fecha igual a fecha_pago, concepto con cliente, UUID del documento
-- y parcialidad, folio secuencial por RFC y periodo). La partición
-- es usuario + RFC + sesión, como en todas las tablas de pagos; los
-- dos índices son la consulta por jerarquía y periodo y la consulta
-- por folio, y los ordena este paso, no el Paso 9: el Paso 9 añade
-- el índice base de la partición (usuario_ref, rfc, sesion_id), que
-- es otro índice, más corto.
--
-- Todo asiento de pago nace referenciado o no nace: referencia_id
-- es FK a pagos_operaciones y NOT NULL. Una FK anulable no rechaza
-- NULL en Postgres, así que la lectura literal del plan (FK sin NOT
-- NULL) no pasaría su propia verificación inmediata (un asiento sin
-- referencia a operación debe ser rechazado cuando referencia_tipo
-- es 'pago'); el NOT NULL es la corrección funcional, no un desvío.
-- referencia_tipo lleva default 'pago', el valor que ordena el plan,
-- sin CHECK que lo fije: el Paso 17 ("No se genera ningun asiento de
-- conceptos que no sean pagos en esta fase") anticipa otros conceptos
-- en fases posteriores, y un CHECK los bloquearía.
--
-- Sin UNIQUE: cada operación genera dos filas (Debe y Haber) con la
-- misma referencia_id, así que un UNIQUE sobre referencia_id rompería
-- el modelo; la idempotencia es trabajo del generador (Paso 17), que
-- comprueba por referencia_id si el asiento de esa operación ya existe
-- en esa sesión antes de insertar, apoyándose además en la unicidad
-- de complementos por sesión. Sin CHECK de Debe = Haber: el cuadre
-- es entre las filas del asiento y por periodo (spec §13: "suma Debe
-- = suma Haber; un descuadre bloquea el cierre del lote"), y se
-- verifica al generar y al cerrar, no en la tabla.
--
-- NOT NULL solo donde lo ordena el plan y donde lo exige su
-- verificación: referencia_id (ver arriba); usuario_ref, sesion_id,
-- rfc, fecha, cuenta, concepto, debe, haber, referencia_tipo y folio
-- quedan sin NOT NULL, como los escribe el plan; las rutas
-- /api/pagos/* (Pasos 12-14) y el generador (Paso 17) siempre los
-- escribirán, y un paso posterior puede endurecerlos si hace falta.
-- `id` (PK) y `created_at` toman los valores de la casa. La tabla no
-- lleva empresa_id ni upload_id ni complemento_id: el plan no los
-- lista aquí (la partición es usuario + RFC + sesión) y la empresa
-- y el complemento se alcanzan por la operación referenciada.
-- No se genera ningún asiento en este paso: solo la tabla.
create table public.libro_diario (
  id uuid primary key default gen_random_uuid(),
  usuario_ref text,
  sesion_id uuid references public.pagos_sesiones(id),
  rfc text,
  fecha date,
  cuenta text,
  concepto text,
  debe numeric(18,2),
  haber numeric(18,2),
  referencia_tipo text default 'pago',
  referencia_id uuid not null references public.pagos_operaciones(id),
  folio text,
  created_at timestamptz not null default now()
);

create index libro_diario_usuario_rfc_sesion_fecha_idx
  on public.libro_diario (usuario_ref, rfc, sesion_id, fecha);

create index libro_diario_rfc_sesion_folio_idx
  on public.libro_diario (rfc, sesion_id, folio);

-- Paso 8 (Fase 3): tabla pagos_borradores.
--
-- El borrador persistente de la sesión activa: una fila por sesión,
-- con el estado de trabajo en estado jsonb y updated_at con la fecha
-- del último guardado. Una sesión, un borrador: UNIQUE(usuario_ref,
-- rfc, sesion_id) — al abrir la sesión nunca hay que "elegir" cuál
-- vale, y el segundo guardado se resuelve como actualización por la
-- unicidad (ON CONFLICT en la ruta PUT /api/pagos/borrador, Paso 18),
-- nunca como segunda fila. Sin esa unicidad, los borradores se
-- acumularían por sesión y la app elegiría mal uno de ellos y
-- perdería trabajo.
--
-- La unicidad es la que hace posible el upsert, no el upsert mismo:
-- un INSERT plano repetido para la misma sesión falla por el UNIQUE;
-- la actualización es el ON CONFLICT de la ruta, que escribe estado
-- y updated_at. No se migra ningún borrador de sessionStorage en
-- este paso: eso es la Fase 6.
--
-- NOT NULL solo donde lo ordena el plan: el plan no marca NOT NULL
-- en ninguna columna de esta tabla, así que usuario_ref, rfc,
-- sesion_id, estado y updated_at quedan sin NOT NULL, como los
-- escribe el plan — igual que en los Pasos 3-7; la ruta PUT
-- (Paso 18) siempre los escribirá (sin sesión activa el PUT se
-- rechaza, así que un borrador sin sesión no llega a la tabla), y
-- un paso posterior puede endurecerlos si hace falta. `id` (PK) y
-- `created_at` toman los valores de la casa, como en las siete
-- tablas anteriores; `updated_at` es la columna del plan y la
-- escribe la ruta en cada guardado, sin default ni NOT NULL.
-- La tabla no lleva empresa_id: el plan no la lista aquí (la
-- partición es usuario + RFC + sesión) y la empresa se alcanza por
-- la sesión. Sin índice en este paso: el índice base de la
-- partición (usuario_ref, rfc, sesion_id) lo añade el Paso 9, como
-- en uploads, complementos, operaciones, documentos y libro_diario.
create table public.pagos_borradores (
  id uuid primary key default gen_random_uuid(),
  usuario_ref text,
  rfc text,
  sesion_id uuid references public.pagos_sesiones(id),
  estado jsonb,
  updated_at timestamptz,
  created_at timestamptz not null default now(),
  constraint pagos_borradores_usuario_rfc_sesion_unique unique (usuario_ref, rfc, sesion_id)
);

-- Paso 9 (Fase 3): índices compuestos y bucket privado.
--
-- La consulta base de toda la API filtra por la partición completa
-- (usuario_ref, rfc, sesion_id): este paso le pone su índice a las
-- seis tablas que cuelgan de la sesión (uploads, complementos,
-- operaciones, documentos, libro_diario y borradores). Es otro
-- índice, más corto, que los de consulta de los Pasos 5-7, que
-- añaden una cuarta columna (fecha_pago en operaciones,
-- id_documento en documentos, fecha y folio en libro_diario): el
-- índice corto sirve a la consulta por partición sola; el largo, a
-- la consulta ordenada o por folio. Además, complementos lleva
-- (rfc, sesion_id, rfc_receptor): buscar los comprobantes de un
-- receptor dentro de una sesión sin escanear todos los de la
-- sesión.
--
-- Matiz de Postgres (no es un desvío, es el estándar): el índice
-- de partición de borradores tiene exactamente las mismas columnas
-- que su UNIQUE (usuario_ref, rfc, sesion_id), y el de
-- complementos es prefijo del índice de su UNIQUE (usuario_ref,
-- rfc, sesion_id, uuid_cfdi); en esos dos casos el índice del
-- UNIQUE ya serviría a la consulta por partición. Se crean igual,
-- como ordena el plan: el índice explícito deja la consulta base
-- de la API independiente de los internals de las restricciones, y
-- el mismo índice en las seis tablas (no solo en cuatro) deja la
-- regla uniforme y legible.
--
-- El bucket privado pagos-zip no se crea aquí: es configuración de
-- Supabase Storage (ver el PARCHE del paso). Sin ninguna política
-- de acceso público: solo el rol de servicio (el servidor) lo
-- alcanza; la convención de ruta
-- {usuario_ref}/{rfc}/{sesion_id}/{upload_id}/archivo la impone la
-- ruta de subida (Paso 14). No se sube ningún ZIP real todavía.
create index pagos_uploads_usuario_rfc_sesion_idx
  on public.pagos_uploads (usuario_ref, rfc, sesion_id);

create index pagos_complementos_usuario_rfc_sesion_idx
  on public.pagos_complementos (usuario_ref, rfc, sesion_id);

create index pagos_complementos_rfc_sesion_rfc_receptor_idx
  on public.pagos_complementos (rfc, sesion_id, rfc_receptor);

create index pagos_operaciones_usuario_rfc_sesion_idx
  on public.pagos_operaciones (usuario_ref, rfc, sesion_id);

create index pagos_documentos_usuario_rfc_sesion_idx
  on public.pagos_documentos (usuario_ref, rfc, sesion_id);

create index libro_diario_usuario_rfc_sesion_idx
  on public.libro_diario (usuario_ref, rfc, sesion_id);

create index pagos_borradores_usuario_rfc_sesion_idx
  on public.pagos_borradores (usuario_ref, rfc, sesion_id);

-- Paso 10 (Fase 3): bloqueo de acceso directo — RLS en modo denegar.
--
-- Primero se revocan todos los permisos de lectura y escritura sobre
-- las ocho tablas para anon y authenticated, los roles de acceso
-- directo desde el navegador; después se activa RLS en las ocho sin
-- crear ninguna política permisiva para esos roles. Con RLS activo y
-- sin política que conceda nada, el acceso directo devuelve cero
-- filas o error de permiso, en las ocho tablas. En un proyecto
-- Supabase nuevo anon y authenticated no traen permisos sobre tablas
-- recién creadas, así que el revoke es el segundo cerrojo: el
-- primero es RLS sin políticas. El único rol con acceso es el de
-- servicio, que solo usa el servidor y pasa por encima de RLS por
-- diseño; no se le concede ni se le revoca nada aquí. No hay ninguna
-- política basada en usuarios ni integración con Auth: no hay login
-- en este plan.
revoke all on public.empresas from anon, authenticated;
revoke all on public.pagos_sesiones from anon, authenticated;
revoke all on public.pagos_uploads from anon, authenticated;
revoke all on public.pagos_complementos from anon, authenticated;
revoke all on public.pagos_operaciones from anon, authenticated;
revoke all on public.pagos_documentos from anon, authenticated;
revoke all on public.libro_diario from anon, authenticated;
revoke all on public.pagos_borradores from anon, authenticated;

alter table public.empresas enable row level security;
alter table public.pagos_sesiones enable row level security;
alter table public.pagos_uploads enable row level security;
alter table public.pagos_complementos enable row level security;
alter table public.pagos_operaciones enable row level security;
alter table public.pagos_documentos enable row level security;
alter table public.libro_diario enable row level security;
alter table public.pagos_borradores enable row level security;
