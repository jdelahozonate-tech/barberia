-- Deja una venta como fiado cuando se registró por error como pagada.
-- No borra nada: los pagos quedan en estado ANULADO (historial) y la venta vuelve a PENDIENTE por su saldo.
-- Caja, cuentas y reportes ignoran los pagos ANULADOS, así que se actualizan solos.
CREATE OR REPLACE FUNCTION public.dejar_venta_como_fiado(p_venta_id uuid, p_motivo text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public','pg_temp' AS $$
DECLARE
  v_negocio uuid := public.mi_negocio();
  v public.ventas%ROWTYPE;
  v_caja public.cajas%ROWTYPE;
  pg public.pagos%ROWTYPE;
  v_revertido numeric := 0;
  v_digital numeric := 0;
  v_cuenta uuid;
  v_saldo numeric;
BEGIN
  IF auth.uid() IS NULL OR v_negocio IS NULL OR COALESCE(public.mi_rol(),'') NOT IN ('ADMINISTRADOR','SUPERVISOR') THEN
    RAISE EXCEPTION 'Solo administración puede dejar una venta como fiado.';
  END IF;
  IF length(btrim(COALESCE(p_motivo,''))) < 3 THEN RAISE EXCEPTION 'Escribe el motivo.'; END IF;

  SELECT * INTO v FROM public.ventas WHERE id=p_venta_id AND negocio_id=v_negocio FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'No se encontró la venta en este negocio.'; END IF;
  IF v.estado_venta='ANULADA' THEN RAISE EXCEPTION 'La venta está anulada.'; END IF;
  IF v.cliente_id IS NULL THEN RAISE EXCEPTION 'Para dejar una venta como fiado debe tener un cliente responsable de la deuda.'; END IF;
  IF NOT EXISTS (SELECT 1 FROM public.negocios n WHERE n.id=v_negocio AND n.permitir_saldos IS TRUE) THEN
    RAISE EXCEPTION 'Este negocio no permite fiados.';
  END IF;

  SELECT * INTO v_caja FROM public.cajas WHERE negocio_id=v_negocio AND estado_caja='ABIERTA' ORDER BY fecha_apertura DESC LIMIT 1 FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Abre o reabre la caja del turno para corregir esta venta.'; END IF;
  IF v.caja_id IS DISTINCT FROM v_caja.id THEN
    RAISE EXCEPTION 'La venta pertenece a otra caja. Reabre esa caja para corregirla.';
  END IF;

  SELECT COALESCE(SUM(valor_pago),0) INTO v_revertido FROM public.pagos
   WHERE venta_id=v.id AND negocio_id=v_negocio AND estado_pago='REGISTRADO';
  IF v_revertido <= 0 THEN RAISE EXCEPTION 'La venta no tiene pagos registrados; ya está pendiente.'; END IF;

  -- Si parte del dinero había entrado por transferencia, la cuenta no puede quedar en negativo.
  FOR v_cuenta, v_digital IN
    SELECT cuenta_id, SUM(valor_pago) FROM public.pagos
     WHERE venta_id=v.id AND negocio_id=v_negocio AND estado_pago='REGISTRADO' AND cuenta_id IS NOT NULL GROUP BY cuenta_id
  LOOP
    v_saldo := public.saldo_cuenta_financiera(v_cuenta);
    IF v_saldo - v_digital < 0 THEN
      RAISE EXCEPTION 'No se puede revertir: la cuenta quedaría en negativo (saldo actual %). Concilia la cuenta primero.', v_saldo;
    END IF;
  END LOOP;

  FOR pg IN SELECT * FROM public.pagos WHERE venta_id=v.id AND negocio_id=v_negocio AND estado_pago='REGISTRADO' FOR UPDATE LOOP
    UPDATE public.pagos SET estado_pago='ANULADO' WHERE id=pg.id;
    INSERT INTO public.correcciones_pago_venta(negocio_id,venta_id,pago_id,valor,metodo_anterior,metodo_nuevo,cuenta_anterior,cuenta_nueva,caja_cerrada,motivo,usuario_id)
    VALUES (v_negocio,v.id,pg.id,pg.valor_pago,
      CASE WHEN pg.metodo_pago IN ('TRANSFERENCIA','NEQUI') THEN 'TRANSFERENCIA' ELSE 'EFECTIVO' END,
      'FIADO',pg.cuenta_id,NULL,false,btrim(p_motivo),auth.uid());
  END LOOP;

  RETURN jsonb_build_object('venta_id',v.id,'revertido',v_revertido);
END;
$$;
REVOKE ALL ON FUNCTION public.dejar_venta_como_fiado(uuid,text) FROM anon, PUBLIC;
GRANT EXECUTE ON FUNCTION public.dejar_venta_como_fiado(uuid,text) TO authenticated;
