-- Permite al administrador ELIMINAR una venta ya ANULADA o una cita ya CANCELADA.
-- Seguridad: solo ADMINISTRADOR/SUPERVISOR del mismo negocio; solo estados anulada/cancelada;
-- no se elimina una venta con comisiones ya liquidadas. Pagos, detalle e inventario se borran en cascada; las atenciones quedan sin venta.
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
  delete from comisiones where detalle_id in (select id from detalle_ventas where venta_id=p_venta_id);
  delete from correcciones_pago_venta where venta_id=p_venta_id;
  update atenciones set venta_id=null where venta_id=p_venta_id;
  delete from ventas where id=p_venta_id;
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
  delete from comisiones where detalle_id in (select d.id from detalle_ventas d join ventas v on v.id=d.venta_id where v.cita_id=p_cita_id);
  delete from correcciones_pago_venta where venta_id in (select id from ventas where cita_id=p_cita_id);
  update atenciones set venta_id=null where venta_id in (select id from ventas where cita_id=p_cita_id);
  delete from ventas where cita_id=p_cita_id;
  delete from citas where id=p_cita_id;
end $$;
grant execute on function public.eliminar_cita_cancelada(uuid) to authenticated;
