-- 1) Saldo de la cuenta digital (Nequi) calculado igual que el módulo Cuentas.
CREATE OR REPLACE FUNCTION public.saldo_cuentas_digitales()
RETURNS numeric LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public','pg_temp' AS $f$
DECLARE v_neg uuid := public.mi_negocio(); c record; v_desde timestamptz;
BEGIN
  IF auth.uid() IS NULL OR v_neg IS NULL THEN RETURN NULL; END IF;
  SELECT id,saldo_inicial,fecha_saldo_inicial INTO c FROM public.cuentas
   WHERE negocio_id=v_neg AND tipo<>'EFECTIVO' AND estado='ACTIVO' ORDER BY nombre LIMIT 1;
  IF NOT FOUND THEN RETURN NULL; END IF;
  v_desde := CASE WHEN c.fecha_saldo_inicial IS NULL THEN '-infinity'::timestamptz
                  ELSE (c.fecha_saldo_inicial::timestamp AT TIME ZONE 'America/Bogota') END;
  RETURN COALESCE(c.saldo_inicial,0)
    + COALESCE((SELECT sum(p.valor_pago) FROM public.pagos p JOIN public.ventas v ON v.id=p.venta_id
        WHERE p.negocio_id=v_neg AND p.estado_pago='REGISTRADO' AND v.estado_venta<>'ANULADA'
          AND p.cuenta_id=c.id AND p.fecha_hora>=v_desde),0)
    - COALESCE((SELECT sum(g.valor) FROM public.gastos g
        WHERE g.negocio_id=v_neg AND g.estado_gasto='REGISTRADO' AND g.metodo_pago<>'EFECTIVO' AND g.fecha_hora>=v_desde),0)
    - COALESCE((SELECT sum(pc.valor_pago) FROM public.pagos_compras_inventario pc
        WHERE pc.negocio_id=v_neg AND pc.metodo_pago<>'EFECTIVO' AND pc.fecha_pago>=v_desde),0);
END $f$;
REVOKE ALL ON FUNCTION public.saldo_cuentas_digitales() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.saldo_cuentas_digitales() TO authenticated, service_role;
REVOKE ALL ON FUNCTION public.efectivo_oficina() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.efectivo_oficina() TO authenticated, service_role;

-- 2) Liquidación con pago dividido: una parte en el método elegido (p. ej. efectivo, hasta lo que hay en caja)
--    y el resto por transferencia (p_pago_transferencia).
DROP FUNCTION IF EXISTS public.liquidar_barbero(uuid,date,jsonb,numeric,text,text);
CREATE OR REPLACE FUNCTION public.liquidar_barbero(
  p_barbero_id uuid, p_fecha date DEFAULT CURRENT_DATE, p_descuentos jsonb DEFAULT '[]'::jsonb,
  p_pago_inicial numeric DEFAULT 0, p_metodo_pago text DEFAULT 'EFECTIVO', p_observaciones text DEFAULT NULL,
  p_pago_transferencia numeric DEFAULT 0)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public','pg_temp' AS $function$
DECLARE
  v_negocio uuid := public.mi_negocio(); v_rol text := public.mi_rol(); v_nombre text;
  v_total_comisiones numeric(14,2) := 0; v_total_descuentos numeric(14,2) := 0; v_total_anticipos numeric(14,2) := 0; v_total_neto numeric(14,2) := 0;
  v_pago numeric(14,2) := COALESCE(p_pago_inicial,0); v_comp numeric(14,2) := COALESCE(p_pago_transferencia,0); v_total_pago numeric(14,2);
  v_restante numeric(14,2); v_disponible numeric(14,2) := 0; v_aplicar numeric(14,2);
  v_caja uuid; v_gasto uuid; v_liquidacion uuid; v_metodo text := upper(trim(COALESCE(p_metodo_pago,'EFECTIVO')));
  v_cantidad integer := 0; x record; a record;
