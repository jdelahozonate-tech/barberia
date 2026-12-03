-- Pagos de liquidaciones y anticipos con fuente explícita. Cada abono crea un único gasto y un único movimiento laboral.
CREATE OR REPLACE FUNCTION public.liquidar_barbero_con_fuentes(
  p_barbero_id uuid,
  p_fecha date,
  p_descuentos jsonb,
  p_pago_caja numeric,
  p_pago_oficina numeric,
  p_pago_nequi numeric,
  p_observaciones text DEFAULT NULL
) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER
SET search_path TO 'public','pg_temp'
AS $$
DECLARE
  v_base jsonb;
  v_liquidacion uuid;
  v_negocio uuid := public.mi_negocio();
  v_caja uuid;
  v_efectivo uuid;
  v_nequi uuid;
  v_saldo numeric;
  v_total numeric;
  v_pagado numeric := COALESCE(p_pago_caja,0)+COALESCE(p_pago_oficina,0)+COALESCE(p_pago_nequi,0);
  v_gasto uuid;
  v_metodo text;
  v_valor numeric;
  v_fuente text;
  v_item record;
BEGIN
  IF auth.uid() IS NULL OR v_negocio IS NULL OR COALESCE(public.mi_rol(),'') NOT IN ('ADMINISTRADOR','SUPERVISOR') THEN
    RAISE EXCEPTION 'No tienes permisos para liquidar barberos.';
  END IF;
  IF COALESCE(p_pago_caja,0)<0 OR COALESCE(p_pago_oficina,0)<0 OR COALESCE(p_pago_nequi,0)<0
     OR p_pago_caja::text IN ('NaN','Infinity','-Infinity')
     OR p_pago_oficina::text IN ('NaN','Infinity','-Infinity')
     OR p_pago_nequi::text IN ('NaN','Infinity','-Infinity') THEN
    RAISE EXCEPTION 'Los valores de pago deben ser válidos y no negativos.';
  END IF;

  -- Reutiliza el cálculo y la creación transaccional ya existente, sin registrar abonos todavía.
  v_base := public.liquidar_barbero(p_barbero_id,p_fecha,COALESCE(p_descuentos,'[]'::jsonb),0,'EFECTIVO',0,p_observaciones);
  v_liquidacion := (v_base->>'liquidacion_id')::uuid;
  v_total := COALESCE((v_base->>'total_neto')::numeric,0);
  IF v_pagado>v_total THEN RAISE EXCEPTION 'El pago supera el neto de la liquidación (%).',v_total; END IF;

  IF COALESCE(p_pago_caja,0)>0 THEN
    SELECT id INTO v_caja FROM public.cajas
     WHERE negocio_id=v_negocio AND estado_caja='ABIERTA'
     ORDER BY fecha_apertura DESC LIMIT 1 FOR UPDATE;
    IF v_caja IS NULL THEN RAISE EXCEPTION 'No hay caja abierta para pagar con efectivo del cajón.'; END IF;
    v_saldo := COALESCE(public.efectivo_en_caja(),0);
    IF p_pago_caja>v_saldo THEN RAISE EXCEPTION 'Efectivo insuficiente en caja. Disponible: %.',v_saldo; END IF;
  END IF;

  IF COALESCE(p_pago_oficina,0)>0 THEN
    SELECT id INTO v_efectivo FROM public.cuentas
     WHERE negocio_id=v_negocio AND tipo='EFECTIVO' AND estado='ACTIVO'
     ORDER BY nombre LIMIT 1 FOR UPDATE;
    IF v_efectivo IS NULL THEN RAISE EXCEPTION 'No existe Efectivo oficina.'; END IF;
    v_saldo := public.saldo_cuenta_financiera(v_efectivo);
    IF p_pago_oficina>v_saldo THEN RAISE EXCEPTION 'Saldo insuficiente en Efectivo oficina. Disponible: %.',v_saldo; END IF;
  END IF;

  IF COALESCE(p_pago_nequi,0)>0 THEN
    SELECT id INTO v_nequi FROM public.cuentas
     WHERE negocio_id=v_negocio AND tipo='NEQUI' AND estado='ACTIVO'
     ORDER BY nombre LIMIT 1 FOR UPDATE;
    IF v_nequi IS NULL THEN RAISE EXCEPTION 'No existe la cuenta Nequi.'; END IF;
    v_saldo := public.saldo_cuenta_financiera(v_nequi);
    IF p_pago_nequi>v_saldo THEN RAISE EXCEPTION 'Saldo insuficiente en Nequi. Disponible: %.',v_saldo; END IF;
  END IF;

  FOR v_item IN
    SELECT * FROM (VALUES ('CAJA',COALESCE(p_pago_caja,0)),('OFICINA',COALESCE(p_pago_oficina,0)),('NEQUI',COALESCE(p_pago_nequi,0))) AS s(fuente,valor)
  LOOP
    v_fuente := v_item.fuente;
    v_valor := v_item.valor;
    IF v_valor<=0 THEN CONTINUE; END IF;
    v_metodo := CASE WHEN v_fuente IN ('CAJA','OFICINA') THEN 'EFECTIVO' ELSE 'TRANSFERENCIA' END;
    INSERT INTO public.gastos(negocio_id,categoria_gasto,descripcion,valor,metodo_pago,usuario_registro,caja_id,cuenta_id)
    VALUES(v_negocio,'COMISIONES','Liquidación a barbero '||p_barbero_id::text||' · '||v_fuente,
      v_valor,v_metodo,auth.uid(),CASE WHEN v_fuente='CAJA' THEN v_caja ELSE NULL END,
      CASE WHEN v_fuente='OFICINA' THEN v_efectivo WHEN v_fuente='NEQUI' THEN v_nequi ELSE NULL END)
    RETURNING id INTO v_gasto;

    INSERT INTO public.movimientos_liquidacion_barbero(
      negocio_id,barbero_id,liquidacion_id,tipo_movimiento,valor,metodo_pago,motivo,gasto_id,caja_id,usuario_registro
    ) VALUES(v_negocio,p_barbero_id,v_liquidacion,'ABONO',v_valor,v_metodo,
      'Pago de liquidación desde '||v_fuente,v_gasto,CASE WHEN v_fuente='CAJA' THEN v_caja ELSE NULL END,auth.uid());
  END LOOP;

  UPDATE public.liquidaciones_barbero
   SET total_pagado=v_pagado,
       saldo_pendiente=GREATEST(0,total_neto-v_pagado),
       estado_liquidacion=CASE WHEN total_neto<=v_pagado THEN 'PAGADA' WHEN v_pagado>0 THEN 'PARCIAL' ELSE 'PENDIENTE' END,
       caja_id=COALESCE(v_caja,caja_id)
   WHERE id=v_liquidacion AND negocio_id=v_negocio;

  RETURN v_base || jsonb_build_object('total_pagado',v_pagado,'saldo_pendiente',GREATEST(0,v_total-v_pagado),
    'pago_caja',COALESCE(p_pago_caja,0),'pago_oficina',COALESCE(p_pago_oficina,0),'pago_nequi',COALESCE(p_pago_nequi,0));
