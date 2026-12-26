-- Destino Barber: dividir un pago de liquidación entre varias fuentes (caja, efectivo oficina, cuenta digital).
-- Ej.: un pago de 460.000 registrado todo por transferencia -> 20.000 transferencia + 440.000 efectivo.
-- El total pagado de la liquidación no cambia; cada parte queda como un pago propio con su gasto.
CREATE OR REPLACE FUNCTION public.dividir_pago_liquidacion(p_movimiento_id uuid, p_partes jsonb, p_motivo text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public','pg_temp' AS $$
DECLARE
  v_negocio uuid := public.mi_negocio();
  m public.movimientos_liquidacion_barbero%ROWTYPE;
  l public.liquidaciones_barbero%ROWTYPE;
  g public.gastos%ROWTYPE;
  v_actual text;
  v_caja public.cajas%ROWTYPE;
  v_caja_ok boolean := false;
  v_suma numeric := 0;
  v_n int;
  v_i int := 0;
  p jsonb;
  v_fuente text; v_valor numeric; v_vistas text[] := '{}';
  v_cj uuid; v_ct uuid; v_mt text;
  v_gnuevo uuid; v_mnuevo uuid;
BEGIN
  IF auth.uid() IS NULL OR v_negocio IS NULL OR COALESCE(public.mi_rol(),'') NOT IN ('ADMINISTRADOR','SUPERVISOR') THEN
    RAISE EXCEPTION 'No tienes permisos para corregir pagos de liquidación.';
  END IF;
  IF NOT COALESCE((SELECT liquidacion_editable FROM public.negocios WHERE id=v_negocio),false) THEN
    RAISE EXCEPTION 'La edición de liquidaciones no está habilitada para este negocio.';
  END IF;
  IF length(btrim(COALESCE(p_motivo,''))) < 3 THEN RAISE EXCEPTION 'Escribe el motivo de la corrección.'; END IF;
  IF p_partes IS NULL OR jsonb_typeof(p_partes)<>'array' THEN RAISE EXCEPTION 'Indica de dónde salió el dinero.'; END IF;
  v_n := jsonb_array_length(p_partes);
  IF v_n < 1 OR v_n > 3 THEN RAISE EXCEPTION 'Un pago se puede repartir entre 1 y 3 fuentes.'; END IF;

  SELECT * INTO m FROM public.movimientos_liquidacion_barbero WHERE id=p_movimiento_id AND negocio_id=v_negocio FOR UPDATE;
  IF NOT FOUND OR m.tipo_movimiento<>'ABONO' OR m.gasto_id IS NULL THEN RAISE EXCEPTION 'Este movimiento no es un pago que se pueda corregir.'; END IF;
  SELECT * INTO l FROM public.liquidaciones_barbero WHERE id=m.liquidacion_id AND negocio_id=v_negocio FOR UPDATE;
  IF l.estado_liquidacion='ANULADA' THEN RAISE EXCEPTION 'La liquidación está anulada.'; END IF;
  SELECT * INTO g FROM public.gastos WHERE id=m.gasto_id AND negocio_id=v_negocio FOR UPDATE;
  IF NOT FOUND OR g.estado_gasto<>'REGISTRADO' THEN RAISE EXCEPTION 'El pago asociado no está registrado.'; END IF;

  -- validar partes: fuente válida, sin repetir, valores positivos y suma exacta
  FOR p IN SELECT * FROM jsonb_array_elements(p_partes) LOOP
    v_fuente := upper(btrim(COALESCE(p->>'fuente','')));
    v_valor := NULLIF(p->>'valor','')::numeric;
    IF v_fuente NOT IN ('CAJA','OFICINA','NEQUI') THEN RAISE EXCEPTION 'Fuente de dinero no válida.'; END IF;
    IF v_fuente = ANY (v_vistas) THEN RAISE EXCEPTION 'Cada fuente solo puede aparecer una vez.'; END IF;
    IF v_valor IS NULL OR v_valor<=0 THEN RAISE EXCEPTION 'Cada parte debe tener un valor mayor que cero.'; END IF;
    v_vistas := v_vistas || v_fuente; v_suma := v_suma + v_valor;
  END LOOP;
  IF v_suma <> m.valor THEN
    RAISE EXCEPTION 'Las partes suman % y el pago es de %. Deben sumar lo mismo.', v_suma, m.valor;
  END IF;

  v_actual := CASE WHEN g.caja_id IS NOT NULL THEN 'CAJA' WHEN g.metodo_pago='EFECTIVO' THEN 'OFICINA' ELSE 'NEQUI' END;
  IF 'CAJA' = ANY (v_vistas) THEN
    SELECT * INTO v_caja FROM public.cajas WHERE negocio_id=v_negocio AND estado_caja='ABIERTA' ORDER BY fecha_apertura DESC LIMIT 1 FOR UPDATE;
    IF NOT FOUND THEN RAISE EXCEPTION 'No hay caja abierta. Reabre la caja del turno para pagar desde el cajón.'; END IF;
    IF g.fecha_hora < v_caja.fecha_apertura THEN RAISE EXCEPTION 'Este pago es anterior a la caja abierta; no se puede asignar a ese turno.'; END IF;
  END IF;

  FOR p IN SELECT * FROM jsonb_array_elements(p_partes) LOOP
    v_i := v_i + 1;
    v_fuente := upper(btrim(p->>'fuente')); v_valor := (p->>'valor')::numeric;
    IF v_fuente='CAJA' THEN v_cj := v_caja.id; v_ct := NULL; v_mt := 'EFECTIVO';
    ELSIF v_fuente='OFICINA' THEN
      SELECT id INTO v_ct FROM public.cuentas WHERE negocio_id=v_negocio AND tipo='EFECTIVO' AND estado='ACTIVO' ORDER BY id LIMIT 1;
      IF v_ct IS NULL THEN RAISE EXCEPTION 'No existe Efectivo oficina activo.'; END IF;
      v_cj := NULL; v_mt := 'EFECTIVO';
    ELSE
      SELECT id INTO v_ct FROM public.cuentas WHERE negocio_id=v_negocio AND tipo='NEQUI' AND estado='ACTIVO' ORDER BY nombre LIMIT 1;
      IF v_ct IS NULL THEN RAISE EXCEPTION 'No existe la cuenta digital.'; END IF;
      v_cj := NULL; v_mt := 'TRANSFERENCIA';
    END IF;

    IF v_i = 1 THEN
      -- la primera parte reutiliza el pago original
      UPDATE public.gastos SET valor=v_valor, caja_id=v_cj, cuenta_id=v_ct, metodo_pago=v_mt WHERE id=g.id;
      UPDATE public.movimientos_liquidacion_barbero SET valor=v_valor, caja_id=v_cj, metodo_pago=v_mt WHERE id=m.id;
      INSERT INTO public.correcciones_fuente_liquidacion(negocio_id,movimiento_id,gasto_id,valor,fuente_anterior,fuente_nueva,motivo,usuario_id)
      VALUES (v_negocio,m.id,g.id,v_valor,v_actual,v_fuente,'División del pago: '||btrim(p_motivo),auth.uid());
    ELSE
      INSERT INTO public.gastos(negocio_id,categoria_gasto,descripcion,valor,metodo_pago,usuario_registro,caja_id,cuenta_id)
      VALUES (v_negocio,g.categoria_gasto,g.descripcion,v_valor,v_mt,auth.uid(),v_cj,v_ct) RETURNING id INTO v_gnuevo;
      UPDATE public.gastos SET fecha_hora=g.fecha_hora WHERE id=v_gnuevo;
      INSERT INTO public.movimientos_liquidacion_barbero(negocio_id,barbero_id,liquidacion_id,tipo_movimiento,valor,metodo_pago,motivo,gasto_id,caja_id,usuario_registro,fecha_hora)
      VALUES (v_negocio,m.barbero_id,m.liquidacion_id,'ABONO',v_valor,v_mt,COALESCE(m.motivo,'Pago de liquidación'),v_gnuevo,v_cj,auth.uid(),m.fecha_hora) RETURNING id INTO v_mnuevo;
      INSERT INTO public.correcciones_fuente_liquidacion(negocio_id,movimiento_id,gasto_id,valor,fuente_anterior,fuente_nueva,motivo,usuario_id)
      VALUES (v_negocio,v_mnuevo,v_gnuevo,v_valor,v_actual,v_fuente,'División del pago: '||btrim(p_motivo),auth.uid());
    END IF;
  END LOOP;

  IF 'CAJA' = ANY (v_vistas) THEN
    UPDATE public.liquidaciones_barbero SET caja_id=v_caja.id WHERE id=l.id AND negocio_id=v_negocio;
  END IF;
  RETURN jsonb_build_object('liquidacion_id',l.id,'partes',v_n,'total',m.valor);
END; $$;
REVOKE ALL ON FUNCTION public.dividir_pago_liquidacion(uuid,jsonb,text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.dividir_pago_liquidacion(uuid,jsonb,text) TO authenticated;
