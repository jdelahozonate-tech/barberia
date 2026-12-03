
-- Etapas 2 a 7: operaciones de caja y venta consistentes con el libro financiero.
ALTER TABLE public.ventas ADD COLUMN IF NOT EXISTS conservar_ingreso_anulacion boolean NOT NULL DEFAULT false;

CREATE OR REPLACE FUNCTION public.proteger_flag_ingreso_anulacion()
RETURNS trigger
LANGUAGE plpgsql
SET search_path TO 'public','pg_temp'
AS $$
BEGIN
  IF TG_OP='INSERT' THEN
    IF NEW.conservar_ingreso_anulacion IS TRUE
       AND current_setting('app.allow_financial_annulment',true) IS DISTINCT FROM 'true' THEN
      RAISE EXCEPTION 'El tratamiento financiero de una anulación solo puede cambiarse mediante la operación autorizada.';
    END IF;
  ELSIF NEW.conservar_ingreso_anulacion IS DISTINCT FROM OLD.conservar_ingreso_anulacion
        AND current_setting('app.allow_financial_annulment',true) IS DISTINCT FROM 'true' THEN
    RAISE EXCEPTION 'El tratamiento financiero de una anulación solo puede cambiarse mediante la operación autorizada.';
  END IF;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.proteger_flag_ingreso_anulacion() FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.proteger_flag_ingreso_anulacion() TO authenticated;
DROP TRIGGER IF EXISTS trg_proteger_flag_ingreso_anulacion_insert ON public.ventas;
CREATE TRIGGER trg_proteger_flag_ingreso_anulacion_insert
BEFORE INSERT ON public.ventas
FOR EACH ROW EXECUTE FUNCTION public.proteger_flag_ingreso_anulacion();
DROP TRIGGER IF EXISTS trg_proteger_flag_ingreso_anulacion_update ON public.ventas;
CREATE TRIGGER trg_proteger_flag_ingreso_anulacion_update
BEFORE UPDATE OF conservar_ingreso_anulacion ON public.ventas
FOR EACH ROW EXECUTE FUNCTION public.proteger_flag_ingreso_anulacion();


-- asignar_caja_venta ya valida sesión, negocio y caja abierta.
-- Este trigger duplicado llamaba a una función de pagos sobre la tabla ventas.
DROP TRIGGER IF EXISTS trg_exigir_caja_venta ON public.ventas;

CREATE OR REPLACE FUNCTION public.abrir_caja_transaccional(p_saldo_inicial numeric)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER
SET search_path TO 'public','pg_temp'
AS $$
DECLARE
  v_negocio uuid := public.mi_negocio();
  v_cuenta uuid;
  v_disponible numeric;
  v_caja uuid;
BEGIN
  IF auth.uid() IS NULL OR v_negocio IS NULL
     OR COALESCE(public.mi_rol(),'') NOT IN ('ADMINISTRADOR','SUPERVISOR') THEN
    RAISE EXCEPTION 'No tienes permisos para abrir caja.';
  END IF;
  IF p_saldo_inicial IS NULL OR p_saldo_inicial<0
     OR p_saldo_inicial::text IN ('NaN','Infinity','-Infinity') THEN
    RAISE EXCEPTION 'La base de apertura debe ser un valor válido y no negativo.';
  END IF;
  SELECT id INTO v_cuenta FROM public.cuentas
  WHERE negocio_id=v_negocio AND tipo='EFECTIVO' AND estado='ACTIVO'
  ORDER BY id LIMIT 1 FOR UPDATE;
  IF v_cuenta IS NULL THEN RAISE EXCEPTION 'No existe Efectivo oficina activo.'; END IF;
  IF EXISTS (SELECT 1 FROM public.cajas WHERE negocio_id=v_negocio AND estado_caja='ABIERTA') THEN
    RAISE EXCEPTION 'Ya existe una caja abierta en este negocio.';
  END IF;
  v_disponible := public.saldo_cuenta_financiera(v_cuenta);
  IF v_disponible IS NULL THEN RAISE EXCEPTION 'No fue posible verificar el saldo de Efectivo oficina.'; END IF;
  IF p_saldo_inicial>v_disponible THEN
    RAISE EXCEPTION 'La base de apertura (%) supera el efectivo disponible en Efectivo oficina (%).',p_saldo_inicial,v_disponible;
  END IF;
  INSERT INTO public.cajas(negocio_id,usuario_apertura,saldo_inicial)
  VALUES(v_negocio,auth.uid(),p_saldo_inicial) RETURNING id INTO v_caja;
  RETURN jsonb_build_object('caja_id',v_caja,'saldo_inicial',p_saldo_inicial,'efectivo_oficina_restante',v_disponible-p_saldo_inicial);
