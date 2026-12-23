-- Destino Barber: una cita se puede cobrar antes de su hora y con el barbero que realmente atendió.
-- La cita conserva a quien la consiguió; la venta queda a nombre de quien atendió.
-- Quien cobra decide si la comisión del servicio es para el barbero que atendió o queda para la empresa.
-- Aditivo y por interruptor: con cobro_cita_flexible=false (Dhbarber) todo sigue igual.
alter table public.negocios add column if not exists cobro_cita_flexible boolean not null default false;
update public.negocios set cobro_cita_flexible = true where id = 'fe12118c-488b-4246-bf5c-e28070f71a77';

do $$
declare d text; a text;
begin
  d := pg_get_functiondef('public.registrar_venta_transaccional(uuid,uuid,numeric,uuid,jsonb,jsonb)'::regprocedure);
  a := 'OR v_cita.barbero_id IS DISTINCT FROM p_barbero_id';
  if position(a in d)=0 then raise exception 'ancla no encontrada'; end if;
  d := replace(d, a, 'OR (v_cita.barbero_id IS DISTINCT FROM p_barbero_id AND COALESCE(current_setting(''app.cobro_cita_barbero'',true),'''')<>''1'')');
  execute d;
end $$;

create or replace function public.registrar_venta_cita_flexible(
  p_cliente_id uuid, p_barbero_id uuid, p_descuento numeric, p_cita_id uuid,
  p_detalles jsonb, p_pagos jsonb, p_comision_barbero boolean default true)
returns jsonb language plpgsql security definer set search_path = '' as $f$
declare r jsonb; v_neg uuid := public.mi_negocio();
begin
  if coalesce(public.mi_rol(),'') not in ('ADMINISTRADOR','SUPERVISOR') then
    raise exception 'Solo caja o administración puede cobrar una cita con otro barbero.';
  end if;
  if not coalesce((select n.cobro_cita_flexible from public.negocios n where n.id = v_neg), false) then
    raise exception 'Esta opción no está habilitada para este negocio.';
  end if;
  perform set_config('app.cobro_cita_barbero','1',true);
  r := public.registrar_venta_transaccional(p_cliente_id,p_barbero_id,p_descuento,p_cita_id,p_detalles,p_pagos);
  perform set_config('app.cobro_cita_barbero','',true);
  if not coalesce(p_comision_barbero,true) then
    update public.detalle_ventas
       set comision_generada = 0, porcentaje_comision_aplicado = 0, base_comision = 0
     where negocio_id = v_neg and venta_id = (r->>'venta_id')::uuid and tipo_item = 'SERVICIO';
  end if;
  return r;
end $f$;
revoke all on function public.registrar_venta_cita_flexible(uuid,uuid,numeric,uuid,jsonb,jsonb,boolean) from public, anon;
grant execute on function public.registrar_venta_cita_flexible(uuid,uuid,numeric,uuid,jsonb,jsonb,boolean) to authenticated;
