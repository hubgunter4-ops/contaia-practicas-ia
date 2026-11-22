-- Fase 5d: persistencia del Monitor fiscal fuera de la sesión.
--
-- La migración 20261113032000_tool_states.sql creó `tool_states` con el
-- check de tool_key en ('journal', 'ledger', 'reconciliation', 'diot',
-- 'workpapers'): ni 'payroll' (que el código ya guarda desde el Bloque
-- 55) ni 'monitor' caben en esa lista. Esta migración amplía el check a
-- las siete claves que guarda el código hoy.
--
-- IMPORTANTE: hay que aplicar esta migración en Supabase antes de que la
-- persistencia del Monitor funcione en el servidor. Hasta entonces el
-- guardado del Monitor falla en el servidor (el check rechaza la fila y
-- saveToolState devuelve { ok: false, reason: "error" }), el Monitor se
-- queda solo en la sesión y la interfaz lo tolera en silencio: ningún
-- guardado lanza y la sesión sigue funcionando.
alter table public.tool_states drop constraint tool_states_tool_key;
alter table public.tool_states add constraint tool_states_tool_key
  check (tool_key in ('journal', 'ledger', 'reconciliation', 'diot', 'workpapers', 'payroll', 'monitor'));
