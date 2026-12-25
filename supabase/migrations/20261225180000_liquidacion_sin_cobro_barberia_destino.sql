-- Destino Barber: al liquidar, la administración puede decidir que ese día la barbería no cobra su parte
-- y el barbero recibe el 100% del valor del servicio. Es opcional, por liquidación, y solo si el negocio lo tiene activado.
alter table public.negocios add column if not exists liquidacion_sin_cobro_barberia boolean not null default false;
update public.negocios set liquidacion_sin_cobro_barberia=true where id='fe12118c-488b-4246-bf5c-e28070f71a77';

do $$
declare d text;
begin
  select pg_get_functiondef('public.liquidar_barbero(uuid,date,jsonb,numeric,text,text,numeric)'::regprocedure) into d;
  if position('app.liquidacion_cien' in d)>0 then return; end if;
  -- variable
  if position('v_cantidad integer := 0; x record; a record;' in d)=0 then raise exception 'ancla 1'; end if;
  d:=replace(d,'v_cantidad integer := 0; x record; a record;','v_cantidad integer := 0; x record; a record;'||chr(10)||'  v_cien boolean := COALESCE(current_setting(''app.liquidacion_cien'',true),'''')=''1'';');
  -- suma de comisiones
  if position('SELECT count(*),COALESCE(sum(d.comision_generada),0) INTO v_cantidad,v_total_comisiones' in d)=0 then raise exception 'ancla 2'; end if;
  d:=replace(d,'SELECT count(*),COALESCE(sum(d.comision_generada),0) INTO v_cantidad,v_total_comisiones','SELECT count(*),COALESCE(sum(CASE WHEN v_cien THEN COALESCE(d.base_comision,d.subtotal,0) ELSE d.comision_generada END),0) INTO v_cantidad,v_total_comisiones');
  -- observaciones
  if position('NULLIF(trim(COALESCE(p_observaciones,'''')),'''')) RETURNING id INTO v_liquidacion;' in d)=0 then raise exception 'ancla 3'; end if;
  d:=replace(d,'NULLIF(trim(COALESCE(p_observaciones,'''')),'''')) RETURNING id INTO v_liquidacion;','NULLIF(trim(COALESCE(p_observaciones,'''')||CASE WHEN v_cien THEN '' [Sin cobro de la barbería: el barbero recibe el 100% del servicio]'' ELSE '''' END),'''')) RETURNING id INTO v_liquidacion;');
  -- filas de comisiones
  if position('COALESCE(d.base_comision,d.subtotal,0),d.porcentaje_comision_aplicado,d.comision_generada,''LIQUIDADA''' in d)=0 then raise exception 'ancla 4'; end if;
  d:=replace(d,'COALESCE(d.base_comision,d.subtotal,0),d.porcentaje_comision_aplicado,d.comision_generada,''LIQUIDADA''','COALESCE(d.base_comision,d.subtotal,0),CASE WHEN v_cien THEN 100 ELSE d.porcentaje_comision_aplicado END,CASE WHEN v_cien THEN COALESCE(d.base_comision,d.subtotal,0) ELSE d.comision_generada END,''LIQUIDADA''');
  execute d;
end $$;

create or replace function public.liquidar_barbero_con_fuentes_100(
  p_barbero_id uuid, p_fecha date, p_descuentos jsonb, p_pago_caja numeric, p_pago_oficina numeric, p_pago_nequi numeric, p_observaciones text default null)
returns jsonb language plpgsql security definer set search_path to 'public','pg_temp' as $f$
begin
  if auth.uid() is null or public.mi_negocio() is null or coalesce(public.mi_rol(),'') not in ('ADMINISTRADOR','SUPERVISOR') then
    raise exception 'No tienes permisos para liquidar barberos.'; end if;
  if not exists (select 1 from public.negocios n where n.id=public.mi_negocio() and n.liquidacion_sin_cobro_barberia) then
    raise exception 'Esta opción no está activada para tu negocio.'; end if;
  perform set_config('app.liquidacion_cien','1',true);
  return public.liquidar_barbero_con_fuentes(p_barbero_id,p_fecha,p_descuentos,p_pago_caja,p_pago_oficina,p_pago_nequi,p_observaciones);
end $f$;
revoke all on function public.liquidar_barbero_con_fuentes_100(uuid,date,jsonb,numeric,numeric,numeric,text) from public, anon;
grant execute on function public.liquidar_barbero_con_fuentes_100(uuid,date,jsonb,numeric,numeric,numeric,text) to authenticated;
