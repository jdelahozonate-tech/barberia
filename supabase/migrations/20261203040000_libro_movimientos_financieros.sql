-- Libro de movimientos financieros: identifica el origen real de cada egreso sin reescribir el historial.
-- Los egresos históricos sin cuenta_id permanecen sin asignación y no se cargan automáticamente a Nequi.
ALTER TABLE public.gastos
  ADD COLUMN IF NOT EXISTS cuenta_id uuid REFERENCES public.cuentas(id);
ALTER TABLE public.pagos_compras_inventario
  ADD COLUMN IF NOT EXISTS cuenta_id uuid REFERENCES public.cuentas(id);

CREATE TABLE IF NOT EXISTS public.traslados_cuentas (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  negocio_id uuid NOT NULL REFERENCES public.negocios(id),
  cuenta_origen_id uuid NOT NULL REFERENCES public.cuentas(id),
  cuenta_destino_id uuid NOT NULL REFERENCES public.cuentas(id),
  valor numeric(14,2) NOT NULL CHECK (valor > 0),
  motivo text NOT NULL CHECK (length(btrim(motivo)) >= 3),
  usuario_registro uuid REFERENCES public.perfiles(id),
  fecha_hora timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT traslados_cuentas_distintas CHECK (cuenta_origen_id <> cuenta_destino_id)
);
CREATE INDEX IF NOT EXISTS idx_traslados_cuentas_negocio_fecha
  ON public.traslados_cuentas(negocio_id, fecha_hora DESC);
ALTER TABLE public.traslados_cuentas ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS traslados_cuentas_admin ON public.traslados_cuentas;
DROP POLICY IF EXISTS traslados_cuentas_lectura ON public.traslados_cuentas;
CREATE POLICY traslados_cuentas_lectura ON public.traslados_cuentas
  FOR SELECT USING (negocio_id = public.mi_negocio()
    AND public.mi_rol() IN ('ADMINISTRADOR','SUPERVISOR'));
REVOKE ALL ON TABLE public.traslados_cuentas FROM PUBLIC, anon;
REVOKE INSERT, UPDATE, DELETE ON TABLE public.traslados_cuentas FROM authenticated;
GRANT SELECT ON TABLE public.traslados_cuentas TO authenticated;

