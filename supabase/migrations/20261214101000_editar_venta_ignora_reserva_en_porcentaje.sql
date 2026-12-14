-- editar_venta tomaba el MAX del porcentaje de todas las líneas de servicio, incluida la reserva (75%),
-- y recalculaba el servicio con 75% en vez del porcentaje del barbero. Se excluyen las líneas CITA.
do $$
declare d text; a text;
begin
  d := pg_get_functiondef('public.editar_venta'::regproc);
  a := 'AND tipo_item = ''SERVICIO'' AND porcentaje_comision_aplicado IS NOT NULL;';
  if position(a in d)=0 then raise exception 'ancla no encontrada'; end if;
  d := replace(d,a,'AND tipo_item = ''SERVICIO'' AND porcentaje_comision_aplicado IS NOT NULL AND servicio_id NOT IN (SELECT id FROM public.servicios WHERE categoria=''CITA'' AND negocio_id=v_negocio);');
  execute d;
end $$;
