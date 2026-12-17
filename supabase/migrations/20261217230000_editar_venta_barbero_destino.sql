-- Editar venta (negocios con el interruptor activo, hoy Destino):
--  1) una venta registrada SIN barbero se puede editar para asignarle uno (antes fallaba con "factura anterior al historial de porcentajes");
--  2) si se cambia el barbero, la comisión usa el porcentaje del barbero nuevo (antes se arrastraba el del barbero anterior).
-- Con el interruptor apagado (Dhbarber) el comportamiento es exactamente el anterior.
alter table public.negocios add column if not exists editar_venta_cambia_barbero boolean not null default false;
update public.negocios set editar_venta_cambia_barbero = true where id = 'fe12118c-488b-4246-bf5c-e28070f71a77';

do $$
declare d text; a1 text; a2 text; flag text := 'COALESCE((SELECT n.editar_venta_cambia_barbero FROM public.negocios n WHERE n.id=v_negocio),false)';
begin
  d := pg_get_functiondef('public.editar_venta(uuid,uuid,uuid,numeric,jsonb)'::regprocedure);
  a1 := 'RAISE EXCEPTION ''Esta factura es anterior al historial de porcentajes. No se puede editar para evitar cambiar retroactivamente su comisión.'';';
  a2 := 'v_porcentaje := v_porcentaje_anterior;';
  if position(a1 in d)=0 or position(a2 in d)=0 then raise exception 'ancla no encontrada'; end if;
  d := replace(d, a1, 'IF NOT ' || flag || ' OR v_barbero_anterior IS NOT NULL THEN ' || a1 || ' END IF;');
  d := replace(d, a2, 'IF NOT ' || flag || ' OR p_barbero_id IS NOT DISTINCT FROM v_barbero_anterior THEN ' || a2 || ' END IF;');
  execute d;
end $$;
