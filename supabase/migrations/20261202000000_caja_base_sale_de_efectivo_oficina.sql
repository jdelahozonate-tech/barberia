-- Flujo de caja: la base de apertura sale del Efectivo barbería (oficina) y el efectivo cobrado
-- solo entra a esa cuenta cuando se cierra la caja (se suma lo contado y se descuenta la base).
CREATE OR REPLACE FUNCTION public.efectivo_oficina()
RETURNS numeric LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public','pg_temp' AS $f$
DECLARE v_neg uuid := public.mi_negocio(); c record; v_desde timestamptz; v numeric;
BEGIN
  IF auth.uid() IS NULL OR v_neg IS NULL THEN RETURN NULL; END IF;
  SELECT id,saldo_inicial,fecha_saldo_inicial INTO c FROM public.cuentas
   WHERE negocio_id=v_neg AND tipo='EFECTIVO' AND estado='ACTIVO' ORDER BY nombre LIMIT 1;
  IF NOT FOUND THEN RETURN NULL; END IF;
  v_desde := CASE WHEN c.fecha_saldo_inicial IS NULL THEN '-infinity'::timestamptz
                  ELSE (c.fecha_saldo_inicial::timestamp AT TIME ZONE 'America/Bogota') END;
  v := COALESCE(c.saldo_inicial,0)
     + COALESCE((SELECT sum(CASE WHEN k.estado_caja='CERRADA' THEN COALESCE(k.efectivo_contado,0) ELSE 0 END - k.saldo_inicial)
                   FROM public.cajas k WHERE k.negocio_id=v_neg AND k.fecha_apertura>=v_desde),0);
  RETURN v;
END $f$;

CREATE OR REPLACE FUNCTION public.validar_base_apertura_caja()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public','pg_temp' AS $f$
DECLARE v_of numeric;
BEGIN
  v_of := public.efectivo_oficina();
  IF v_of IS NOT NULL AND NEW.saldo_inicial > v_of THEN
    RAISE EXCEPTION 'La base de apertura (%) supera el efectivo disponible en la oficina (%).',NEW.saldo_inicial,v_of;
  END IF;
  RETURN NEW;
END $f$;

DROP TRIGGER IF EXISTS trg_validar_base_apertura ON public.cajas;
CREATE TRIGGER trg_validar_base_apertura BEFORE INSERT ON public.cajas
FOR EACH ROW EXECUTE FUNCTION public.validar_base_apertura_caja();
