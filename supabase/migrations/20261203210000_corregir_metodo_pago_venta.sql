-- Permite corregir el método de pago de una venta (p. ej. se registró efectivo y era transferencia)
-- dejando historial. No se borra el pago: se cambia su método/cuenta y se anota quién, cuándo y por qué.

CREATE TABLE IF NOT EXISTS public.correcciones_pago_venta (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  negocio_id uuid NOT NULL REFERENCES public.negocios(id),
  venta_id uuid NOT NULL REFERENCES public.ventas(id),
  pago_id uuid NOT NULL REFERENCES public.pagos(id),
  valor numeric(14,2) NOT NULL,
  metodo_anterior text NOT NULL,
  metodo_nuevo text NOT NULL,
  cuenta_anterior uuid,
  cuenta_nueva uuid,
  caja_cerrada boolean NOT NULL DEFAULT false,
  motivo text NOT NULL,
  usuario_id uuid NOT NULL DEFAULT auth.uid(),
  creado_en timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.correcciones_pago_venta ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS correcciones_pago_select ON public.correcciones_pago_venta;
CREATE POLICY correcciones_pago_select ON public.correcciones_pago_venta FOR SELECT TO authenticated
  USING (negocio_id = public.mi_negocio() AND public.mi_rol() IN ('ADMINISTRADOR','SUPERVISOR'));
REVOKE ALL ON public.correcciones_pago_venta FROM anon, PUBLIC;
GRANT SELECT ON public.correcciones_pago_venta TO authenticated;

CREATE OR REPLACE FUNCTION public.proteger_fuente_pago_venta()
RETURNS trigger LANGUAGE plpgsql SET search_path TO 'public','pg_temp' AS $$
BEGIN
  IF (NEW.metodo_pago IS DISTINCT FROM OLD.metodo_pago OR NEW.cuenta_id IS DISTINCT FROM OLD.cuenta_id)
     AND current_setting('app.corregir_pago', true) IS DISTINCT FROM 'true' THEN
    RAISE EXCEPTION 'No se puede cambiar la fuente de un pago registrado desde aquí. Usa "Corregir método de pago" en la venta.';
  END IF;
  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION public.corregir_metodo_pago_venta(p_pago_id uuid, p_metodo_nuevo text, p_motivo text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $$
DECLARE
  v_negocio uuid := public.mi_negocio();
  v_rol text := public.mi_rol();
  v_nuevo text := upper(trim(COALESCE(p_metodo_nuevo,'')));
  v_actual text;
  p public.pagos%ROWTYPE;
  v_estado text;
  v_caja_venta uuid;
  v_caja_estado text;
  v_nequi uuid;
  v_cuenta_nueva uuid;
  v_saldo numeric;
  v_en_caja numeric;
BEGIN
  IF auth.uid() IS NULL OR v_negocio IS NULL THEN RAISE EXCEPTION 'Sesión o negocio no válido.'; END IF;
  IF COALESCE(v_rol,'') NOT IN ('ADMINISTRADOR','SUPERVISOR') THEN
    RAISE EXCEPTION 'Solo administración puede corregir el método de pago.';
  END IF;
  IF v_nuevo = 'NEQUI' THEN v_nuevo := 'TRANSFERENCIA'; END IF;
  IF v_nuevo NOT IN ('EFECTIVO','TRANSFERENCIA') THEN RAISE EXCEPTION 'Método de pago no válido.'; END IF;
  IF length(btrim(COALESCE(p_motivo,''))) < 3 THEN RAISE EXCEPTION 'Escribe el motivo de la corrección.'; END IF;

  SELECT * INTO p FROM public.pagos WHERE id = p_pago_id AND negocio_id = v_negocio FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'No se encontró el pago en este negocio.'; END IF;
  IF p.estado_pago <> 'REGISTRADO' THEN RAISE EXCEPTION 'Solo se pueden corregir pagos registrados.'; END IF;

  SELECT v.estado_venta, v.caja_id INTO v_estado, v_caja_venta
  FROM public.ventas v WHERE v.id = p.venta_id AND v.negocio_id = v_negocio FOR UPDATE;
  IF v_estado = 'ANULADA' THEN RAISE EXCEPTION 'No se puede corregir el pago de una venta anulada.'; END IF;

  v_actual := CASE WHEN p.metodo_pago IN ('TRANSFERENCIA','NEQUI') THEN 'TRANSFERENCIA' ELSE 'EFECTIVO' END;
  IF v_actual = v_nuevo THEN RAISE EXCEPTION 'El pago ya está registrado con ese método.'; END IF;

  IF v_nuevo = 'TRANSFERENCIA' THEN
    SELECT id INTO v_nequi FROM public.cuentas
     WHERE negocio_id = v_negocio AND tipo = 'NEQUI' AND estado = 'ACTIVO' ORDER BY nombre LIMIT 1 FOR UPDATE;
    IF v_nequi IS NULL THEN RAISE EXCEPTION 'No existe una cuenta Nequi activa.'; END IF;
    v_cuenta_nueva := v_nequi;
  ELSE
    v_cuenta_nueva := NULL;
    IF p.cuenta_id IS NOT NULL THEN
      v_saldo := public.saldo_cuenta_financiera(p.cuenta_id);
      IF v_saldo - p.valor_pago < 0 THEN
        RAISE EXCEPTION 'No se puede pasar a efectivo: la cuenta quedaría en negativo (saldo actual %). Concilia la cuenta primero.', v_saldo;
      END IF;
    END IF;
  END IF;

  SELECT c.estado_caja INTO v_caja_estado FROM public.cajas c WHERE c.id = v_caja_venta;

  PERFORM set_config('app.corregir_pago', 'true', true);
  UPDATE public.pagos SET metodo_pago = v_nuevo, cuenta_id = v_cuenta_nueva WHERE id = p_pago_id;

  UPDATE public.ventas SET metodo_pago_principal = COALESCE((
    SELECT pg.metodo_pago FROM public.pagos pg
    WHERE pg.venta_id = p.venta_id AND pg.estado_pago = 'REGISTRADO' ORDER BY pg.valor_pago DESC LIMIT 1), metodo_pago_principal)
  WHERE id = p.venta_id AND negocio_id = v_negocio;

  IF v_caja_estado = 'ABIERTA' AND v_nuevo = 'TRANSFERENCIA' THEN
    v_en_caja := COALESCE(public.efectivo_en_caja(), 0);
    IF v_en_caja < 0 THEN
      RAISE EXCEPTION 'No se puede pasar a transferencia: el efectivo de la caja quedaría en negativo (%).', v_en_caja;
    END IF;
  END IF;

  INSERT INTO public.correcciones_pago_venta(negocio_id, venta_id, pago_id, valor, metodo_anterior, metodo_nuevo,
    cuenta_anterior, cuenta_nueva, caja_cerrada, motivo, usuario_id)
  VALUES (v_negocio, p.venta_id, p_pago_id, p.valor_pago, v_actual, v_nuevo, p.cuenta_id, v_cuenta_nueva,
    COALESCE(v_caja_estado,'') <> 'ABIERTA', btrim(p_motivo), auth.uid());

  RETURN jsonb_build_object('pago_id', p_pago_id, 'metodo_nuevo', v_nuevo,
    'caja_cerrada', COALESCE(v_caja_estado,'') <> 'ABIERTA');
END;
$$;
REVOKE ALL ON FUNCTION public.corregir_metodo_pago_venta(uuid, text, text) FROM anon, PUBLIC;
GRANT EXECUTE ON FUNCTION public.corregir_metodo_pago_venta(uuid, text, text) TO authenticated;
