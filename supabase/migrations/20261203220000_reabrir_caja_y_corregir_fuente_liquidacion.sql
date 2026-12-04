-- 1) Reabrir la última caja cerrada para corregirla (solo ADMINISTRADOR), con historial.
-- 2) Cambiar la fuente (Caja / Efectivo oficina / Nequi) de un pago de liquidación, con historial.
-- Todo lo demás (caja, cuentas, panel, cuadres) se calcula de las mismas tablas, así que se actualiza solo.

CREATE TABLE IF NOT EXISTS public.reaperturas_caja (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  negocio_id uuid NOT NULL REFERENCES public.negocios(id),
  caja_id uuid NOT NULL REFERENCES public.cajas(id),
  motivo text NOT NULL,
  contado_anterior numeric(14,2),
  esperado_anterior numeric(14,2),
  diferencia_anterior numeric(14,2),
  cierre_anterior timestamptz,
  usuario_id uuid NOT NULL DEFAULT auth.uid(),
  creado_en timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS public.correcciones_fuente_liquidacion (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  negocio_id uuid NOT NULL REFERENCES public.negocios(id),
  movimiento_id uuid NOT NULL REFERENCES public.movimientos_liquidacion_barbero(id),
  gasto_id uuid NOT NULL REFERENCES public.gastos(id),
  valor numeric(14,2) NOT NULL,
  fuente_anterior text NOT NULL,
  fuente_nueva text NOT NULL,
  motivo text NOT NULL,
  usuario_id uuid NOT NULL DEFAULT auth.uid(),
  creado_en timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.reaperturas_caja ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.correcciones_fuente_liquidacion ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS reaperturas_caja_select ON public.reaperturas_caja;
CREATE POLICY reaperturas_caja_select ON public.reaperturas_caja FOR SELECT TO authenticated
  USING (negocio_id = public.mi_negocio() AND public.mi_rol() IN ('ADMINISTRADOR','SUPERVISOR'));
DROP POLICY IF EXISTS correcciones_fuente_liq_select ON public.correcciones_fuente_liquidacion;
CREATE POLICY correcciones_fuente_liq_select ON public.correcciones_fuente_liquidacion FOR SELECT TO authenticated
  USING (negocio_id = public.mi_negocio() AND public.mi_rol() IN ('ADMINISTRADOR','SUPERVISOR'));
REVOKE ALL ON public.reaperturas_caja, public.correcciones_fuente_liquidacion FROM anon, PUBLIC;
GRANT SELECT ON public.reaperturas_caja, public.correcciones_fuente_liquidacion TO authenticated;

CREATE OR REPLACE FUNCTION public.proteger_historial_caja()
RETURNS trigger LANGUAGE plpgsql SET search_path TO 'public','pg_temp' AS $$
BEGIN
  IF NEW.saldo_inicial IS DISTINCT FROM OLD.saldo_inicial THEN
    RAISE EXCEPTION 'La base de una caja abierta o cerrada no se puede modificar.';
  END IF;
  IF OLD.estado_caja='CERRADA' AND (
    NEW.efectivo_contado IS DISTINCT FROM OLD.efectivo_contado
    OR NEW.efectivo_esperado IS DISTINCT FROM OLD.efectivo_esperado
    OR NEW.diferencia IS DISTINCT FROM OLD.diferencia
    OR NEW.fecha_apertura IS DISTINCT FROM OLD.fecha_apertura
    OR NEW.fecha_cierre IS DISTINCT FROM OLD.fecha_cierre
    OR NEW.estado_caja IS DISTINCT FROM OLD.estado_caja
  ) AND current_setting('app.reabrir_caja', true) IS DISTINCT FROM 'true' THEN
    RAISE EXCEPTION 'El cierre histórico de caja no se puede modificar. Usa "Reabrir caja" para corregirla.';
  END IF;
  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION public.reabrir_caja(p_caja_id uuid, p_motivo text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public','pg_temp' AS $$
DECLARE
  v_negocio uuid := public.mi_negocio();
  c public.cajas%ROWTYPE;
  v_ultima uuid;
BEGIN
  IF auth.uid() IS NULL OR v_negocio IS NULL OR COALESCE(public.mi_rol(),'') <> 'ADMINISTRADOR' THEN
    RAISE EXCEPTION 'Solo el administrador puede reabrir una caja.';
  END IF;
  IF length(btrim(COALESCE(p_motivo,''))) < 3 THEN RAISE EXCEPTION 'Escribe el motivo de la reapertura.'; END IF;
  IF EXISTS (SELECT 1 FROM public.cajas WHERE negocio_id=v_negocio AND estado_caja='ABIERTA') THEN
    RAISE EXCEPTION 'Ya hay una caja abierta. Ciérrala antes de reabrir otra.';
  END IF;
  SELECT * INTO c FROM public.cajas WHERE id=p_caja_id AND negocio_id=v_negocio AND estado_caja='CERRADA' FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'La caja no existe o no está cerrada.'; END IF;
  SELECT id INTO v_ultima FROM public.cajas WHERE negocio_id=v_negocio ORDER BY fecha_apertura DESC LIMIT 1;
  IF v_ultima IS DISTINCT FROM c.id THEN
    RAISE EXCEPTION 'Solo se puede reabrir la última caja cerrada.';
  END IF;

  INSERT INTO public.reaperturas_caja(negocio_id,caja_id,motivo,contado_anterior,esperado_anterior,diferencia_anterior,cierre_anterior,usuario_id)
  VALUES (v_negocio,c.id,btrim(p_motivo),c.efectivo_contado,c.efectivo_esperado,c.diferencia,c.fecha_cierre,auth.uid());

  PERFORM set_config('app.reabrir_caja','true',true);
  UPDATE public.cajas
     SET estado_caja='ABIERTA', fecha_cierre=NULL, usuario_cierre=NULL,
         efectivo_contado=NULL, efectivo_esperado=NULL, diferencia=NULL
   WHERE id=c.id AND negocio_id=v_negocio;
  RETURN jsonb_build_object('caja_id',c.id,'estado_caja','ABIERTA');
END;
$$;
REVOKE ALL ON FUNCTION public.reabrir_caja(uuid,text) FROM anon, PUBLIC;
GRANT EXECUTE ON FUNCTION public.reabrir_caja(uuid,text) TO authenticated;

CREATE OR REPLACE FUNCTION public.corregir_fuente_pago_liquidacion(p_movimiento_id uuid, p_fuente text, p_motivo text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public','pg_temp' AS $$
DECLARE
  v_negocio uuid := public.mi_negocio();
  v_fuente text := upper(trim(COALESCE(p_fuente,'')));
  m public.movimientos_liquidacion_barbero%ROWTYPE;
  g public.gastos%ROWTYPE;
  v_actual text;
  v_caja public.cajas%ROWTYPE;
  v_cuenta uuid;
  v_metodo text;
  v_caja_id uuid;
BEGIN
  IF auth.uid() IS NULL OR v_negocio IS NULL OR COALESCE(public.mi_rol(),'') NOT IN ('ADMINISTRADOR','SUPERVISOR') THEN
    RAISE EXCEPTION 'No tienes permisos para corregir pagos de liquidación.';
  END IF;
  IF v_fuente NOT IN ('CAJA','OFICINA','NEQUI') THEN RAISE EXCEPTION 'Fuente de dinero no válida.'; END IF;
  IF length(btrim(COALESCE(p_motivo,''))) < 3 THEN RAISE EXCEPTION 'Escribe el motivo de la corrección.'; END IF;

  SELECT * INTO m FROM public.movimientos_liquidacion_barbero WHERE id=p_movimiento_id AND negocio_id=v_negocio FOR UPDATE;
  IF NOT FOUND OR m.gasto_id IS NULL THEN RAISE EXCEPTION 'Este movimiento no tiene un pago asociado que se pueda corregir.'; END IF;
  SELECT * INTO g FROM public.gastos WHERE id=m.gasto_id AND negocio_id=v_negocio FOR UPDATE;
  IF NOT FOUND OR g.estado_gasto <> 'REGISTRADO' THEN RAISE EXCEPTION 'El pago asociado no está registrado.'; END IF;

  v_actual := CASE WHEN g.caja_id IS NOT NULL THEN 'CAJA'
                   WHEN g.metodo_pago='EFECTIVO' THEN 'OFICINA' ELSE 'NEQUI' END;
  IF v_actual = v_fuente THEN RAISE EXCEPTION 'El pago ya salió de esa fuente.'; END IF;

  IF v_fuente = 'CAJA' THEN
    SELECT * INTO v_caja FROM public.cajas WHERE negocio_id=v_negocio AND estado_caja='ABIERTA' ORDER BY fecha_apertura DESC LIMIT 1 FOR UPDATE;
    IF NOT FOUND THEN RAISE EXCEPTION 'No hay caja abierta. Reabre la caja del turno para pagar desde el cajón.'; END IF;
    IF g.fecha_hora < v_caja.fecha_apertura THEN
      RAISE EXCEPTION 'Este pago es anterior a la caja abierta; no se puede asignar a ese turno.';
    END IF;
    v_caja_id := v_caja.id; v_cuenta := NULL; v_metodo := 'EFECTIVO';
  ELSIF v_fuente = 'OFICINA' THEN
    SELECT id INTO v_cuenta FROM public.cuentas WHERE negocio_id=v_negocio AND tipo='EFECTIVO' AND estado='ACTIVO' ORDER BY id LIMIT 1;
    IF v_cuenta IS NULL THEN RAISE EXCEPTION 'No existe Efectivo oficina activo.'; END IF;
    v_caja_id := NULL; v_metodo := 'EFECTIVO';
  ELSE
    SELECT id INTO v_cuenta FROM public.cuentas WHERE negocio_id=v_negocio AND tipo='NEQUI' AND estado='ACTIVO' ORDER BY nombre LIMIT 1;
    IF v_cuenta IS NULL THEN RAISE EXCEPTION 'No existe la cuenta Nequi.'; END IF;
    v_caja_id := NULL; v_metodo := 'TRANSFERENCIA';
  END IF;

  -- El trigger validar_origen_gasto verifica que la nueva fuente tenga saldo suficiente.
  UPDATE public.gastos SET caja_id=v_caja_id, cuenta_id=v_cuenta, metodo_pago=v_metodo WHERE id=g.id;
  UPDATE public.movimientos_liquidacion_barbero SET caja_id=v_caja_id, metodo_pago=v_metodo WHERE id=m.id;
  IF v_fuente='CAJA' THEN
    UPDATE public.liquidaciones_barbero SET caja_id=v_caja_id WHERE id=m.liquidacion_id AND negocio_id=v_negocio;
  END IF;

  INSERT INTO public.correcciones_fuente_liquidacion(negocio_id,movimiento_id,gasto_id,valor,fuente_anterior,fuente_nueva,motivo,usuario_id)
  VALUES (v_negocio,m.id,g.id,g.valor,v_actual,v_fuente,btrim(p_motivo),auth.uid());

  RETURN jsonb_build_object('movimiento_id',m.id,'fuente_anterior',v_actual,'fuente_nueva',v_fuente);
END;
$$;
REVOKE ALL ON FUNCTION public.corregir_fuente_pago_liquidacion(uuid,text,text) FROM anon, PUBLIC;
GRANT EXECUTE ON FUNCTION public.corregir_fuente_pago_liquidacion(uuid,text,text) TO authenticated;
