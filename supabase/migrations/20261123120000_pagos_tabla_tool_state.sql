-- Tablas de complementos de pago: persistencia del borrador fuera de la sesión.
--
-- La migración 20261122190000 dejó el check de tool_key en ocho claves
-- ('journal', 'ledger', 'reconciliation', 'diot', 'workpapers', 'payroll',
-- 'monitor', 'tools'). La nueva herramienta guarda su borrador (filas de
-- la tabla de complementos de pago) en tool_states con la clave
-- "pagos-tabla" (src/pagos-tabla/island.js, debounce de 1 s como el resto
-- de herramientas). Sin esta ampliación el guardado del servidor rechaza
-- la fila y la herramienta se queda solo en la sesión, que la interfaz
-- tolera en silencio.
--
-- Aplicar en NoraCFDI (y en NoraCFDI-Escritorio para paridad) después de
-- fusionar el cambio de código. No toca datos.
alter table public.tool_states drop constraint tool_states_tool_key;
alter table public.tool_states add constraint tool_states_tool_key
  check (tool_key in ('journal', 'ledger', 'reconciliation', 'diot', 'workpapers', 'payroll', 'monitor', 'tools', 'pagos-tabla'));
