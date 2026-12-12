-- Permite al administrador ELIMINAR una venta ya ANULADA o una cita ya CANCELADA.
-- Seguridad: solo ADMINISTRADOR/SUPERVISOR del mismo negocio; solo estados anulada/cancelada;
-- no se elimina una venta con comisiones ya liquidadas. Borra dependientes por FK de forma recursiva.
create or replace function public._borrar_con_dependientes(p_tabla regclass, p_ids uuid[])
returns void language plpgsql security definer set search_path=public as $$
declare r record; hijos uuid[];
begin
  if p_ids is null or array_length(p_ids,1) is null then return; end if;
  for r in select c.conrelid::regclass as tabla, a.attname as col, c.confdeltype as acc, c.conrelid as oid_t
           from pg_constraint c join pg_attribute a on a.attrelid=c.conrelid and a.attnum=c.conkey[1]
           where c.contype='f' and c.confrelid=p_tabla and array_length(c.conkey,1)=1
  loop
    if r.acc='a' or r.acc='r' then
      execute format('select coalesce(array_agg(id),''{}'') from %s where %I = any($1)',r.tabla,r.col) into hijos using p_ids;
      if array_length(hijos,1)>0 then perform public._borrar_con_dependientes(r.tabla,hijos); end if;
      execute format('delete from %s where %I = any($1)',r.tabla,r.col) using p_ids;
    end if;
  end loop;
  execute format('delete from %s where id = any($1)',p_tabla) using p_ids;
end $$;
revoke all on function public._borrar_con_dependientes(regclass,uuid[]) from public, anon, authenticated;

create or replace function public.eliminar_venta_anulada(p_venta_id uuid)
returns void language plpgsql security definer set search_path=public as $$
declare v record;
begin
  if mi_rol() not in ('ADMINISTRADOR','SUPERVISOR') then raise exception 'Solo un administrador puede eliminar ventas.'; end if;
  select * into v from ventas where id=p_venta_id and negocio_id=mi_negocio();
  if not found then raise exception 'Venta no encontrada.'; end if;
  if v.estado_venta<>'ANULADA' then raise exception 'Solo se puede eliminar una venta que ya está anulada.'; end if;
  if exists(select 1 from comisiones c join detalle_ventas d on d.id=c.detalle_id where d.venta_id=p_venta_id and c.estado_liquidacion<>'PENDIENTE') then
    raise exception 'Esta venta tiene comisiones ya liquidadas; no se puede eliminar.'; end if;
  perform public._borrar_con_dependientes('public.ventas'::regclass,array[p_venta_id]);
end $$;
grant execute on function public.eliminar_venta_anulada(uuid) to authenticated;

create or replace function public.eliminar_cita_cancelada(p_cita_id uuid)
returns void language plpgsql security definer set search_path=public as $$
declare c record;
begin
  if mi_rol() not in ('ADMINISTRADOR','SUPERVISOR') then raise exception 'Solo un administrador puede eliminar citas.'; end if;
  select * into c from citas where id=p_cita_id and negocio_id=mi_negocio();
  if not found then raise exception 'Cita no encontrada.'; end if;
  if c.estado not in ('CANCELADA','NO_ASISTIO') then raise exception 'Solo se puede eliminar una cita cancelada.'; end if;
  if exists(select 1 from ventas where cita_id=p_cita_id and estado_venta<>'ANULADA') then raise exception 'La cita tiene una venta activa.'; end if;
  perform public._borrar_con_dependientes('public.citas'::regclass,array[p_cita_id]);
end $$;
grant execute on function public.eliminar_cita_cancelada(uuid) to authenticated;
