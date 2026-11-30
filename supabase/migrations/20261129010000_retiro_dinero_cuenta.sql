-- Retiro de dinero desde una cuenta (Efectivo o Nequi). Se registra como gasto categoría RETIRO.
CREATE OR REPLACE FUNCTION public.retirar_dinero_cuenta(p_cuenta_id uuid, p_valor numeric, p_motivo text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public','pg_temp' AS $f$
DECLARE v_neg uuid := public.mi_negocio(); c record; v_caja uuid; v_gasto uuid; v_metodo text;
BEGIN
  IF auth.uid() IS NULL OR v_neg IS NULL THEN RAISE EXCEPTION 'Sesión o negocio no válido.'; END IF;
  IF COALESCE(public.mi_rol(),'') NOT IN ('ADMINISTRADOR','SUPERVISOR') THEN RAISE EXCEPTION 'No tienes permisos para retirar dinero.'; END IF;
  IF p_valor IS NULL OR p_valor<=0 OR p_valor::text IN ('NaN','Infinity','-Infinity') THEN RAISE EXCEPTION 'El valor del retiro debe ser mayor que cero.'; END IF;
  IF length(trim(COALESCE(p_motivo,'')))<3 THEN RAISE EXCEPTION 'Escribe el motivo del retiro.'; END IF;
  SELECT id,nombre,tipo,estado INTO c FROM public.cuentas WHERE id=p_cuenta_id AND negocio_id=v_neg;
  IF NOT FOUND THEN RAISE EXCEPTION 'La cuenta no pertenece a este negocio.'; END IF;
  SELECT id INTO v_caja FROM public.cajas WHERE negocio_id=v_neg AND estado_caja='ABIERTA' ORDER BY fecha_apertura DESC LIMIT 1 FOR UPDATE;
  IF v_caja IS NULL THEN RAISE EXCEPTION 'Abre la caja antes de registrar un retiro.'; END IF;
  v_metodo := CASE WHEN c.tipo='EFECTIVO' THEN 'EFECTIVO' ELSE 'TRANSFERENCIA' END;
  IF v_metodo='EFECTIVO' AND p_valor>COALESCE(public.efectivo_en_caja(),0) THEN
    RAISE EXCEPTION 'No hay suficiente efectivo en caja. Disponible: %. Intentas retirar: %.',COALESCE(public.efectivo_en_caja(),0),p_valor;
  END IF;
  INSERT INTO public.gastos(negocio_id,categoria_gasto,descripcion,valor,metodo_pago,usuario_registro,caja_id)
  VALUES(v_neg,'RETIRO','Retiro de '||c.nombre||': '||trim(p_motivo),p_valor,v_metodo,auth.uid(),v_caja) RETURNING id INTO v_gasto;
  RETURN jsonb_build_object('gasto_id',v_gasto,'cuenta',c.nombre,'valor',p_valor);
END $f$;
REVOKE ALL ON FUNCTION public.retirar_dinero_cuenta(uuid,numeric,text) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.retirar_dinero_cuenta(uuid,numeric,text) TO authenticated;
