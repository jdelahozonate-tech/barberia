-- Destino Barber: permitir corregir liquidaciones ya cerradas (valor de un pago y descuentos), con motivo y valor anterior.
ALTER TABLE public.negocios ADD COLUMN IF NOT EXISTS liquidacion_editable boolean NOT NULL DEFAULT false;
UPDATE public.negocios SET liquidacion_editable = true WHERE id = 'fe12118c-488b-4246-bf5c-e28070f71a77';

CREATE TABLE IF NOT EXISTS public.correcciones_valor_liquidacion (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  negocio_id uuid NOT NULL REFERENCES public.negocios(id),
  liquidacion_id uuid NOT NULL REFERENCES public.liquidaciones_barbero(id),
  movimiento_id uuid REFERENCES public.movimientos_liquidacion_barbero(id),
  campo text NOT NULL CHECK (campo IN ('PAGO','DESCUENTO')),
  valor_anterior numeric NOT NULL,
  valor_nuevo numeric NOT NULL,
  motivo text NOT NULL,
  usuario_id uuid,
  creado_en timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.correcciones_valor_liquidacion ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS correcciones_valor_liq_select ON public.correcciones_valor_liquidacion;
CREATE POLICY correcciones_valor_liq_select ON public.correcciones_valor_liquidacion FOR SELECT
  USING (negocio_id = mi_negocio() AND mi_rol() = ANY (ARRAY['ADMINISTRADOR','SUPERVISOR']));

CREATE OR REPLACE FUNCTION public.corregir_valor_pago_liquidacion(p_movimiento_id uuid, p_valor numeric, p_motivo text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public','pg_temp' AS $$
DECLARE
  v_negocio uuid := public.mi_negocio();
  m public.movimientos_liquidacion_barbero%ROWTYPE;
  l public.liquidaciones_barbero%ROWTYPE;
  g public.gastos%ROWTYPE;
  v_otros numeric; v_pagado numeric; v_saldo numeric;
BEGIN
  IF auth.uid() IS NULL OR v_negocio IS NULL OR COALESCE(public.mi_rol(),'') NOT IN ('ADMINISTRADOR','SUPERVISOR') THEN
    RAISE EXCEPTION 'No tienes permisos para corregir liquidaciones.';
  END IF;
  IF NOT COALESCE((SELECT liquidacion_editable FROM public.negocios WHERE id=v_negocio),false) THEN
    RAISE EXCEPTION 'La edición de liquidaciones no está habilitada para este negocio.';
  END IF;
  IF p_valor IS NULL OR p_valor<=0 OR p_valor::text IN ('NaN','Infinity','-Infinity') THEN RAISE EXCEPTION 'El valor debe ser mayor que cero.'; END IF;
  IF length(btrim(COALESCE(p_motivo,''))) < 3 THEN RAISE EXCEPTION 'Escribe el motivo de la corrección.'; END IF;
  SELECT * INTO m FROM public.movimientos_liquidacion_barbero WHERE id=p_movimiento_id AND negocio_id=v_negocio FOR UPDATE;
  IF NOT FOUND OR m.tipo_movimiento<>'ABONO' OR m.gasto_id IS NULL THEN RAISE EXCEPTION 'Este movimiento no es un pago que se pueda corregir.'; END IF;
  SELECT * INTO l FROM public.liquidaciones_barbero WHERE id=m.liquidacion_id AND negocio_id=v_negocio FOR UPDATE;
  IF l.estado_liquidacion='ANULADA' THEN RAISE EXCEPTION 'La liquidación está anulada.'; END IF;
  SELECT * INTO g FROM public.gastos WHERE id=m.gasto_id AND negocio_id=v_negocio FOR UPDATE;
  IF NOT FOUND OR g.estado_gasto<>'REGISTRADO' THEN RAISE EXCEPTION 'El pago asociado no está registrado.'; END IF;
  IF p_valor = m.valor THEN RAISE EXCEPTION 'El valor es el mismo que ya tiene el pago.'; END IF;
  IF g.caja_id IS NOT NULL AND NOT EXISTS (SELECT 1 FROM public.cajas c WHERE c.id=g.caja_id AND c.estado_caja='ABIERTA') THEN
    RAISE EXCEPTION 'Este pago salió de una caja que ya está cerrada. Primero cámbialo a Efectivo oficina o Nequi con "Cambiar fuente".';
  END IF;
  SELECT COALESCE(sum(valor),0) INTO v_otros FROM public.movimientos_liquidacion_barbero
   WHERE liquidacion_id=l.id AND tipo_movimiento='ABONO' AND id<>m.id;
  v_pagado := v_otros + p_valor;
  IF v_pagado > l.total_neto THEN
    RAISE EXCEPTION 'El total pagado (%) no puede superar el neto de la liquidación (%).', v_pagado, l.total_neto;
  END IF;
  v_saldo := l.total_neto - v_pagado;
  -- El trigger validar_origen_gasto verifica que la caja o cuenta tenga saldo para el nuevo valor.
  UPDATE public.gastos SET valor=p_valor WHERE id=g.id;
  UPDATE public.movimientos_liquidacion_barbero SET valor=p_valor WHERE id=m.id;
  UPDATE public.liquidaciones_barbero SET total_pagado=v_pagado, saldo_pendiente=v_saldo,
    estado_liquidacion=CASE WHEN v_saldo<=0 THEN 'PAGADA' WHEN v_pagado>0 THEN 'PARCIAL' ELSE 'PENDIENTE' END
   WHERE id=l.id;
  INSERT INTO public.correcciones_valor_liquidacion(negocio_id,liquidacion_id,movimiento_id,campo,valor_anterior,valor_nuevo,motivo,usuario_id)
  VALUES (v_negocio,l.id,m.id,'PAGO',m.valor,p_valor,btrim(p_motivo),auth.uid());
  RETURN jsonb_build_object('liquidacion_id',l.id,'total_pagado',v_pagado,'saldo_pendiente',v_saldo);
END; $$;

CREATE OR REPLACE FUNCTION public.corregir_descuento_liquidacion(p_liquidacion_id uuid, p_descuento numeric, p_motivo text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public','pg_temp' AS $$
DECLARE
  v_negocio uuid := public.mi_negocio();
  l public.liquidaciones_barbero%ROWTYPE;
  v_neto numeric; v_saldo numeric;
BEGIN
  IF auth.uid() IS NULL OR v_negocio IS NULL OR COALESCE(public.mi_rol(),'') NOT IN ('ADMINISTRADOR','SUPERVISOR') THEN
    RAISE EXCEPTION 'No tienes permisos para corregir liquidaciones.';
  END IF;
  IF NOT COALESCE((SELECT liquidacion_editable FROM public.negocios WHERE id=v_negocio),false) THEN
    RAISE EXCEPTION 'La edición de liquidaciones no está habilitada para este negocio.';
  END IF;
  IF p_descuento IS NULL OR p_descuento<0 OR p_descuento::text IN ('NaN','Infinity','-Infinity') THEN RAISE EXCEPTION 'El descuento no puede ser negativo.'; END IF;
  IF length(btrim(COALESCE(p_motivo,''))) < 3 THEN RAISE EXCEPTION 'Escribe el motivo de la corrección.'; END IF;
  SELECT * INTO l FROM public.liquidaciones_barbero WHERE id=p_liquidacion_id AND negocio_id=v_negocio FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'No se encontró la liquidación.'; END IF;
  IF l.estado_liquidacion='ANULADA' THEN RAISE EXCEPTION 'La liquidación está anulada.'; END IF;
  IF p_descuento = l.total_descuentos THEN RAISE EXCEPTION 'El descuento es el mismo que ya tiene la liquidación.'; END IF;
  v_neto := l.total_comisiones - p_descuento - l.total_anticipos;
  IF v_neto < 0 THEN RAISE EXCEPTION 'El descuento no puede superar comisiones menos anticipos.'; END IF;
  IF v_neto < l.total_pagado THEN
    RAISE EXCEPTION 'Ya se pagó % y el nuevo neto sería %. Corrige primero el valor de los pagos.', l.total_pagado, v_neto;
  END IF;
  v_saldo := v_neto - l.total_pagado;
  UPDATE public.liquidaciones_barbero SET total_descuentos=p_descuento, total_neto=v_neto, saldo_pendiente=v_saldo,
    estado_liquidacion=CASE WHEN v_saldo<=0 THEN 'PAGADA' WHEN l.total_pagado>0 THEN 'PARCIAL' ELSE 'PENDIENTE' END
   WHERE id=l.id;
  INSERT INTO public.correcciones_valor_liquidacion(negocio_id,liquidacion_id,movimiento_id,campo,valor_anterior,valor_nuevo,motivo,usuario_id)
  VALUES (v_negocio,l.id,NULL,'DESCUENTO',l.total_descuentos,p_descuento,btrim(p_motivo),auth.uid());
  RETURN jsonb_build_object('liquidacion_id',l.id,'total_neto',v_neto,'saldo_pendiente',v_saldo);
END; $$;

REVOKE ALL ON FUNCTION public.corregir_valor_pago_liquidacion(uuid,numeric,text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.corregir_descuento_liquidacion(uuid,numeric,text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.corregir_valor_pago_liquidacion(uuid,numeric,text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.corregir_descuento_liquidacion(uuid,numeric,text) TO authenticated;