CREATE TABLE IF NOT EXISTS public.conciliaciones_cuentas (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  negocio_id uuid NOT NULL REFERENCES public.negocios(id),
  cuenta_id uuid NOT NULL REFERENCES public.cuentas(id),
  saldo_verificado numeric(14,2) NOT NULL CHECK (saldo_verificado>=0),
  fecha_corte timestamptz NOT NULL DEFAULT clock_timestamp(),
  motivo text NOT NULL CHECK (length(btrim(motivo))>=3),
  usuario_registro uuid REFERENCES public.perfiles(id),
  creado_en timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_conciliaciones_cuentas_fecha
  ON public.conciliaciones_cuentas(negocio_id,cuenta_id,fecha_corte DESC);
ALTER TABLE public.conciliaciones_cuentas ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS conciliaciones_cuentas_lectura ON public.conciliaciones_cuentas;
CREATE POLICY conciliaciones_cuentas_lectura ON public.conciliaciones_cuentas
  FOR SELECT USING (negocio_id=public.mi_negocio()
    AND public.mi_rol() IN ('ADMINISTRADOR','SUPERVISOR'));
REVOKE ALL ON TABLE public.conciliaciones_cuentas FROM PUBLIC, anon;
REVOKE INSERT,UPDATE,DELETE ON TABLE public.conciliaciones_cuentas FROM authenticated;
GRANT SELECT ON TABLE public.conciliaciones_cuentas TO authenticated;

-- Renombra únicamente las cuentas maestras; conserva sus identificadores e historial.
UPDATE public.cuentas SET nombre='Efectivo oficina'
WHERE tipo='EFECTIVO' AND nombre IS DISTINCT FROM 'Efectivo oficina';
UPDATE public.cuentas SET nombre='Nequi'
WHERE tipo='NEQUI' AND nombre IS DISTINCT FROM 'Nequi';

CREATE OR REPLACE FUNCTION public.saldo_cuenta_financiera(p_cuenta_id uuid)
RETURNS numeric
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path TO 'public','pg_temp'
AS $$
DECLARE
  v_negocio uuid := public.mi_negocio();
  v_cuenta public.cuentas%ROWTYPE;
  v_desde timestamptz;
  v_saldo_base numeric(14,2);
  v_saldo numeric(14,2);
  v_fecha_corte timestamptz;
  v_saldo_verificado numeric(14,2);
  v_conciliada boolean := false;
BEGIN
  IF auth.uid() IS NULL OR v_negocio IS NULL OR COALESCE(public.mi_rol(),'') NOT IN ('ADMINISTRADOR','SUPERVISOR') THEN
    RAISE EXCEPTION 'No tienes permisos para consultar saldos financieros.';
  END IF;
  SELECT * INTO v_cuenta FROM public.cuentas
   WHERE id=p_cuenta_id AND negocio_id=v_negocio AND estado='ACTIVO';
  IF NOT FOUND THEN RAISE EXCEPTION 'La cuenta no existe o está inactiva.'; END IF;

  SELECT fecha_corte,saldo_verificado INTO v_fecha_corte,v_saldo_verificado
  FROM public.conciliaciones_cuentas
  WHERE negocio_id=v_negocio AND cuenta_id=v_cuenta.id
  ORDER BY fecha_corte DESC,creado_en DESC LIMIT 1;
  IF FOUND THEN
    v_conciliada := true;
    v_desde := v_fecha_corte;
    v_saldo_base := v_saldo_verificado;
  ELSE
    v_desde := CASE WHEN v_cuenta.fecha_saldo_inicial IS NULL THEN '-infinity'::timestamptz
      ELSE (v_cuenta.fecha_saldo_inicial::timestamp AT TIME ZONE 'America/Bogota') END;
    v_saldo_base := COALESCE(v_cuenta.saldo_inicial,0);
  END IF;

  -- Sin corte verificado, los egresos históricos sin fuente impiden usar Nequi como saldo disponible.
  IF v_cuenta.tipo='NEQUI' AND EXISTS (
    SELECT 1 FROM public.gastos g
     WHERE g.negocio_id=v_negocio AND g.cuenta_id IS NULL
       AND (g.metodo_pago<>'EFECTIVO' OR g.caja_id IS NULL)
       AND g.estado_gasto='REGISTRADO' AND g.fecha_hora>=v_desde
    UNION ALL
    SELECT 1 FROM public.pagos_compras_inventario pc
     WHERE pc.negocio_id=v_negocio AND pc.cuenta_id IS NULL
       AND (pc.metodo_pago<>'EFECTIVO' OR pc.caja_id IS NULL)
       AND pc.fecha_pago>=v_desde
  ) THEN
    RETURN 0;
  END IF;

  IF v_cuenta.tipo='EFECTIVO' THEN
    v_saldo := v_saldo_base
      + COALESCE((SELECT sum(CASE WHEN k.estado_caja='CERRADA'
          THEN COALESCE(k.efectivo_contado,0) ELSE 0 END - k.saldo_inicial)
          FROM public.cajas k
          WHERE k.negocio_id=v_negocio AND k.fecha_apertura>=v_desde),0)
      - COALESCE((SELECT sum(g.valor) FROM public.gastos g
          WHERE g.negocio_id=v_negocio AND g.cuenta_id=v_cuenta.id
            AND g.caja_id IS NULL AND g.estado_gasto='REGISTRADO' AND g.fecha_hora>=v_desde),0)
      - COALESCE((SELECT sum(pc.valor_pago) FROM public.pagos_compras_inventario pc
          WHERE pc.negocio_id=v_negocio AND pc.cuenta_id=v_cuenta.id
            AND pc.caja_id IS NULL AND pc.fecha_pago>=v_desde),0);
  ELSE
    v_saldo := v_saldo_base
      + COALESCE((SELECT sum(p.valor_pago) FROM public.pagos p
          JOIN public.ventas v ON v.id=p.venta_id AND v.negocio_id=p.negocio_id
          WHERE p.negocio_id=v_negocio AND p.estado_pago='REGISTRADO'
            AND v.estado_venta<>'ANULADA' AND p.cuenta_id=v_cuenta.id AND p.fecha_hora>=v_desde),0)
      - COALESCE((SELECT sum(g.valor) FROM public.gastos g
          WHERE g.negocio_id=v_negocio AND g.cuenta_id=v_cuenta.id
            AND g.estado_gasto='REGISTRADO' AND g.fecha_hora>=v_desde),0)
      - COALESCE((SELECT sum(pc.valor_pago) FROM public.pagos_compras_inventario pc
          WHERE pc.negocio_id=v_negocio AND pc.cuenta_id=v_cuenta.id
            AND pc.fecha_pago>=v_desde),0);
  END IF;

  v_saldo := v_saldo
    + COALESCE((SELECT sum(t.valor) FROM public.traslados_cuentas t
        WHERE t.negocio_id=v_negocio AND t.cuenta_destino_id=v_cuenta.id AND t.fecha_hora>=v_desde),0)
    - COALESCE((SELECT sum(t.valor) FROM public.traslados_cuentas t
        WHERE t.negocio_id=v_negocio AND t.cuenta_origen_id=v_cuenta.id AND t.fecha_hora>=v_desde),0);
  RETURN v_saldo;
END;
$$;
REVOKE ALL ON FUNCTION public.saldo_cuenta_financiera(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.saldo_cuenta_financiera(uuid) TO authenticated;

CREATE OR REPLACE FUNCTION public.efectivo_oficina()
RETURNS numeric LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path TO 'public','pg_temp'
AS $$
DECLARE v_id uuid;
BEGIN
  IF auth.uid() IS NULL OR public.mi_negocio() IS NULL THEN RETURN NULL; END IF;
  SELECT id INTO v_id FROM public.cuentas
   WHERE negocio_id=public.mi_negocio() AND tipo='EFECTIVO' AND estado='ACTIVO'
   ORDER BY nombre LIMIT 1;
  IF v_id IS NULL THEN RETURN NULL; END IF;
  RETURN public.saldo_cuenta_financiera(v_id);
END;
$$;

CREATE OR REPLACE FUNCTION public.saldo_cuentas_digitales()
RETURNS numeric LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path TO 'public','pg_temp'
AS $$
DECLARE v_id uuid;
BEGIN
  IF auth.uid() IS NULL OR public.mi_negocio() IS NULL THEN RETURN NULL; END IF;
  SELECT id INTO v_id FROM public.cuentas
   WHERE negocio_id=public.mi_negocio() AND tipo='NEQUI' AND estado='ACTIVO'
   ORDER BY nombre LIMIT 1;
  IF v_id IS NULL THEN RETURN NULL; END IF;
  RETURN public.saldo_cuenta_financiera(v_id);
END;
$$;
REVOKE ALL ON FUNCTION public.efectivo_oficina() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.efectivo_oficina() TO authenticated, service_role;
REVOKE ALL ON FUNCTION public.saldo_cuentas_digitales() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.saldo_cuentas_digitales() TO authenticated, service_role;

-- Evita reescribir bases y cierres de caja ya registrados.
CREATE OR REPLACE FUNCTION public.proteger_historial_caja()
RETURNS trigger LANGUAGE plpgsql
SET search_path TO 'public','pg_temp'
AS $$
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
  ) THEN
    RAISE EXCEPTION 'El cierre histórico de caja no se puede modificar. Registra un movimiento correctivo.';
  END IF;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.proteger_historial_caja() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS trg_proteger_historial_caja ON public.cajas;
CREATE TRIGGER trg_proteger_historial_caja
BEFORE UPDATE ON public.cajas
FOR EACH ROW EXECUTE FUNCTION public.proteger_historial_caja();

-- Serializa la apertura de caja con retiros y egresos de Efectivo oficina.
CREATE OR REPLACE FUNCTION public.validar_base_apertura_caja()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER
SET search_path TO 'public','pg_temp'
AS $$
DECLARE
  v_cuenta uuid;
  v_disponible numeric;
BEGIN
  SELECT id INTO v_cuenta FROM public.cuentas
   WHERE negocio_id=NEW.negocio_id AND tipo='EFECTIVO' AND estado='ACTIVO'
   ORDER BY id LIMIT 1 FOR UPDATE;
  IF v_cuenta IS NULL THEN RAISE EXCEPTION 'No existe Efectivo oficina activo.'; END IF;
  NEW.fecha_apertura := clock_timestamp();
  v_disponible := public.saldo_cuenta_financiera(v_cuenta);
  IF v_disponible IS NOT NULL AND NEW.saldo_inicial>v_disponible THEN
    RAISE EXCEPTION 'La base de apertura (%) supera el efectivo disponible en Efectivo oficina (%).',NEW.saldo_inicial,v_disponible;
  END IF;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.validar_base_apertura_caja() FROM PUBLIC, anon, authenticated;

-- Los pagos de venta siguen exigiendo caja abierta, pero solo pueden entrar a Efectivo o Nequi.
CREATE OR REPLACE FUNCTION public.validar_caja_abierta_movimiento()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER
SET search_path TO 'public','pg_temp'
AS $$
DECLARE
  v_caja uuid;
  v_nequi uuid;
BEGIN
  IF TG_OP='INSERT' THEN
    SELECT id INTO v_caja FROM public.cajas
     WHERE negocio_id=NEW.negocio_id AND estado_caja='ABIERTA'
     ORDER BY fecha_apertura DESC LIMIT 1 FOR UPDATE;
    IF v_caja IS NULL THEN
      RAISE EXCEPTION 'No puedes registrar el pago porque la caja está cerrada. Abre la caja primero.';
    END IF;
  END IF;
  IF NEW.metodo_pago='EFECTIVO' THEN
    NEW.cuenta_id := NULL;
  ELSIF NEW.metodo_pago IN ('TRANSFERENCIA','NEQUI') THEN
    SELECT id INTO v_nequi FROM public.cuentas
     WHERE negocio_id=NEW.negocio_id AND tipo='NEQUI' AND estado='ACTIVO'
     ORDER BY nombre LIMIT 1 FOR UPDATE;
    IF v_nequi IS NULL THEN RAISE EXCEPTION 'No existe una cuenta Nequi activa.'; END IF;
    IF NEW.cuenta_id IS NOT NULL AND NEW.cuenta_id<>v_nequi THEN
      RAISE EXCEPTION 'Los pagos digitales deben ingresar a Nequi.';
    END IF;
    NEW.cuenta_id := v_nequi;
  ELSE
    RAISE EXCEPTION 'Método de pago no permitido. Usa efectivo o transferencia a Nequi.';
  END IF;
  IF TG_OP='INSERT' THEN NEW.fecha_hora := clock_timestamp(); END IF;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.validar_caja_abierta_movimiento() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS trg_exigir_caja_pago_venta ON public.pagos;
CREATE TRIGGER trg_validar_fuente_pago_venta
BEFORE INSERT
ON public.pagos FOR EACH ROW EXECUTE FUNCTION public.validar_caja_abierta_movimiento();

CREATE OR REPLACE FUNCTION public.proteger_fuente_pago_venta()
RETURNS trigger LANGUAGE plpgsql
SET search_path TO 'public','pg_temp'
AS $$
BEGIN
  IF NEW.metodo_pago IS DISTINCT FROM OLD.metodo_pago
     OR NEW.cuenta_id IS DISTINCT FROM OLD.cuenta_id THEN
    RAISE EXCEPTION 'No se puede cambiar la fuente de un pago registrado. Registra un movimiento correctivo para conservar el historial.';
  END IF;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.proteger_fuente_pago_venta() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS trg_proteger_fuente_pago_venta ON public.pagos;
CREATE TRIGGER trg_proteger_fuente_pago_venta
BEFORE UPDATE OF metodo_pago,cuenta_id ON public.pagos
FOR EACH ROW EXECUTE FUNCTION public.proteger_fuente_pago_venta();

CREATE OR REPLACE FUNCTION public.conciliar_cuenta(
  p_cuenta_id uuid,p_saldo_verificado numeric,p_motivo text
) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER
SET search_path TO 'public','pg_temp'
AS $$
DECLARE
  v_negocio uuid := public.mi_negocio();
  v_cuenta public.cuentas%ROWTYPE;
  v_id uuid;
BEGIN
  IF auth.uid() IS NULL OR v_negocio IS NULL
     OR COALESCE(public.mi_rol(),'') NOT IN ('ADMINISTRADOR','SUPERVISOR') THEN
    RAISE EXCEPTION 'No tienes permisos para conciliar cuentas.';
  END IF;
  IF p_saldo_verificado IS NULL OR p_saldo_verificado<0
     OR p_saldo_verificado::text IN ('NaN','Infinity','-Infinity') THEN
    RAISE EXCEPTION 'El saldo verificado debe ser cero o mayor.';
  END IF;
  IF length(btrim(COALESCE(p_motivo,'')))<3 THEN
    RAISE EXCEPTION 'Escribe el motivo de la conciliación.';
  END IF;
  SELECT * INTO v_cuenta FROM public.cuentas
   WHERE id=p_cuenta_id AND negocio_id=v_negocio AND estado='ACTIVO'
     AND tipo IN ('EFECTIVO','NEQUI') FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'La cuenta seleccionada no es válida.'; END IF;
  IF v_cuenta.tipo='EFECTIVO' AND EXISTS (
    SELECT 1 FROM public.cajas WHERE negocio_id=v_negocio AND estado_caja='ABIERTA'
  ) THEN
    RAISE EXCEPTION 'Cierra la caja del turno antes de conciliar Efectivo oficina.';
  END IF;
  INSERT INTO public.conciliaciones_cuentas(negocio_id,cuenta_id,saldo_verificado,fecha_corte,motivo,usuario_registro)
  VALUES(v_negocio,v_cuenta.id,p_saldo_verificado,clock_timestamp(),btrim(p_motivo),auth.uid())
  RETURNING id INTO v_id;
  RETURN jsonb_build_object('conciliacion_id',v_id,'cuenta',v_cuenta.nombre,'saldo_verificado',p_saldo_verificado);
END;
$$;
REVOKE ALL ON FUNCTION public.conciliar_cuenta(uuid,numeric,text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.conciliar_cuenta(uuid,numeric,text) TO authenticated;

-- Los gastos nuevos deben identificar una fuente. Los registros anteriores no se reasignan.
CREATE OR REPLACE FUNCTION public.validar_origen_gasto()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER
SET search_path TO 'public','pg_temp'
AS $$
DECLARE
  v_cuenta public.cuentas%ROWTYPE;
  v_saldo numeric;
  v_caja uuid;
BEGIN
  IF NEW.metodo_pago NOT IN ('EFECTIVO','TRANSFERENCIA','NEQUI') THEN RAISE EXCEPTION 'Método de pago no permitido.'; END IF;
  IF NEW.metodo_pago<>'EFECTIVO' THEN NEW.caja_id := NULL; END IF;
  IF NEW.caja_id IS NOT NULL AND NOT EXISTS (SELECT 1 FROM public.cajas c WHERE c.id=NEW.caja_id AND c.negocio_id=NEW.negocio_id AND c.estado_caja='ABIERTA') THEN RAISE EXCEPTION 'La caja indicada no está abierta.'; END IF;
  IF NEW.negocio_id IS NULL OR NEW.valor IS NULL OR NEW.valor<=0 THEN
    RAISE EXCEPTION 'El gasto debe tener negocio y valor positivo.';
  END IF;
  IF NEW.metodo_pago='EFECTIVO' AND NEW.caja_id IS NOT NULL THEN
    SELECT id INTO v_caja FROM public.cajas
     WHERE id=NEW.caja_id AND negocio_id=NEW.negocio_id AND estado_caja='ABIERTA'
     FOR UPDATE;
    IF v_caja IS NULL THEN RAISE EXCEPTION 'La caja no está abierta.'; END IF;
    NEW.cuenta_id := NULL;
    IF TG_OP='INSERT' THEN NEW.fecha_hora := clock_timestamp(); END IF;
    v_saldo := COALESCE(public.efectivo_en_caja(),0);
    IF TG_OP='UPDATE' AND OLD.metodo_pago='EFECTIVO' AND OLD.caja_id=NEW.caja_id THEN
      v_saldo := v_saldo + OLD.valor;
    END IF;
    IF NEW.valor>v_saldo THEN
      RAISE EXCEPTION 'Efectivo insuficiente en caja. Disponible: %.',v_saldo;
    END IF;
    RETURN NEW;
  END IF;

  IF NEW.cuenta_id IS NULL THEN
    SELECT * INTO v_cuenta FROM public.cuentas
     WHERE negocio_id=NEW.negocio_id AND estado='ACTIVO'
       AND tipo=CASE WHEN NEW.metodo_pago='EFECTIVO' THEN 'EFECTIVO' ELSE 'NEQUI' END
     ORDER BY nombre LIMIT 1 FOR UPDATE;
    IF NOT FOUND THEN RAISE EXCEPTION 'No existe una cuenta activa para este método de pago.'; END IF;
    NEW.cuenta_id := v_cuenta.id;
  ELSE
    SELECT * INTO v_cuenta FROM public.cuentas
     WHERE id=NEW.cuenta_id AND negocio_id=NEW.negocio_id AND estado='ACTIVO'
     FOR UPDATE;
    IF NOT FOUND THEN RAISE EXCEPTION 'La cuenta seleccionada no pertenece a este negocio o está inactiva.'; END IF;
  END IF;
  IF TG_OP='INSERT' THEN NEW.fecha_hora := clock_timestamp(); END IF;
  IF (NEW.metodo_pago='EFECTIVO' AND v_cuenta.tipo<>'EFECTIVO')
     OR (NEW.metodo_pago<>'EFECTIVO' AND v_cuenta.tipo<>'NEQUI') THEN
    RAISE EXCEPTION 'La cuenta seleccionada no corresponde al método de pago.';
  END IF;
  v_saldo := public.saldo_cuenta_financiera(v_cuenta.id);
  IF TG_OP='UPDATE' AND OLD.cuenta_id=NEW.cuenta_id THEN
    v_saldo := v_saldo + OLD.valor;
  END IF;
  IF NEW.valor>v_saldo THEN
    RAISE EXCEPTION 'Saldo insuficiente en %. Disponible: %.',v_cuenta.nombre,v_saldo;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_exigir_caja_gasto ON public.gastos;
DROP TRIGGER IF EXISTS trg_validar_origen_gasto ON public.gastos;
CREATE TRIGGER trg_validar_origen_gasto
BEFORE INSERT OR UPDATE OF negocio_id,caja_id,cuenta_id,metodo_pago,valor
ON public.gastos FOR EACH ROW EXECUTE FUNCTION public.validar_origen_gasto();

CREATE OR REPLACE FUNCTION public.validar_origen_pago_compra()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER
SET search_path TO 'public','pg_temp'
AS $$
DECLARE
  v_cuenta public.cuentas%ROWTYPE;
  v_saldo numeric;
  v_caja uuid;
BEGIN
  IF NEW.metodo_pago NOT IN ('EFECTIVO','TRANSFERENCIA','NEQUI') THEN RAISE EXCEPTION 'Método de pago no permitido.'; END IF;
  IF NEW.metodo_pago<>'EFECTIVO' THEN NEW.caja_id := NULL; END IF;
  IF NEW.caja_id IS NOT NULL AND NOT EXISTS (SELECT 1 FROM public.cajas c WHERE c.id=NEW.caja_id AND c.negocio_id=NEW.negocio_id AND c.estado_caja='ABIERTA') THEN RAISE EXCEPTION 'La caja indicada no está abierta.'; END IF;
  IF NEW.metodo_pago='EFECTIVO' AND NEW.caja_id IS NOT NULL THEN
    SELECT id INTO v_caja FROM public.cajas
     WHERE id=NEW.caja_id AND negocio_id=NEW.negocio_id AND estado_caja='ABIERTA'
     FOR UPDATE;
    IF v_caja IS NULL THEN RAISE EXCEPTION 'La caja no está abierta.'; END IF;
    NEW.cuenta_id := NULL;
    IF TG_OP='INSERT' THEN NEW.fecha_pago := clock_timestamp(); END IF;
    v_saldo := COALESCE(public.efectivo_en_caja(),0);
    IF TG_OP='UPDATE' AND OLD.metodo_pago='EFECTIVO' AND OLD.caja_id=NEW.caja_id THEN
      v_saldo := v_saldo + OLD.valor_pago;
    END IF;
    IF NEW.valor_pago>v_saldo THEN RAISE EXCEPTION 'Efectivo insuficiente en caja. Disponible: %.',v_saldo; END IF;
    RETURN NEW;
  END IF;

  IF NEW.cuenta_id IS NULL THEN
    SELECT * INTO v_cuenta FROM public.cuentas
     WHERE negocio_id=NEW.negocio_id AND estado='ACTIVO'
       AND tipo=CASE WHEN NEW.metodo_pago='EFECTIVO' THEN 'EFECTIVO' ELSE 'NEQUI' END
     ORDER BY nombre LIMIT 1 FOR UPDATE;
    IF NOT FOUND THEN RAISE EXCEPTION 'No existe una cuenta activa para este método de pago.'; END IF;
    NEW.cuenta_id := v_cuenta.id;
  ELSE
    SELECT * INTO v_cuenta FROM public.cuentas
     WHERE id=NEW.cuenta_id AND negocio_id=NEW.negocio_id AND estado='ACTIVO'
     FOR UPDATE;
    IF NOT FOUND THEN RAISE EXCEPTION 'La cuenta seleccionada no pertenece a este negocio o está inactiva.'; END IF;
  END IF;
  IF TG_OP='INSERT' THEN NEW.fecha_pago := clock_timestamp(); END IF;
  IF (NEW.metodo_pago='EFECTIVO' AND v_cuenta.tipo<>'EFECTIVO')
     OR (NEW.metodo_pago<>'EFECTIVO' AND v_cuenta.tipo<>'NEQUI') THEN
    RAISE EXCEPTION 'La cuenta seleccionada no corresponde al método de pago.';
  END IF;
  v_saldo := public.saldo_cuenta_financiera(v_cuenta.id);
  IF TG_OP='UPDATE' AND OLD.cuenta_id=NEW.cuenta_id THEN v_saldo := v_saldo + OLD.valor_pago; END IF;
  IF NEW.valor_pago>v_saldo THEN RAISE EXCEPTION 'Saldo insuficiente en %. Disponible: %.',v_cuenta.nombre,v_saldo; END IF;
  RETURN NEW;
END;
$$;
DROP TRIGGER IF EXISTS trg_validar_caja_pago_compra_inventario ON public.pagos_compras_inventario;
DROP TRIGGER IF EXISTS trg_validar_origen_pago_compra ON public.pagos_compras_inventario;
CREATE TRIGGER trg_validar_origen_pago_compra
BEFORE INSERT OR UPDATE OF metodo_pago,caja_id,cuenta_id,negocio_id,valor_pago
ON public.pagos_compras_inventario FOR EACH ROW EXECUTE FUNCTION public.validar_origen_pago_compra();

CREATE OR REPLACE FUNCTION public.retirar_dinero_cuenta(p_cuenta_id uuid,p_valor numeric,p_motivo text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER
SET search_path TO 'public','pg_temp'
AS $$
DECLARE
  v_negocio uuid := public.mi_negocio();
  v_cuenta public.cuentas%ROWTYPE;
  v_gasto uuid;
  v_metodo text;
  v_saldo numeric;
BEGIN
  IF auth.uid() IS NULL OR v_negocio IS NULL THEN RAISE EXCEPTION 'Sesión o negocio no válido.'; END IF;
  IF COALESCE(public.mi_rol(),'') NOT IN ('ADMINISTRADOR','SUPERVISOR') THEN RAISE EXCEPTION 'No tienes permisos para retirar dinero.'; END IF;
  IF p_valor IS NULL OR p_valor<=0 OR p_valor::text IN ('NaN','Infinity','-Infinity') THEN RAISE EXCEPTION 'El valor del retiro debe ser positivo.'; END IF;
  IF length(btrim(COALESCE(p_motivo,'')))<3 THEN RAISE EXCEPTION 'Escribe el motivo del retiro.'; END IF;
  SELECT * INTO v_cuenta FROM public.cuentas
   WHERE id=p_cuenta_id AND negocio_id=v_negocio AND estado='ACTIVO' FOR UPDATE;
  IF NOT FOUND OR v_cuenta.tipo NOT IN ('EFECTIVO','NEQUI') THEN RAISE EXCEPTION 'Cuenta no válida.'; END IF;
  v_saldo := public.saldo_cuenta_financiera(v_cuenta.id);
  IF p_valor>v_saldo THEN RAISE EXCEPTION 'Saldo insuficiente en %. Disponible: %.',v_cuenta.nombre,v_saldo; END IF;
  v_metodo := CASE WHEN v_cuenta.tipo='EFECTIVO' THEN 'EFECTIVO' ELSE 'TRANSFERENCIA' END;
  INSERT INTO public.gastos(negocio_id,categoria_gasto,descripcion,valor,metodo_pago,usuario_registro,caja_id,cuenta_id)
  VALUES(v_negocio,'RETIRO','Retiro de '||v_cuenta.nombre||': '||btrim(p_motivo),p_valor,v_metodo,auth.uid(),NULL,v_cuenta.id)
  RETURNING id INTO v_gasto;
  RETURN jsonb_build_object('gasto_id',v_gasto,'cuenta',v_cuenta.nombre,'valor',p_valor,'saldo_restante',v_saldo-p_valor);
END;
$$;
REVOKE ALL ON FUNCTION public.retirar_dinero_cuenta(uuid,numeric,text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.retirar_dinero_cuenta(uuid,numeric,text) TO authenticated;

CREATE OR REPLACE FUNCTION public.trasladar_dinero_cuenta(
  p_cuenta_origen uuid,p_cuenta_destino uuid,p_valor numeric,p_motivo text
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER
SET search_path TO 'public','pg_temp'
AS $$
DECLARE
  v_negocio uuid := public.mi_negocio();
  v_origen public.cuentas%ROWTYPE;
  v_destino public.cuentas%ROWTYPE;
  v_saldo numeric;
  v_id uuid;
BEGIN
  IF auth.uid() IS NULL OR v_negocio IS NULL THEN RAISE EXCEPTION 'Sesión o negocio no válido.'; END IF;
  IF public.mi_rol() NOT IN ('ADMINISTRADOR','SUPERVISOR') THEN RAISE EXCEPTION 'No tienes permisos para trasladar dinero.'; END IF;
  IF p_cuenta_origen=p_cuenta_destino THEN RAISE EXCEPTION 'Selecciona dos cuentas diferentes.'; END IF;
  IF p_valor IS NULL OR p_valor<=0 OR p_valor::text IN ('NaN','Infinity','-Infinity') THEN RAISE EXCEPTION 'El valor debe ser positivo.'; END IF;
  IF length(btrim(COALESCE(p_motivo,'')))<3 THEN RAISE EXCEPTION 'Escribe el motivo del traslado.'; END IF;
  PERFORM 1 FROM public.cuentas WHERE negocio_id=v_negocio
    AND id IN (p_cuenta_origen,p_cuenta_destino) ORDER BY id FOR UPDATE;
  SELECT * INTO v_origen FROM public.cuentas WHERE id=p_cuenta_origen AND negocio_id=v_negocio AND estado='ACTIVO';
  SELECT * INTO v_destino FROM public.cuentas WHERE id=p_cuenta_destino AND negocio_id=v_negocio AND estado='ACTIVO';
  IF v_origen.id IS NULL OR v_destino.id IS NULL OR v_origen.tipo NOT IN ('EFECTIVO','NEQUI')
    OR v_destino.tipo NOT IN ('EFECTIVO','NEQUI') THEN RAISE EXCEPTION 'Las cuentas seleccionadas no son válidas.'; END IF;
  v_saldo := public.saldo_cuenta_financiera(v_origen.id);
  IF p_valor>v_saldo THEN RAISE EXCEPTION 'Saldo insuficiente en %. Disponible: %.',v_origen.nombre,v_saldo; END IF;
  INSERT INTO public.traslados_cuentas(negocio_id,cuenta_origen_id,cuenta_destino_id,valor,motivo,usuario_registro,fecha_hora)
  VALUES(v_negocio,v_origen.id,v_destino.id,p_valor,btrim(p_motivo),auth.uid(),clock_timestamp()) RETURNING id INTO v_id;
  RETURN jsonb_build_object('traslado_id',v_id,'valor',p_valor);
END;
$$;
REVOKE ALL ON FUNCTION public.trasladar_dinero_cuenta(uuid,uuid,numeric,text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.trasladar_dinero_cuenta(uuid,uuid,numeric,text) TO authenticated;


-- El negocio opera únicamente con efectivo de oficina y Nequi.
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname='cuentas_tipo_operativo_check' AND conrelid='public.cuentas'::regclass) THEN
    ALTER TABLE public.cuentas ADD CONSTRAINT cuentas_tipo_operativo_check CHECK (tipo IN ('EFECTIVO','NEQUI'));
  END IF;
END;
$$;

-- Serializa el cierre con los retiros y pagos desde Efectivo oficina.
CREATE OR REPLACE FUNCTION public.validar_cierre_caja_fuente()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER
SET search_path TO 'public','pg_temp'
AS $$
DECLARE
  v_cuenta uuid;
BEGIN
  IF OLD.estado_caja='ABIERTA' AND NEW.estado_caja='CERRADA' THEN
    IF NEW.efectivo_contado IS NULL OR NEW.efectivo_contado<0 THEN
      RAISE EXCEPTION 'El efectivo contado debe ser cero o mayor.';
    END IF;
    SELECT id INTO v_cuenta FROM public.cuentas
     WHERE negocio_id=NEW.negocio_id AND tipo='EFECTIVO' AND estado='ACTIVO'
     ORDER BY id LIMIT 1 FOR UPDATE;
    IF v_cuenta IS NULL THEN RAISE EXCEPTION 'No existe Efectivo oficina activo.'; END IF;
    NEW.fecha_cierre := clock_timestamp();
  END IF;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.validar_cierre_caja_fuente() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS trg_validar_cierre_caja_fuente ON public.cajas;
CREATE TRIGGER trg_validar_cierre_caja_fuente
BEFORE UPDATE OF estado_caja,efectivo_contado ON public.cajas
FOR EACH ROW EXECUTE FUNCTION public.validar_cierre_caja_fuente();

-- Una sola cuenta activa por tipo para evitar saldos ambiguos.
CREATE UNIQUE INDEX IF NOT EXISTS uq_cuentas_activas_efectivo_nequi
ON public.cuentas(negocio_id,tipo)
WHERE estado='ACTIVO' AND tipo IN ('EFECTIVO','NEQUI');

-- Impide reescribir el saldo inicial una vez que la cuenta tiene actividad.
CREATE OR REPLACE FUNCTION public.proteger_saldo_inicial_cuenta()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER
SET search_path TO 'public','pg_temp'
AS $$
BEGIN
  IF NEW.saldo_inicial IS DISTINCT FROM OLD.saldo_inicial
     OR NEW.fecha_saldo_inicial IS DISTINCT FROM OLD.fecha_saldo_inicial THEN
    IF EXISTS (SELECT 1 FROM public.pagos p
        WHERE p.negocio_id=OLD.negocio_id AND p.cuenta_id=OLD.id)
       OR EXISTS (SELECT 1 FROM public.gastos g
        WHERE g.negocio_id=OLD.negocio_id AND g.cuenta_id=OLD.id)
       OR EXISTS (SELECT 1 FROM public.pagos_compras_inventario pc
        WHERE pc.negocio_id=OLD.negocio_id AND pc.cuenta_id=OLD.id)
       OR EXISTS (SELECT 1 FROM public.cajas k WHERE k.negocio_id=OLD.negocio_id)
       OR EXISTS (SELECT 1 FROM public.traslados_cuentas t
        WHERE t.cuenta_origen_id=OLD.id OR t.cuenta_destino_id=OLD.id) THEN
      RAISE EXCEPTION 'El saldo inicial ya tiene movimientos asociados y no se puede modificar. Usa un movimiento de ajuste conciliatorio.';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.proteger_saldo_inicial_cuenta() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS trg_proteger_saldo_inicial_cuenta ON public.cuentas;
CREATE TRIGGER trg_proteger_saldo_inicial_cuenta
BEFORE UPDATE OF saldo_inicial,fecha_saldo_inicial ON public.cuentas
FOR EACH ROW EXECUTE FUNCTION public.proteger_saldo_inicial_cuenta();

-- Las funciones de validación se invocan solo desde triggers, nunca como RPC pública.
REVOKE ALL ON FUNCTION public.validar_origen_gasto() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.validar_origen_pago_compra() FROM PUBLIC, anon, authenticated;
