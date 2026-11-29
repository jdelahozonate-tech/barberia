-- Cuentas (Efectivo/Nequi barbería con saldo inicial), validación de efectivo en caja,
-- cambio de % de comisión y clientes propios por barbero. No borra datos.

ALTER TABLE public.cuentas
  ADD COLUMN IF NOT EXISTS tipo text NOT NULL DEFAULT 'OTRA',
  ADD COLUMN IF NOT EXISTS saldo_inicial numeric(14,2) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS fecha_saldo_inicial date;
ALTER TABLE public.cuentas DROP CONSTRAINT IF EXISTS cuentas_saldo_inicial_ck;
ALTER TABLE public.cuentas ADD CONSTRAINT cuentas_saldo_inicial_ck CHECK (saldo_inicial >= 0);

INSERT INTO public.cuentas(negocio_id,nombre,detalle,estado,tipo)
SELECT n.id,'Efectivo barbería','Dinero en efectivo de la barbería','ACTIVO','EFECTIVO'
FROM public.negocios n
WHERE NOT EXISTS (SELECT 1 FROM public.cuentas c WHERE c.negocio_id=n.id AND c.tipo='EFECTIVO');

INSERT INTO public.cuentas(negocio_id,nombre,detalle,estado,tipo)
SELECT n.id,'Nequi barbería','Cuenta Nequi de la barbería','ACTIVO','NEQUI'
FROM public.negocios n
WHERE NOT EXISTS (SELECT 1 FROM public.cuentas c WHERE c.negocio_id=n.id AND c.tipo='NEQUI');

-- Efectivo disponible en la caja abierta (NULL si no hay caja abierta).
CREATE OR REPLACE FUNCTION public.efectivo_en_caja()
RETURNS numeric LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path TO 'public','pg_temp' AS $f$
DECLARE v_neg uuid := public.mi_negocio(); c record; v numeric;
BEGIN
  IF auth.uid() IS NULL OR v_neg IS NULL THEN RETURN NULL; END IF;
  SELECT id,saldo_inicial,fecha_apertura INTO c FROM public.cajas
   WHERE negocio_id=v_neg AND estado_caja='ABIERTA' ORDER BY fecha_apertura DESC LIMIT 1;
  IF NOT FOUND THEN RETURN NULL; END IF;
  v := c.saldo_inicial
    + COALESCE((SELECT sum(p.valor_pago) FROM public.pagos p JOIN public.ventas v2 ON v2.id=p.venta_id
        WHERE p.negocio_id=v_neg AND p.estado_pago='REGISTRADO' AND p.metodo_pago='EFECTIVO'
          AND p.fecha_hora>=c.fecha_apertura AND v2.estado_venta<>'ANULADA'),0)
    - COALESCE((SELECT sum(g.valor) FROM public.gastos g
        WHERE g.negocio_id=v_neg AND g.caja_id=c.id AND g.estado_gasto='REGISTRADO' AND g.metodo_pago='EFECTIVO'),0)
    - COALESCE((SELECT sum(pc.valor_pago) FROM public.pagos_compras_inventario pc
        WHERE pc.negocio_id=v_neg AND pc.caja_id=c.id AND pc.metodo_pago='EFECTIVO'),0);
  RETURN v;
END $f$;
REVOKE ALL ON FUNCTION public.efectivo_en_caja() FROM public, anon;
GRANT EXECUTE ON FUNCTION public.efectivo_en_caja() TO authenticated;

-- Bloqueo: no pagar en efectivo más de lo que hay en caja (liquidación y anticipo).
DO $$
DECLARE d text; n text;
BEGIN
  SELECT pg_get_functiondef(p.oid) INTO d FROM pg_proc p
   WHERE p.pronamespace='public'::regnamespace AND p.proname='liquidar_barbero';
  n := replace(d,
    $a$IF v_caja IS NULL THEN RAISE EXCEPTION 'Abre la caja antes de pagar la liquidación.'; END IF;$a$,
    $a$IF v_caja IS NULL THEN RAISE EXCEPTION 'Abre la caja antes de pagar la liquidación.'; END IF;
    IF v_metodo='EFECTIVO' AND v_pago>COALESCE(public.efectivo_en_caja(),0) THEN
      RAISE EXCEPTION 'No hay suficiente efectivo en caja. Disponible: %. Intentas pagar: %.',COALESCE(public.efectivo_en_caja(),0),v_pago;
    END IF;$a$);
  IF n=d THEN RAISE EXCEPTION 'No se pudo parchear liquidar_barbero'; END IF;
  EXECUTE n;

  SELECT pg_get_functiondef(p.oid) INTO d FROM pg_proc p
   WHERE p.pronamespace='public'::regnamespace AND p.proname='registrar_anticipo_barbero';
  n := replace(d,
    $a$IF v_caja IS NULL THEN RAISE EXCEPTION 'Abre la caja antes de entregar un anticipo.'; END IF;$a$,
    $a$IF v_caja IS NULL THEN RAISE EXCEPTION 'Abre la caja antes de entregar un anticipo.'; END IF;
  IF v_metodo='EFECTIVO' AND p_valor>COALESCE(public.efectivo_en_caja(),0) THEN
    RAISE EXCEPTION 'No hay suficiente efectivo en caja. Disponible: %. Intentas entregar: %.',COALESCE(public.efectivo_en_caja(),0),p_valor;
  END IF;$a$);
  IF n=d THEN RAISE EXCEPTION 'No se pudo parchear registrar_anticipo_barbero'; END IF;
  EXECUTE n;
