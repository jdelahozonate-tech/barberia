-- Las funciones transaccionales de venta/abono escribían total_venta y saldo_pendiente,
-- que son columnas GENERADAS. Eso hacía fallar todas las ventas y abonos.
-- Los triggers (recalcular_total_venta / recalcular_pagos_venta) ya mantienen total_bruto y total_pagado.
DO $mig$
DECLARE d text; n text;
BEGIN
  -- 1) registrar_venta_transaccional
  SELECT pg_get_functiondef(p.oid) INTO d FROM pg_proc p
   WHERE p.pronamespace='public'::regnamespace AND p.proname='registrar_venta_transaccional';
  n := regexp_replace(d,
    'UPDATE public\.ventas\s+SET total_bruto=v_total_bruto,total_venta=v_total_venta,\s+total_pagado=0,saldo_pendiente=v_total_venta\s+WHERE id=v_venta AND negocio_id=v_negocio;',
    '-- total_bruto lo mantiene el trigger; total_venta y saldo_pendiente son columnas generadas.', 'g');
  n := regexp_replace(n,
    'SET total_pagado=v_total_pagado,\s+saldo_pendiente=GREATEST\(0,total_venta-v_total_pagado\),\s+estado_venta=',
    'SET estado_venta=', 'g');
  IF n = d OR n ~ 'saldo_pendiente=v_total_venta' OR n ~ 'saldo_pendiente=GREATEST\(0,total_venta' THEN
    RAISE EXCEPTION 'No se pudo corregir registrar_venta_transaccional';
  END IF;
  EXECUTE n;

  -- 2) registrar_abono_venta_transaccional
  SELECT pg_get_functiondef(p.oid) INTO d FROM pg_proc p
   WHERE p.pronamespace='public'::regnamespace AND p.proname='registrar_abono_venta_transaccional';
  n := regexp_replace(d,
    'SET total_pagado=v_pagado,\s+saldo_pendiente=GREATEST\(0,COALESCE\(total_venta,0\)-v_pagado\),\s+estado_venta=',
    'SET estado_venta=', 'g');
  IF n = d THEN RAISE EXCEPTION 'No se pudo corregir registrar_abono_venta_transaccional'; END IF;
  EXECUTE n;
END
$mig$;