BEGIN
  IF auth.uid() IS NULL OR v_negocio IS NULL THEN RAISE EXCEPTION 'Sesión o negocio no válido.'; END IF;
  IF COALESCE(v_rol,'') NOT IN ('ADMINISTRADOR','SUPERVISOR') THEN RAISE EXCEPTION 'No tienes permisos para liquidar barberos.'; END IF;
  IF p_fecha IS NULL THEN RAISE EXCEPTION 'Selecciona la fecha de liquidación.'; END IF;
  IF jsonb_typeof(COALESCE(p_descuentos,'[]'::jsonb)) IS DISTINCT FROM 'array' THEN RAISE EXCEPTION 'Los descuentos no tienen un formato válido.'; END IF;
  IF v_pago < 0 OR v_pago::text IN ('NaN','Infinity','-Infinity') OR v_comp < 0 OR v_comp::text IN ('NaN','Infinity','-Infinity') THEN RAISE EXCEPTION 'El pago no puede ser negativo.'; END IF;
  IF v_metodo NOT IN ('EFECTIVO','TRANSFERENCIA','TARJETA','NEQUI','DAVIPLATA') THEN RAISE EXCEPTION 'Método de pago no válido.'; END IF;
  v_total_pago := v_pago + v_comp;

  SELECT b.nombre INTO v_nombre FROM public.barberos b
  WHERE b.id=p_barbero_id AND b.negocio_id=v_negocio AND b.estado='ACTIVO' FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'El barbero no pertenece a este negocio o está inactivo.'; END IF;

  PERFORM 1 FROM public.detalle_ventas d JOIN public.ventas v ON v.id=d.venta_id AND v.negocio_id=d.negocio_id
  WHERE d.negocio_id=v_negocio AND v.barbero_id=p_barbero_id AND v.estado_venta='PAGADA' AND d.tipo_item='SERVICIO' AND d.comision_generada>0
    AND NOT EXISTS (SELECT 1 FROM public.comisiones c WHERE c.negocio_id=d.negocio_id AND c.detalle_id=d.id)
  FOR UPDATE OF d,v;

  SELECT count(*),COALESCE(sum(d.comision_generada),0) INTO v_cantidad,v_total_comisiones
  FROM public.detalle_ventas d JOIN public.ventas v ON v.id=d.venta_id AND v.negocio_id=d.negocio_id
  WHERE d.negocio_id=v_negocio AND v.barbero_id=p_barbero_id AND v.estado_venta='PAGADA' AND d.tipo_item='SERVICIO' AND d.comision_generada>0
    AND NOT EXISTS (SELECT 1 FROM public.comisiones c WHERE c.negocio_id=d.negocio_id AND c.detalle_id=d.id);
  IF v_cantidad=0 THEN RAISE EXCEPTION 'Este barbero no tiene comisiones pendientes de liquidar.'; END IF;

  FOR x IN SELECT * FROM jsonb_to_recordset(COALESCE(p_descuentos,'[]'::jsonb)) AS d(valor numeric,motivo text) LOOP
    IF x.valor IS NULL OR x.valor<=0 OR x.valor::text IN ('NaN','Infinity','-Infinity') OR length(trim(COALESCE(x.motivo,'')))<3 THEN
      RAISE EXCEPTION 'Cada descuento debe tener un valor positivo y un motivo.'; END IF;
    v_total_descuentos:=v_total_descuentos+x.valor;
  END LOOP;
  IF v_total_descuentos>v_total_comisiones THEN RAISE EXCEPTION 'Los descuentos no pueden superar las comisiones generadas.'; END IF;

  PERFORM 1 FROM public.movimientos_liquidacion_barbero m
  WHERE m.negocio_id=v_negocio AND m.barbero_id=p_barbero_id AND m.tipo_movimiento='ANTICIPO' FOR UPDATE;

  SELECT COALESCE(sum(m.valor-COALESCE((SELECT sum(ap.valor) FROM public.movimientos_liquidacion_barbero ap
    WHERE ap.movimiento_origen_id=m.id AND ap.tipo_movimiento='APLICACION_ANTICIPO'),0)),0)
  INTO v_disponible FROM public.movimientos_liquidacion_barbero m
  WHERE m.negocio_id=v_negocio AND m.barbero_id=p_barbero_id AND m.tipo_movimiento='ANTICIPO';

  v_restante:=v_total_comisiones-v_total_descuentos;
  v_total_anticipos:=LEAST(v_restante,v_disponible);
  v_total_neto:=GREATEST(0,v_restante-v_total_anticipos);
  IF v_total_pago>v_total_neto THEN RAISE EXCEPTION 'El pago no puede superar el neto por liquidar (%).',v_total_neto; END IF;

  IF v_total_pago>0 THEN
    SELECT c.id INTO v_caja FROM public.cajas c
    WHERE c.negocio_id=v_negocio AND c.estado_caja='ABIERTA' ORDER BY c.fecha_apertura DESC LIMIT 1 FOR UPDATE;
    IF v_caja IS NULL THEN RAISE EXCEPTION 'Abre la caja antes de pagar la liquidación.'; END IF;
    IF v_metodo='EFECTIVO' AND v_pago>COALESCE(public.efectivo_en_caja(),0) THEN
      RAISE EXCEPTION 'No hay suficiente efectivo en caja. Disponible: %. Intentas pagar en efectivo: %. Paga el resto por transferencia.',COALESCE(public.efectivo_en_caja(),0),v_pago;
    END IF;
  END IF;

  INSERT INTO public.liquidaciones_barbero(negocio_id,barbero_id,fecha_liquidacion,total_comisiones,total_descuentos,total_anticipos,
    total_neto,total_pagado,saldo_pendiente,estado_liquidacion,caja_id,usuario_registro,observaciones)
  VALUES(v_negocio,p_barbero_id,p_fecha,v_total_comisiones,v_total_descuentos,v_total_anticipos,
    v_total_neto,0,v_total_neto,CASE WHEN v_total_neto=0 THEN 'PAGADA' ELSE 'PENDIENTE' END,
    v_caja,auth.uid(),NULLIF(trim(COALESCE(p_observaciones,'')),'')) RETURNING id INTO v_liquidacion;

  INSERT INTO public.comisiones(negocio_id,barbero_id,detalle_id,fecha_generacion,valor_base,porcentaje,valor_comision,estado_liquidacion,fecha_pago,liquidacion_id)
  SELECT d.negocio_id,p_barbero_id,d.id,
    COALESCE((SELECT max(pg.fecha_hora) FROM public.pagos pg WHERE pg.venta_id=v.id AND pg.negocio_id=v_negocio AND pg.estado_pago='REGISTRADO'),v.fecha_hora),
    COALESCE(d.base_comision,d.subtotal,0),d.porcentaje_comision_aplicado,d.comision_generada,'LIQUIDADA',now(),v_liquidacion
  FROM public.detalle_ventas d JOIN public.ventas v ON v.id=d.venta_id AND v.negocio_id=d.negocio_id
  WHERE d.negocio_id=v_negocio AND v.barbero_id=p_barbero_id AND v.estado_venta='PAGADA' AND d.tipo_item='SERVICIO' AND d.comision_generada>0
    AND NOT EXISTS(SELECT 1 FROM public.comisiones c WHERE c.negocio_id=d.negocio_id AND c.detalle_id=d.id);

  v_restante:=v_total_anticipos;
  FOR a IN
    SELECT m.id,m.valor,COALESCE((SELECT sum(ap.valor) FROM public.movimientos_liquidacion_barbero ap
      WHERE ap.movimiento_origen_id=m.id AND ap.tipo_movimiento='APLICACION_ANTICIPO'),0) AS aplicado
    FROM public.movimientos_liquidacion_barbero m
    WHERE m.negocio_id=v_negocio AND m.barbero_id=p_barbero_id AND m.tipo_movimiento='ANTICIPO'
    ORDER BY m.fecha_hora FOR UPDATE OF m
  LOOP
    EXIT WHEN v_restante<=0;
    v_aplicar:=LEAST(v_restante,a.valor-a.aplicado);
    IF v_aplicar>0 THEN
      INSERT INTO public.movimientos_liquidacion_barbero(negocio_id,barbero_id,liquidacion_id,movimiento_origen_id,tipo_movimiento,valor,motivo,usuario_registro)
      VALUES(v_negocio,p_barbero_id,v_liquidacion,a.id,'APLICACION_ANTICIPO',v_aplicar,'Aplicación de anticipo a liquidación diaria',auth.uid());
      v_restante:=v_restante-v_aplicar;
    END IF;
  END LOOP;

  FOR x IN SELECT * FROM jsonb_to_recordset(COALESCE(p_descuentos,'[]'::jsonb)) AS d(valor numeric,motivo text) LOOP
    INSERT INTO public.movimientos_liquidacion_barbero(negocio_id,barbero_id,liquidacion_id,tipo_movimiento,valor,motivo,usuario_registro)
    VALUES(v_negocio,p_barbero_id,v_liquidacion,'DESCUENTO',x.valor,trim(x.motivo),auth.uid());
  END LOOP;

  IF v_pago>0 THEN
    INSERT INTO public.gastos(negocio_id,categoria_gasto,descripcion,valor,metodo_pago,usuario_registro,caja_id)
    VALUES(v_negocio,'COMISIONES','Liquidación a '||v_nombre||CASE WHEN v_comp>0 THEN ' (parte en '||lower(v_metodo)||')' ELSE '' END,v_pago,v_metodo,auth.uid(),v_caja) RETURNING id INTO v_gasto;
    INSERT INTO public.movimientos_liquidacion_barbero(negocio_id,barbero_id,liquidacion_id,tipo_movimiento,valor,metodo_pago,motivo,gasto_id,caja_id,usuario_registro)
    VALUES(v_negocio,p_barbero_id,v_liquidacion,'ABONO',v_pago,v_metodo,'Pago inicial de liquidación',v_gasto,v_caja,auth.uid());
  END IF;
  IF v_comp>0 THEN
    INSERT INTO public.gastos(negocio_id,categoria_gasto,descripcion,valor,metodo_pago,usuario_registro,caja_id)
    VALUES(v_negocio,'COMISIONES','Liquidación a '||v_nombre||CASE WHEN v_pago>0 THEN ' (parte por transferencia)' ELSE '' END,v_comp,'TRANSFERENCIA',auth.uid(),v_caja) RETURNING id INTO v_gasto;
    INSERT INTO public.movimientos_liquidacion_barbero(negocio_id,barbero_id,liquidacion_id,tipo_movimiento,valor,metodo_pago,motivo,gasto_id,caja_id,usuario_registro)
    VALUES(v_negocio,p_barbero_id,v_liquidacion,'ABONO',v_comp,'TRANSFERENCIA','Pago por transferencia de liquidación',v_gasto,v_caja,auth.uid());
  END IF;

  UPDATE public.liquidaciones_barbero
  SET total_pagado=v_total_pago, saldo_pendiente=GREATEST(0,v_total_neto-v_total_pago),
      estado_liquidacion=CASE WHEN v_total_neto<=v_total_pago THEN 'PAGADA' WHEN v_total_pago>0 THEN 'PARCIAL' ELSE 'PENDIENTE' END
  WHERE id=v_liquidacion AND negocio_id=v_negocio;

  RETURN jsonb_build_object('liquidacion_id',v_liquidacion,'barbero',v_nombre,'total_comisiones',v_total_comisiones,
    'total_descuentos',v_total_descuentos,'total_anticipos',v_total_anticipos,'total_neto',v_total_neto,
    'total_pagado',v_total_pago,'pago_efectivo_metodo',v_pago,'pago_transferencia',v_comp,
    'saldo_pendiente',GREATEST(0,v_total_neto-v_total_pago),'comisiones',v_cantidad);
END;
$function$;
REVOKE ALL ON FUNCTION public.liquidar_barbero(uuid,date,jsonb,numeric,text,text,numeric) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.liquidar_barbero(uuid,date,jsonb,numeric,text,text,numeric) TO authenticated, service_role;
