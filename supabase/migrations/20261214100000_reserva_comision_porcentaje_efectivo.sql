-- Corrección: al quedar PAGADA la venta, la comisión se recalcula como base*porcentaje.
-- Para que la reserva pague exactamente $1.500, la línea "Cita (reserva)" guarda base=precio y
-- porcentaje efectivo = comisión_fija/precio*100 (75% cuando $1.500 de $2.000).
do $$
declare d text; a text;
begin
  d := pg_get_functiondef('public.registrar_venta_transaccional'::regproc);
  a := 'LEAST(v_linea,(SELECT n.reserva_barbero_comision FROM public.negocios n WHERE n.id=v_negocio)) ELSE ROUND(v_base*v_porcentaje/100,2) END;';
  if position(a in d)=0 then raise exception 'ancla registrar no encontrada'; end if;
  d := replace(d,a,a||'
      IF v_servicio.categoria=''CITA'' AND v_linea>0 AND COALESCE((SELECT n.reserva_barbero_comision FROM public.negocios n WHERE n.id=v_negocio),0)>0 THEN
        v_base := v_linea; v_porcentaje := ROUND(v_comision*100/v_linea,2);
      END IF;');
  execute d;

  d := pg_get_functiondef('public.editar_venta'::regproc);
  a := 'SET comision_generada=LEAST(dv.subtotal,(SELECT n.reserva_barbero_comision FROM public.negocios n WHERE n.id=v_negocio))';
  if position(a in d)=0 then raise exception 'ancla editar no encontrada'; end if;
  d := replace(d,a,'SET base_comision=dv.subtotal, porcentaje_comision_aplicado=ROUND(LEAST(dv.subtotal,(SELECT n.reserva_barbero_comision FROM public.negocios n WHERE n.id=v_negocio))*100/NULLIF(dv.subtotal,0),2), comision_generada=LEAST(dv.subtotal,(SELECT n.reserva_barbero_comision FROM public.negocios n WHERE n.id=v_negocio))');
  execute d;
end $$;