END $$;

-- Cambio de % de comisión (opcionalmente también sobre ventas aún no liquidadas).
CREATE OR REPLACE FUNCTION public.cambiar_porcentaje_barbero(p_barbero_id uuid,p_porcentaje numeric,p_aplicar_pendientes boolean DEFAULT false)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public','pg_temp' AS $f$
DECLARE v_neg uuid := public.mi_negocio(); v_n integer := 0;
BEGIN
  IF auth.uid() IS NULL OR v_neg IS NULL THEN RAISE EXCEPTION 'Sesión o negocio no válido.'; END IF;
  IF COALESCE(public.mi_rol(),'') NOT IN ('ADMINISTRADOR','SUPERVISOR') THEN RAISE EXCEPTION 'No tienes permisos para cambiar comisiones.'; END IF;
  IF p_porcentaje IS NULL OR p_porcentaje<0 OR p_porcentaje>100 THEN RAISE EXCEPTION 'El porcentaje debe estar entre 0 y 100.'; END IF;
  UPDATE public.barberos SET porcentaje_comision=p_porcentaje WHERE id=p_barbero_id AND negocio_id=v_neg;
  IF NOT FOUND THEN RAISE EXCEPTION 'El barbero no pertenece a este negocio.'; END IF;
  IF p_aplicar_pendientes THEN
    UPDATE public.detalle_ventas d
       SET porcentaje_comision_aplicado=p_porcentaje,
           comision_generada=round(COALESCE(d.base_comision,d.subtotal,0)*p_porcentaje/100,2)
      FROM public.ventas v
     WHERE v.id=d.venta_id AND v.negocio_id=d.negocio_id AND d.negocio_id=v_neg
       AND v.barbero_id=p_barbero_id AND v.estado_venta='PAGADA' AND d.tipo_item='SERVICIO'
       AND NOT EXISTS (SELECT 1 FROM public.comisiones c WHERE c.negocio_id=d.negocio_id AND c.detalle_id=d.id);
    GET DIAGNOSTICS v_n = ROW_COUNT;
  END IF;
  RETURN jsonb_build_object('porcentaje',p_porcentaje,'ventas_recalculadas',v_n);
END $f$;
REVOKE ALL ON FUNCTION public.cambiar_porcentaje_barbero(uuid,numeric,boolean) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.cambiar_porcentaje_barbero(uuid,numeric,boolean) TO authenticated;

-- Clientes propios por barbero: el BARBERO solo ve los que creó, le prefieren o ha atendido.
ALTER TABLE public.clientes ADD COLUMN IF NOT EXISTS creado_por_barbero uuid REFERENCES public.barberos(id);

CREATE OR REPLACE FUNCTION public.mi_barbero_id() RETURNS uuid LANGUAGE sql STABLE SECURITY DEFINER
SET search_path TO 'public','pg_temp' AS $f$ SELECT barbero_id FROM public.perfiles WHERE id=auth.uid() $f$;
REVOKE ALL ON FUNCTION public.mi_barbero_id() FROM public, anon;
GRANT EXECUTE ON FUNCTION public.mi_barbero_id() TO authenticated;

CREATE OR REPLACE FUNCTION public.cliente_es_de_mi_barbero(p_cliente uuid,p_pref uuid,p_creador uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public','pg_temp' AS $f$
  SELECT public.mi_barbero_id() IS NOT NULL AND (
    p_pref=public.mi_barbero_id() OR p_creador=public.mi_barbero_id()
    OR EXISTS(SELECT 1 FROM public.ventas v WHERE v.cliente_id=p_cliente AND v.barbero_id=public.mi_barbero_id())
    OR EXISTS(SELECT 1 FROM public.citas c WHERE c.cliente_id=p_cliente AND c.barbero_id=public.mi_barbero_id()))
$f$;
REVOKE ALL ON FUNCTION public.cliente_es_de_mi_barbero(uuid,uuid,uuid) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.cliente_es_de_mi_barbero(uuid,uuid,uuid) TO authenticated;

CREATE OR REPLACE FUNCTION public.asignar_creador_cliente() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER
SET search_path TO 'public','pg_temp' AS $f$
BEGIN
  IF public.mi_rol()='BARBERO' THEN NEW.creado_por_barbero := public.mi_barbero_id(); END IF;
  RETURN NEW;
END $f$;
DROP TRIGGER IF EXISTS trg_asignar_creador_cliente ON public.clientes;
CREATE TRIGGER trg_asignar_creador_cliente BEFORE INSERT ON public.clientes
  FOR EACH ROW EXECUTE FUNCTION public.asignar_creador_cliente();

DROP POLICY IF EXISTS leer ON public.clientes;
CREATE POLICY leer ON public.clientes FOR SELECT USING (
  negocio_id=public.mi_negocio() AND (
    public.mi_rol() IN ('ADMINISTRADOR','SUPERVISOR')
    OR (public.mi_rol()='BARBERO' AND public.cliente_es_de_mi_barbero(id,barbero_preferido,creado_por_barbero))));
