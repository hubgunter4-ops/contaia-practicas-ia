-- Creador de tablas híbrido: persistencia del borrador fuera de la sesión.
--
-- La migración 20261123120000 dejó el check de tool_key en nueve claves
-- ('journal', 'ledger', 'reconciliation', 'diot', 'workpapers', 'payroll',
-- 'monitor', 'tools', 'pagos-tabla'). La nueva herramienta guarda su
-- borrador (plantilla, columnas, periodo y cliente activo) en tool_states
-- con la clave "tablas-hibrido" (src/tablas-hibrido/island.js, debounce como
-- el resto de herramientas). Sin esta ampliación el guardado del servidor
-- rechaza la fila y la herramienta se queda solo en la sesión, que la
-- interfaz tolera en silencio.
--
-- Aplicar en NoraCFDI (y en NoraCFDI-Escritorio para paridad) después de
-- fusionar el cambio de código. No toca datos. PENDIENTE: no aplicada.
alter table public.tool_states drop constraint tool_states_tool_key;
alter table public.tool_states add constraint tool_states_tool_key
  check (tool_key in ('journal', 'ledger', 'reconciliation', 'diot', 'workpapers', 'payroll', 'monitor', 'tools', 'pagos-tabla', 'tablas-hibrido'));