END;
$$;
REVOKE ALL ON FUNCTION public.liquidar_barbero_con_fuentes(uuid,date,jsonb,numeric,numeric,numeric,text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.liquidar_barbero_con_fuentes(uuid,date,jsonb,numeric,numeric,numeric,text) TO authenticated;

CREATE OR REPLACE FUNCTION public.registrar_anticipo_barbero_fuente(
  p_barbero_id uuid,p_valor numeric,p_motivo text,p_fuente text
) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER
SET search_path TO 'public','pg_temp'
AS $$
DECLARE
  v_negocio uuid := public.mi_negocio();
  v_nombre text;
  v_fuente text := upper(trim(COALESCE(p_fuente,'')));
  v_caja uuid;
  v_cuenta uuid;
  v_tipo text;
  v_metodo text;
  v_saldo numeric;
  v_gasto uuid;
  v_movimiento uuid;
BEGIN
  IF auth.uid() IS NULL OR v_negocio IS NULL OR COALESCE(public.mi_rol(),'') NOT IN ('ADMINISTRADOR','SUPERVISOR') THEN
    RAISE EXCEPTION 'No tienes permisos para registrar anticipos.';
  END IF;
  IF p_valor IS NULL OR p_valor<=0 OR p_valor::text IN ('NaN','Infinity','-Infinity') THEN
    RAISE EXCEPTION 'El valor del anticipo debe ser positivo.';
  END IF;
  IF length(btrim(COALESCE(p_motivo,'')))<3 THEN RAISE EXCEPTION 'Escribe el motivo del anticipo.'; END IF;
  IF v_fuente NOT IN ('CAJA','OFICINA','NEQUI') THEN RAISE EXCEPTION 'Fuente de dinero no válida.'; END IF;

  SELECT nombre INTO v_nombre FROM public.barberos
   WHERE id=p_barbero_id AND negocio_id=v_negocio AND estado='ACTIVO' FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'El barbero no pertenece a este negocio o está inactivo.'; END IF;

  IF v_fuente='CAJA' THEN
    SELECT id INTO v_caja FROM public.cajas WHERE negocio_id=v_negocio AND estado_caja='ABIERTA'
     ORDER BY fecha_apertura DESC LIMIT 1 FOR UPDATE;
    IF v_caja IS NULL THEN RAISE EXCEPTION 'No hay caja abierta.'; END IF;
    v_saldo := COALESCE(public.efectivo_en_caja(),0);
    IF p_valor>v_saldo THEN RAISE EXCEPTION 'Efectivo insuficiente en caja. Disponible: %.',v_saldo; END IF;
    v_metodo:='EFECTIVO';
  ELSE
    v_tipo:=CASE WHEN v_fuente='OFICINA' THEN 'EFECTIVO' ELSE 'NEQUI' END;
    SELECT id INTO v_cuenta FROM public.cuentas WHERE negocio_id=v_negocio AND tipo=v_tipo AND estado='ACTIVO'
     ORDER BY nombre LIMIT 1 FOR UPDATE;
    IF v_cuenta IS NULL THEN RAISE EXCEPTION 'No existe la cuenta seleccionada.'; END IF;
    v_saldo:=public.saldo_cuenta_financiera(v_cuenta);
    IF p_valor>v_saldo THEN RAISE EXCEPTION 'Saldo insuficiente. Disponible: %.',v_saldo; END IF;
    v_metodo:=CASE WHEN v_fuente='OFICINA' THEN 'EFECTIVO' ELSE 'TRANSFERENCIA' END;
  END IF;

  INSERT INTO public.gastos(negocio_id,categoria_gasto,descripcion,valor,metodo_pago,usuario_registro,caja_id,cuenta_id)
  VALUES(v_negocio,'COMISIONES','Anticipo a '||v_nombre||': '||btrim(p_motivo),p_valor,v_metodo,auth.uid(),
    v_caja,CASE WHEN v_fuente='CAJA' THEN NULL ELSE v_cuenta END) RETURNING id INTO v_gasto;
  INSERT INTO public.movimientos_liquidacion_barbero(
    negocio_id,barbero_id,tipo_movimiento,valor,metodo_pago,motivo,gasto_id,caja_id,usuario_registro
  ) VALUES(v_negocio,p_barbero_id,'ANTICIPO',p_valor,v_metodo,btrim(p_motivo),v_gasto,v_caja,auth.uid())
  RETURNING id INTO v_movimiento;
  RETURN jsonb_build_object('movimiento_id',v_movimiento,'gasto_id',v_gasto,'barbero',v_nombre,'valor',p_valor,'fuente',v_fuente);
END;
$$;
REVOKE ALL ON FUNCTION public.registrar_anticipo_barbero_fuente(uuid,numeric,text,text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.registrar_anticipo_barbero_fuente(uuid,numeric,text,text) TO authenticated;

CREATE OR REPLACE FUNCTION public.registrar_abono_liquidacion_barbero_fuente(
  p_liquidacion_id uuid,p_valor numeric,p_fuente text,p_motivo text DEFAULT 'Abono a liquidación'
) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER
SET search_path TO 'public','pg_temp'
AS $$
DECLARE
  v_negocio uuid := public.mi_negocio();
  v_liquidacion public.liquidaciones_barbero%ROWTYPE;
  v_fuente text := upper(trim(COALESCE(p_fuente,'')));
  v_caja uuid;
  v_cuenta uuid;
  v_tipo text;
  v_metodo text;
  v_saldo numeric;
  v_gasto uuid;
  v_movimiento uuid;
BEGIN
  IF auth.uid() IS NULL OR v_negocio IS NULL OR COALESCE(public.mi_rol(),'') NOT IN ('ADMINISTRADOR','SUPERVISOR') THEN
    RAISE EXCEPTION 'No tienes permisos para registrar abonos.';
  END IF;
  IF p_valor IS NULL OR p_valor<=0 OR p_valor::text IN ('NaN','Infinity','-Infinity') THEN
    RAISE EXCEPTION 'El abono debe ser positivo.';
  END IF;
  IF v_fuente NOT IN ('CAJA','OFICINA','NEQUI') THEN RAISE EXCEPTION 'Fuente de dinero no válida.'; END IF;
  SELECT * INTO v_liquidacion FROM public.liquidaciones_barbero
   WHERE id=p_liquidacion_id AND negocio_id=v_negocio FOR UPDATE;
  IF NOT FOUND OR v_liquidacion.estado_liquidacion IN ('PAGADA','ANULADA')
     OR p_valor>v_liquidacion.saldo_pendiente THEN
    RAISE EXCEPTION 'El abono supera el saldo pendiente o la liquidación está cerrada.';
  END IF;

  IF v_fuente='CAJA' THEN
    SELECT id INTO v_caja FROM public.cajas WHERE negocio_id=v_negocio AND estado_caja='ABIERTA'
     ORDER BY fecha_apertura DESC LIMIT 1 FOR UPDATE;
    IF v_caja IS NULL THEN RAISE EXCEPTION 'No hay caja abierta.'; END IF;
    v_saldo:=COALESCE(public.efectivo_en_caja(),0);
    IF p_valor>v_saldo THEN RAISE EXCEPTION 'Efectivo insuficiente en caja. Disponible: %.',v_saldo; END IF;
    v_metodo:='EFECTIVO';
  ELSE
    v_tipo:=CASE WHEN v_fuente='OFICINA' THEN 'EFECTIVO' ELSE 'NEQUI' END;
    SELECT id INTO v_cuenta FROM public.cuentas WHERE negocio_id=v_negocio AND tipo=v_tipo AND estado='ACTIVO'
     ORDER BY nombre LIMIT 1 FOR UPDATE;
    IF v_cuenta IS NULL THEN RAISE EXCEPTION 'No existe la cuenta seleccionada.'; END IF;
    v_saldo:=public.saldo_cuenta_financiera(v_cuenta);
    IF p_valor>v_saldo THEN RAISE EXCEPTION 'Saldo insuficiente. Disponible: %.',v_saldo; END IF;
    v_metodo:=CASE WHEN v_fuente='OFICINA' THEN 'EFECTIVO' ELSE 'TRANSFERENCIA' END;
  END IF;

  INSERT INTO public.gastos(negocio_id,categoria_gasto,descripcion,valor,metodo_pago,usuario_registro,caja_id,cuenta_id)
  VALUES(v_negocio,'COMISIONES','Abono a liquidación de barbero '||v_liquidacion.barbero_id::text,p_valor,v_metodo,
    auth.uid(),v_caja,CASE WHEN v_fuente='CAJA' THEN NULL ELSE v_cuenta END) RETURNING id INTO v_gasto;
  INSERT INTO public.movimientos_liquidacion_barbero(
    negocio_id,barbero_id,liquidacion_id,tipo_movimiento,valor,metodo_pago,motivo,gasto_id,caja_id,usuario_registro
  ) VALUES(v_negocio,v_liquidacion.barbero_id,p_liquidacion_id,'ABONO',p_valor,v_metodo,
    COALESCE(NULLIF(btrim(COALESCE(p_motivo,'')),''),'Abono a liquidación'),v_gasto,v_caja,auth.uid())
  RETURNING id INTO v_movimiento;

  UPDATE public.liquidaciones_barbero
   SET total_pagado=total_pagado+p_valor,
       saldo_pendiente=GREATEST(0,saldo_pendiente-p_valor),
       estado_liquidacion=CASE WHEN saldo_pendiente-p_valor<=0 THEN 'PAGADA' ELSE 'PARCIAL' END,
       caja_id=COALESCE(v_caja,caja_id)
   WHERE id=p_liquidacion_id AND negocio_id=v_negocio;
  RETURN jsonb_build_object('liquidacion_id',p_liquidacion_id,'movimiento_id',v_movimiento,
    'total_pagado',v_liquidacion.total_pagado+p_valor,'saldo_pendiente',GREATEST(0,v_liquidacion.saldo_pendiente-p_valor),'fuente',v_fuente);
END;
$$;
REVOKE ALL ON FUNCTION public.registrar_abono_liquidacion_barbero_fuente(uuid,numeric,text,text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.registrar_abono_liquidacion_barbero_fuente(uuid,numeric,text,text) TO authenticated;