END;
$$;
REVOKE ALL ON FUNCTION public.abrir_caja_transaccional(numeric) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.abrir_caja_transaccional(numeric) TO authenticated;

CREATE OR REPLACE FUNCTION public.cerrar_caja_transaccional(
  p_caja_id uuid,p_efectivo_contado numeric,p_efectivo_esperado numeric,p_observaciones text DEFAULT NULL
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER
SET search_path TO 'public','pg_temp'
AS $$
DECLARE
  v_negocio uuid := public.mi_negocio();
  v_cuenta uuid;
  v_caja public.cajas%ROWTYPE;
  v_esperado numeric(14,2);
  v_diferencia numeric(14,2);
BEGIN
  IF auth.uid() IS NULL OR v_negocio IS NULL
     OR COALESCE(public.mi_rol(),'') NOT IN ('ADMINISTRADOR','SUPERVISOR') THEN
    RAISE EXCEPTION 'No tienes permisos para cerrar caja.';
  END IF;
  IF p_efectivo_contado IS NULL OR p_efectivo_contado<0
     OR p_efectivo_contado::text IN ('NaN','Infinity','-Infinity') THEN
    RAISE EXCEPTION 'El efectivo contado debe ser válido y no negativo.';
  END IF;
  IF p_efectivo_esperado IS NULL OR p_efectivo_esperado<0
     OR p_efectivo_esperado::text IN ('NaN','Infinity','-Infinity') THEN
    RAISE EXCEPTION 'El efectivo esperado no es válido. Actualiza la caja.';
  END IF;
  SELECT id INTO v_cuenta FROM public.cuentas
  WHERE negocio_id=v_negocio AND tipo='EFECTIVO' AND estado='ACTIVO'
  ORDER BY id LIMIT 1 FOR UPDATE;
  IF v_cuenta IS NULL THEN RAISE EXCEPTION 'No existe Efectivo oficina activo.'; END IF;
  SELECT * INTO v_caja FROM public.cajas
  WHERE id=p_caja_id AND negocio_id=v_negocio AND estado_caja='ABIERTA'
  FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'La caja ya fue cerrada o no pertenece a este negocio.'; END IF;
  v_esperado := public.efectivo_en_caja();
  IF v_esperado IS NULL THEN RAISE EXCEPTION 'No fue posible calcular el efectivo esperado.'; END IF;
  IF ABS(v_esperado-p_efectivo_esperado)>0.01 THEN
    RAISE EXCEPTION 'Los movimientos cambiaron mientras preparabas el cierre. Actualiza la caja y vuelve a contar el efectivo.';
  END IF;
  v_diferencia := ROUND(p_efectivo_contado-v_esperado,2);
  UPDATE public.cajas
  SET estado_caja='CERRADA',fecha_cierre=clock_timestamp(),usuario_cierre=auth.uid(),
      efectivo_esperado=v_esperado,efectivo_contado=p_efectivo_contado,diferencia=v_diferencia,
      observaciones=NULLIF(btrim(COALESCE(p_observaciones,'')),'')
  WHERE id=v_caja.id AND negocio_id=v_negocio AND estado_caja='ABIERTA';
  RETURN jsonb_build_object('caja_id',v_caja.id,'efectivo_esperado',v_esperado,
    'efectivo_contado',p_efectivo_contado,'diferencia',v_diferencia,'estado_caja','CERRADA');
END;
$$;
REVOKE ALL ON FUNCTION public.cerrar_caja_transaccional(uuid,numeric,numeric,text) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.cerrar_caja_transaccional(uuid,numeric,numeric,text) TO authenticated;


CREATE OR REPLACE FUNCTION public.registrar_venta_transaccional(
  p_cliente_id uuid,
  p_barbero_id uuid,
  p_descuento numeric,
  p_cita_id uuid,
  p_detalles jsonb,
  p_pagos jsonb
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_negocio uuid := public.mi_negocio();
  v_rol text := public.mi_rol();
  v_usuario uuid := auth.uid();
  v_barbero public.barberos%ROWTYPE;
  v_cita record;
  v_producto public.productos%ROWTYPE;
  v_servicio public.servicios%ROWTYPE;
  v_item record;
  v_stock numeric;
  v_total_bruto numeric(14,2) := 0;
  v_total_venta numeric(14,2) := 0;
  v_total_pagado numeric(14,2) := 0;
  v_base numeric(14,2);
  v_porcentaje numeric(5,2) := 0;
  v_comision numeric(14,2);
  v_linea numeric(14,2);
  v_venta uuid;
  v_metodo text := 'EFECTIVO';
  v_metodo_pago text;
  v_pago numeric(14,2);
  v_cuenta uuid;
  v_metodo_principal text;
BEGIN
  IF v_usuario IS NULL OR v_negocio IS NULL THEN
    RAISE EXCEPTION 'Sesión o negocio no válido.';
  END IF;
  IF COALESCE(v_rol,'') NOT IN ('ADMINISTRADOR','SUPERVISOR','BARBERO') THEN
    RAISE EXCEPTION 'No tienes permisos para registrar ventas.';
  END IF;
  IF p_descuento IS NULL OR p_descuento < 0
     OR p_descuento::text IN ('NaN','Infinity','-Infinity') THEN
    RAISE EXCEPTION 'El descuento debe ser un valor válido y no negativo.';
  END IF;
  IF p_detalles IS NULL OR jsonb_typeof(p_detalles) IS DISTINCT FROM 'array' THEN
    RAISE EXCEPTION 'La venta debe tener entre 1 y 100 ítems.';
  END IF;
  IF jsonb_array_length(p_detalles) NOT BETWEEN 1 AND 100 THEN
    RAISE EXCEPTION 'La venta debe tener entre 1 y 100 ítems.';
  END IF;
  IF p_pagos IS NULL OR jsonb_typeof(p_pagos) IS DISTINCT FROM 'array' THEN
    RAISE EXCEPTION 'Los pagos no tienen un formato válido.';
  END IF;
  IF jsonb_array_length(p_pagos) > 10 THEN
    RAISE EXCEPTION 'Los pagos no tienen un formato válido.';
  END IF;

  IF p_cliente_id IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM public.clientes c
    WHERE c.id=p_cliente_id AND c.negocio_id=v_negocio AND c.estado='ACTIVO'
  ) THEN
    RAISE EXCEPTION 'El cliente seleccionado no pertenece a este negocio o está inactivo.';
  END IF;

  IF p_barbero_id IS NOT NULL THEN
    SELECT * INTO v_barbero
    FROM public.barberos b
    WHERE b.id=p_barbero_id AND b.negocio_id=v_negocio AND b.estado='ACTIVO'
    FOR UPDATE;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'El barbero seleccionado no pertenece a este negocio o está inactivo.';
    END IF;
  END IF;
  IF v_rol='BARBERO' AND (
    p_barbero_id IS NULL OR NOT EXISTS (
      SELECT 1 FROM public.perfiles pf
      WHERE pf.id=v_usuario AND pf.negocio_id=v_negocio
        AND pf.barbero_id=p_barbero_id AND pf.estado='ACTIVO'
    )
  ) THEN
    RAISE EXCEPTION 'Solo puedes registrar ventas a tu nombre.';
  END IF;

  IF p_cita_id IS NOT NULL THEN
    SELECT c.cliente_id,c.barbero_id,c.servicio_id,c.estado
      INTO v_cita
    FROM public.citas c
    WHERE c.id=p_cita_id AND c.negocio_id=v_negocio
    FOR UPDATE;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'No se encontró la cita en este negocio.';
    END IF;
    IF v_cita.estado NOT IN ('PENDIENTE','CONFIRMADA','ATENDIDA') THEN
      RAISE EXCEPTION 'La cita ya no está disponible para cobro.';
    END IF;
    IF v_cita.cliente_id IS DISTINCT FROM p_cliente_id
       OR v_cita.barbero_id IS DISTINCT FROM p_barbero_id
       OR NOT EXISTS (
         SELECT 1 FROM jsonb_to_recordset(p_detalles) AS d(
           tipo_item text,servicio_id uuid,producto_id uuid,cantidad numeric
         )
         WHERE d.tipo_item='SERVICIO' AND d.servicio_id=v_cita.servicio_id
       ) THEN
      RAISE EXCEPTION 'Los datos de la venta no coinciden con la cita seleccionada.';
    END IF;
    IF EXISTS (
      SELECT 1 FROM public.ventas v
      WHERE v.negocio_id=v_negocio AND v.cita_id=p_cita_id
        AND v.estado_venta<>'ANULADA'
    ) THEN
      RAISE EXCEPTION 'Esta cita ya tiene una venta asociada.';
    END IF;
  END IF;

  IF EXISTS (
    SELECT 1
    FROM jsonb_to_recordset(p_detalles) AS d(
      tipo_item text,servicio_id uuid,producto_id uuid,cantidad numeric
    )
    WHERE d.tipo_item NOT IN ('SERVICIO','PRODUCTO')
       OR d.cantidad IS NULL OR d.cantidad<=0
       OR d.cantidad::text IN ('NaN','Infinity','-Infinity')
       OR d.tipo_item IS NULL
       OR (d.tipo_item='SERVICIO' AND (d.servicio_id IS NULL OR d.producto_id IS NOT NULL))
       OR (d.tipo_item='PRODUCTO' AND (d.producto_id IS NULL OR d.servicio_id IS NOT NULL))
  ) THEN
    RAISE EXCEPTION 'Hay ítems o cantidades inválidas.';
  END IF;

  -- Bloquea cada producto mientras valida existencias; evita que dos ventas
  -- concurrentes consuman simultáneamente las mismas unidades.
  FOR v_item IN
    SELECT d.producto_id,SUM(d.cantidad) AS cantidad
    FROM jsonb_to_recordset(p_detalles) AS d(
      tipo_item text,servicio_id uuid,producto_id uuid,cantidad numeric
    )
    WHERE d.tipo_item='PRODUCTO'
    GROUP BY d.producto_id
    ORDER BY d.producto_id
  LOOP
    SELECT * INTO v_producto
    FROM public.productos p
    WHERE p.id=v_item.producto_id AND p.negocio_id=v_negocio
      AND p.estado='ACTIVO' AND p.vendible IS TRUE
      AND p.tipo_inventario='PRODUCTO_VENTA'
    FOR UPDATE;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'Uno de los productos no está disponible para la venta.';
    END IF;
    IF v_producto.control_stock IS TRUE THEN
      SELECT COALESCE(SUM(
        CASE m.tipo_movimiento
          WHEN 'ENTRADA' THEN m.cantidad
          WHEN 'SALIDA' THEN -m.cantidad
          ELSE m.cantidad
        END
      ),0) INTO v_stock
      FROM public.movimientos_inventario m
      WHERE m.negocio_id=v_negocio AND m.producto_id=v_item.producto_id;
      IF v_stock < v_item.cantidad THEN
        RAISE EXCEPTION 'No hay existencias suficientes de % (disponibles: %).',
          v_producto.nombre,v_stock;
      END IF;
    END IF;
  END LOOP;

  -- Valida los servicios antes de crear la cabecera.
  IF EXISTS (
    SELECT 1
    FROM jsonb_to_recordset(p_detalles) AS d(
      tipo_item text,servicio_id uuid,producto_id uuid,cantidad numeric
    )
    WHERE d.tipo_item='SERVICIO'
      AND NOT EXISTS (
        SELECT 1 FROM public.servicios s
        WHERE s.id=d.servicio_id AND s.negocio_id=v_negocio AND s.estado='ACTIVO'
      )
  ) THEN
    RAISE EXCEPTION 'Uno de los servicios ya no está activo.';
  END IF;

  -- Valida pagos y cuentas asociadas antes de iniciar las escrituras.
  FOR v_item IN
    SELECT * FROM jsonb_to_recordset(p_pagos) AS p(
      metodo_pago text,valor_pago numeric,cuenta_id uuid
    )
  LOOP
    v_metodo_pago := upper(trim(COALESCE(v_item.metodo_pago,'')));
    v_pago := v_item.valor_pago;
    v_cuenta := v_item.cuenta_id;
    IF v_metodo_pago NOT IN ('EFECTIVO','TRANSFERENCIA','NEQUI')
       OR v_pago IS NULL OR v_pago<=0
       OR v_pago::text IN ('NaN','Infinity','-Infinity') THEN
      RAISE EXCEPTION 'Hay un método o valor de pago inválido.';
    END IF;
    IF v_cuenta IS NOT NULL AND NOT EXISTS (
      SELECT 1 FROM public.cuentas c
      WHERE c.id=v_cuenta AND c.negocio_id=v_negocio AND c.estado='ACTIVO'
    ) THEN
      RAISE EXCEPTION 'La cuenta de recaudo seleccionada no pertenece a este negocio o está inactiva.';
    END IF;
    v_total_pagado := v_total_pagado + v_pago;
  END LOOP;

  -- Calcula el subtotal con precios vigentes del catálogo, no con precios enviados por el navegador.
  FOR v_item IN
    SELECT * FROM jsonb_to_recordset(p_detalles) AS d(
      tipo_item text,servicio_id uuid,producto_id uuid,cantidad numeric
    )
  LOOP
    IF v_item.tipo_item='SERVICIO' THEN
      SELECT * INTO v_servicio FROM public.servicios s
      WHERE s.id=v_item.servicio_id AND s.negocio_id=v_negocio AND s.estado='ACTIVO';
      v_total_bruto := v_total_bruto + ROUND(v_item.cantidad*v_servicio.precio,2);
    ELSE
      SELECT * INTO v_producto FROM public.productos p
      WHERE p.id=v_item.producto_id AND p.negocio_id=v_negocio AND p.estado='ACTIVO';
      v_total_bruto := v_total_bruto + ROUND(v_item.cantidad*v_producto.precio_venta,2);
    END IF;
  END LOOP;

  v_total_bruto := ROUND(v_total_bruto,2);
  IF p_descuento > v_total_bruto THEN
    RAISE EXCEPTION 'El descuento no puede superar el subtotal.';
  END IF;
  v_total_venta := v_total_bruto-p_descuento;
  IF v_total_pagado > v_total_venta THEN
    RAISE EXCEPTION 'El pago no puede superar el total de la venta.';
  END IF;
  IF v_total_pagado < v_total_venta
     AND NOT (v_rol='BARBERO' AND jsonb_array_length(p_pagos)=0)
     AND (
    p_cliente_id IS NULL OR NOT EXISTS (
      SELECT 1 FROM public.negocios n
      WHERE n.id=v_negocio AND n.permitir_saldos IS TRUE
    )
  ) THEN
    RAISE EXCEPTION 'Para dejar saldo pendiente se requiere un cliente y que el negocio permita fiados.';
  END IF;

  SELECT p.metodo_pago
    INTO v_metodo_principal
  FROM jsonb_to_recordset(p_pagos) AS p(
    metodo_pago text,valor_pago numeric,cuenta_id uuid
  )
  ORDER BY p.valor_pago DESC
  LIMIT 1;
  v_metodo := COALESCE(v_metodo_principal,'EFECTIVO');

  INSERT INTO public.ventas(
    negocio_id,cliente_id,barbero_id,cita_id,descuento,
    metodo_pago_principal,creado_por
  ) VALUES(
    v_negocio,p_cliente_id,p_barbero_id,p_cita_id,p_descuento,
    v_metodo,v_usuario
  ) RETURNING id INTO v_venta;

  -- Crea los detalles con precio y comisión calculados en la base de datos.
  FOR v_item IN
    SELECT * FROM jsonb_to_recordset(p_detalles) AS d(
      tipo_item text,servicio_id uuid,producto_id uuid,cantidad numeric
    )
  LOOP
    IF v_item.tipo_item='SERVICIO' THEN
      SELECT * INTO v_servicio FROM public.servicios s
      WHERE s.id=v_item.servicio_id AND s.negocio_id=v_negocio AND s.estado='ACTIVO';
      v_linea := ROUND(v_item.cantidad*v_servicio.precio,2);
      IF p_barbero_id IS NOT NULL AND v_barbero.modelo_pago<>'ALQUILER' THEN
        v_porcentaje := COALESCE(v_barbero.porcentaje_comision,0);
        v_base := GREATEST(0,ROUND(v_linea-
          CASE WHEN v_total_bruto>0 THEN p_descuento*v_linea/v_total_bruto ELSE 0 END,2));
        v_comision := ROUND(v_base*v_porcentaje/100,2);
      ELSE
        v_porcentaje := CASE WHEN p_barbero_id IS NULL THEN NULL ELSE 0 END;
        v_base := 0;
        v_comision := 0;
      END IF;
      INSERT INTO public.detalle_ventas(
        negocio_id,venta_id,tipo_item,servicio_id,descripcion,cantidad,
        precio_unitario,costo_unitario,comision_generada,
        porcentaje_comision_aplicado,base_comision
      ) VALUES(
        v_negocio,v_venta,'SERVICIO',v_servicio.id,v_servicio.nombre,v_item.cantidad,
        v_servicio.precio,0,v_comision,v_porcentaje,v_base
      );
    ELSE
      SELECT * INTO v_producto FROM public.productos p
      WHERE p.id=v_item.producto_id AND p.negocio_id=v_negocio AND p.estado='ACTIVO'
        AND p.vendible IS TRUE AND p.tipo_inventario='PRODUCTO_VENTA';
      INSERT INTO public.detalle_ventas(
        negocio_id,venta_id,tipo_item,producto_id,descripcion,cantidad,
        precio_unitario,costo_unitario,comision_generada
      ) VALUES(
        v_negocio,v_venta,'PRODUCTO',v_producto.id,v_producto.nombre,v_item.cantidad,
        v_producto.precio_venta,v_producto.costo_unitario,0
      );
    END IF;
  END LOOP;

  -- La suma de subtotales la mantiene el trigger; total_venta y saldo no eran
  -- calculados por ese trigger y se fijan aquí antes de insertar pagos.
  SELECT COALESCE(SUM(d.subtotal),0) INTO v_total_bruto
  FROM public.detalle_ventas d
  WHERE d.negocio_id=v_negocio AND d.venta_id=v_venta;
  v_total_venta := ROUND(v_total_bruto-p_descuento,2);
  UPDATE public.ventas
  SET total_bruto=v_total_bruto,total_venta=v_total_venta,
      total_pagado=0,saldo_pendiente=v_total_venta
  WHERE id=v_venta AND negocio_id=v_negocio;

  INSERT INTO public.pagos(
    negocio_id,venta_id,valor_pago,metodo_pago,cuenta_id,recibido_por
  )
  SELECT v_negocio,v_venta,p.valor_pago,upper(trim(p.metodo_pago)),
         p.cuenta_id,v_usuario
  FROM jsonb_to_recordset(p_pagos) AS p(
    metodo_pago text,valor_pago numeric,cuenta_id uuid
  );

  SELECT COALESCE(SUM(pg.valor_pago),0) INTO v_total_pagado
  FROM public.pagos pg
  WHERE pg.negocio_id=v_negocio AND pg.venta_id=v_venta
    AND pg.estado_pago='REGISTRADO';
  UPDATE public.ventas
  SET total_pagado=v_total_pagado,
      saldo_pendiente=GREATEST(0,total_venta-v_total_pagado),
      estado_venta=CASE WHEN total_venta>0 AND v_total_pagado>=total_venta
        THEN 'PAGADA' ELSE 'PENDIENTE' END
  WHERE id=v_venta AND negocio_id=v_negocio;

  IF p_cita_id IS NOT NULL THEN
    UPDATE public.citas SET estado='ATENDIDA'
    WHERE id=p_cita_id AND negocio_id=v_negocio
      AND estado IN ('PENDIENTE','CONFIRMADA','ATENDIDA');
    IF NOT FOUND THEN
      RAISE EXCEPTION 'No se pudo actualizar el estado de la cita cobrada.';
    END IF;
  END IF;

  RETURN jsonb_build_object(
    'venta_id',v_venta,'total_bruto',v_total_bruto,
    'descuento',p_descuento,'total_venta',v_total_venta,
    'total_pagado',v_total_pagado,
    'saldo_pendiente',GREATEST(0,v_total_venta-v_total_pagado)
  );
END;
$$;

REVOKE ALL ON FUNCTION public.registrar_venta_transaccional(uuid,uuid,numeric,uuid,jsonb,jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.registrar_venta_transaccional(uuid,uuid,numeric,uuid,jsonb,jsonb) TO authenticated;


CREATE OR REPLACE FUNCTION public.registrar_abono_venta_transaccional(
  p_venta_id uuid,
  p_valor numeric,
  p_metodo_pago text,
  p_cuenta_id uuid DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_negocio uuid := public.mi_negocio();
  v_rol text := public.mi_rol();
  v_estado text;
  v_total numeric(14,2);
  v_pagado numeric(14,2);
  v_saldo numeric(14,2);
  v_metodo text := upper(trim(COALESCE(p_metodo_pago,'')));
  v_caja uuid;
BEGIN
  IF auth.uid() IS NULL OR v_negocio IS NULL THEN
    RAISE EXCEPTION 'Sesión o negocio no válido.';
  END IF;
  IF COALESCE(v_rol,'') NOT IN ('ADMINISTRADOR','SUPERVISOR') THEN
    RAISE EXCEPTION 'No tienes permisos para registrar abonos de ventas.';
  END IF;
  IF p_valor IS NULL OR p_valor<=0
     OR p_valor::text IN ('NaN','Infinity','-Infinity') THEN
    RAISE EXCEPTION 'El abono debe ser un valor positivo y válido.';
  END IF;
  IF v_metodo NOT IN ('EFECTIVO','TRANSFERENCIA','NEQUI') THEN
    RAISE EXCEPTION 'Método de pago no válido.';
  END IF;

  SELECT v.estado_venta,v.total_venta,v.total_pagado
    INTO v_estado,v_total,v_pagado
  FROM public.ventas v
  WHERE v.id=p_venta_id AND v.negocio_id=v_negocio
  FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'No se encontró la venta en este negocio.';
  END IF;
  IF v_estado='ANULADA' THEN
    RAISE EXCEPTION 'No se pueden registrar abonos a una venta anulada.';
  END IF;
  v_saldo:=GREATEST(0,COALESCE(v_total,0)-COALESCE(v_pagado,0));
  IF v_saldo<=0 THEN
    RAISE EXCEPTION 'Esta venta ya está completamente pagada.';
  END IF;
  IF p_valor>v_saldo THEN
    RAISE EXCEPTION 'El abono no puede superar el saldo pendiente (%).',v_saldo;
  END IF;

  SELECT c.id INTO v_caja
  FROM public.cajas c
  WHERE c.negocio_id=v_negocio AND c.estado_caja='ABIERTA'
  ORDER BY c.fecha_apertura DESC
  LIMIT 1
  FOR UPDATE;
  IF v_caja IS NULL THEN
    RAISE EXCEPTION 'Abre Caja antes de registrar un abono.';
  END IF;

  IF p_cuenta_id IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM public.cuentas c
    WHERE c.id=p_cuenta_id AND c.negocio_id=v_negocio AND c.estado='ACTIVO'
  ) THEN
    RAISE EXCEPTION 'La cuenta de recaudo no pertenece a este negocio o está inactiva.';
  END IF;

  INSERT INTO public.pagos(
    negocio_id,venta_id,valor_pago,metodo_pago,cuenta_id,recibido_por
  ) VALUES(
    v_negocio,p_venta_id,p_valor,v_metodo,p_cuenta_id,auth.uid()
  );

  SELECT COALESCE(SUM(pg.valor_pago),0) INTO v_pagado
  FROM public.pagos pg
  WHERE pg.negocio_id=v_negocio AND pg.venta_id=p_venta_id
    AND pg.estado_pago='REGISTRADO';

  UPDATE public.ventas
  SET total_pagado=v_pagado,
      saldo_pendiente=GREATEST(0,COALESCE(total_venta,0)-v_pagado),
      estado_venta=CASE WHEN COALESCE(total_venta,0)>0 AND v_pagado>=total_venta
        THEN 'PAGADA' ELSE 'PENDIENTE' END
  WHERE id=p_venta_id AND negocio_id=v_negocio;

  RETURN jsonb_build_object(
    'venta_id',p_venta_id,'total_pagado',v_pagado,
    'saldo_pendiente',GREATEST(0,COALESCE(v_total,0)-v_pagado)
  );
END;
$$;

REVOKE ALL ON FUNCTION public.registrar_abono_venta_transaccional(uuid,numeric,text,uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.registrar_abono_venta_transaccional(uuid,numeric,text,uuid) TO authenticated;




-- Una anulación revierte inventario, no borra el dinero recibido.
-- Si hubo devolución de dinero, se registra por separado como egreso desde su fuente real.
CREATE OR REPLACE FUNCTION public.efectivo_en_caja()
 RETURNS numeric
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE v_neg uuid := public.mi_negocio(); c record; v numeric;
BEGIN
  IF auth.uid() IS NULL OR v_neg IS NULL THEN RETURN NULL; END IF;
  SELECT id,saldo_inicial,fecha_apertura INTO c FROM public.cajas
   WHERE negocio_id=v_neg AND estado_caja='ABIERTA' ORDER BY fecha_apertura DESC LIMIT 1;
  IF NOT FOUND THEN RETURN NULL; END IF;
  v := c.saldo_inicial
    + COALESCE((SELECT sum(p.valor_pago) FROM public.pagos p JOIN public.ventas v2 ON v2.id=p.venta_id
        WHERE p.negocio_id=v_neg AND p.estado_pago='REGISTRADO' AND p.metodo_pago='EFECTIVO'
          AND p.fecha_hora>=c.fecha_apertura
          AND (v2.estado_venta<>'ANULADA' OR v2.conservar_ingreso_anulacion IS TRUE)),0)
    - COALESCE((SELECT sum(g.valor) FROM public.gastos g
        WHERE g.negocio_id=v_neg AND g.caja_id=c.id AND g.estado_gasto='REGISTRADO' AND g.metodo_pago='EFECTIVO'),0)
    - COALESCE((SELECT sum(pc.valor_pago) FROM public.pagos_compras_inventario pc
        WHERE pc.negocio_id=v_neg AND pc.caja_id=c.id AND pc.metodo_pago='EFECTIVO'),0);
  RETURN v;
END $function$
;

CREATE OR REPLACE FUNCTION public.saldo_cuenta_financiera(p_cuenta_id uuid)
 RETURNS numeric
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_negocio uuid := public.mi_negocio();
  v_cuenta public.cuentas%ROWTYPE;
  v_desde timestamptz;
  v_saldo_base numeric(14,2);
  v_saldo numeric(14,2);
  v_fecha_corte timestamptz;
  v_saldo_verificado numeric(14,2);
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
    v_desde := v_fecha_corte;
    v_saldo_base := v_saldo_verificado;
  ELSE
    v_desde := CASE WHEN v_cuenta.fecha_saldo_inicial IS NULL THEN '-infinity'::timestamptz
      ELSE (v_cuenta.fecha_saldo_inicial::timestamp AT TIME ZONE 'America/Bogota') END;
    v_saldo_base := COALESCE(v_cuenta.saldo_inicial,0);
  END IF;

  -- Los egresos sin fuente posteriores al último corte impiden usar Nequi como saldo disponible.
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
            AND p.cuenta_id=v_cuenta.id AND p.fecha_hora>=v_desde
            AND (v.estado_venta<>'ANULADA' OR v.conservar_ingreso_anulacion IS TRUE)),0)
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
$function$
;


-- Las anulaciones nuevas conservan la entrada de dinero; el reembolso, si existe,
-- se registra como egreso independiente desde su fuente real. Las anulaciones históricas
-- mantienen el comportamiento anterior porque la columna nueva inicia en FALSE.
CREATE OR REPLACE FUNCTION public.anular_venta(p_venta_id uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_negocio uuid := public.mi_negocio();
  v_rol text := public.mi_rol();
  v_estado text;
  v_caja_venta uuid;
  v_fecha_venta timestamptz;
  v_caja_actual uuid;
  v_inicio_caja timestamptz;
  v_fin_caja timestamptz;
BEGIN
  IF auth.uid() IS NULL OR v_negocio IS NULL THEN
    RAISE EXCEPTION 'Sesión o negocio no válido.';
  END IF;
  IF COALESCE(v_rol, '') NOT IN ('ADMINISTRADOR', 'SUPERVISOR') THEN
    RAISE EXCEPTION 'No tienes permisos para anular ventas.';
  END IF;

  -- Bloquea primero la caja abierta para serializar anulaciones con el cierre del turno.
  SELECT c.id, c.fecha_apertura, c.fecha_cierre
    INTO v_caja_actual, v_inicio_caja, v_fin_caja
  FROM public.cajas c
  WHERE c.negocio_id = v_negocio
    AND c.estado_caja = 'ABIERTA'
  ORDER BY c.fecha_apertura DESC
  LIMIT 1
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'No puedes anular ventas sin una caja abierta.';
  END IF;

  SELECT v.estado_venta, v.caja_id, v.fecha_hora
    INTO v_estado, v_caja_venta, v_fecha_venta
  FROM public.ventas v
  WHERE v.id = p_venta_id
    AND v.negocio_id = v_negocio
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'No se encontró la venta en este negocio.';
  END IF;
  IF v_estado = 'ANULADA' THEN
    RAISE EXCEPTION 'La venta ya está anulada.';
  END IF;

  IF v_caja_venta IS NULL THEN
    RAISE EXCEPTION 'No se puede anular: esta venta histórica no tiene una caja asociada verificable.';
  END IF;

  IF v_caja_venta <> v_caja_actual
     OR v_fecha_venta < v_inicio_caja
     OR (v_fin_caja IS NOT NULL AND v_fecha_venta > v_fin_caja) THEN
    RAISE EXCEPTION 'No se puede anular: la venta pertenece a una caja cerrada o a otro turno.';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM public.detalle_ventas d
    JOIN public.comisiones c
      ON c.detalle_id = d.id
     AND c.negocio_id = v_negocio
    WHERE d.venta_id = p_venta_id
      AND d.negocio_id = v_negocio
  ) THEN
    RAISE EXCEPTION 'No se puede anular: esta venta tiene comisiones liquidadas vinculadas a sus detalles.';
  END IF;

  PERFORM set_config('app.allow_financial_annulment','true',true);
  UPDATE public.ventas
  SET estado_venta = 'ANULADA', conservar_ingreso_anulacion = TRUE
  WHERE id = p_venta_id
    AND negocio_id = v_negocio;
  -- El trigger trg_devolver_inventario conserva la devolución de existencias.
END;
$function$

REVOKE ALL ON FUNCTION public.anular_venta(uuid) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.anular_venta(uuid) TO authenticated;
