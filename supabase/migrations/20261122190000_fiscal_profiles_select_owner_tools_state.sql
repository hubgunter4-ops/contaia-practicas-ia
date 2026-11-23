-- Perfil fiscal guardado en la nube por usuario y selección de perfil.
--
-- 1) La política SELECT de fiscal_profiles evaluaba solo
--    private.is_fiscal_profile_member(id), una función SECURITY DEFINER
--    que escanea la propia tabla. Durante INSERT ... RETURNING esa
--    lectura no ve la fila recién creada (instantánea de la sentencia),
--    así que toda creación de perfil fallaba con 42501 aunque el dueño
--    fuera el usuario autenticado: en producción no había ni un perfil
--    guardado. Añadir el caso directo del dueño (owner_id = auth.uid())
--    hace que INSERT ... RETURNING y cualquier cliente vuelvan a
--    funcionar; la membresía compartida se conserva tal cual.
--    El servidor además dejó de depender de RETURNING al crear (inserta
--    y relee por RFC), así que el guardado funciona en cuanto se
--    despliegue el código, con o sin esta migración. Esta migración es
--    la corrección de raíz para todos los clientes.
-- 2) tool_states admite la clave "tools": ahí vive la selección del
--    perfil fiscal del usuario (src/tools/workspace.js), para que el
--    perfil elegido siga al usuario al navegar, recargar o cambiar de
--    dispositivo. Se parte de la lista de siete claves que dejó la
--    migración 20261119000000_tool_states_monitor.sql.
--
-- Aplicar en NoraCFDI (y en NoraCFDI-Escritorio para paridad) después de
-- fusionar el cambio de código. No toca datos.
alter policy fiscal_profiles_select_member on public.fiscal_profiles
  using (owner_id = (select auth.uid()) or private.is_fiscal_profile_member(id));

alter table public.tool_states drop constraint tool_states_tool_key;
alter table public.tool_states add constraint tool_states_tool_key
  check (tool_key in ('journal', 'ledger', 'reconciliation', 'diot', 'workpapers', 'payroll', 'monitor', 'tools'));
