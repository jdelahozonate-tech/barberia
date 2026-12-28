-- Dhbarber: el barbero es obligatorio al vender servicios (las ventas de solo productos siguen sin pedirlo).
-- Interruptor por negocio ya existente; Destino ya lo tenía activo.
update public.negocios set barbero_obligatorio_servicios = true where id = '8bc917cd-8c50-49b0-a56d-eca06747d29d';
