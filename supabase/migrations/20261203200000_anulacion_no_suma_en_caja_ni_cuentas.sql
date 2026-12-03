-- Una venta anulada deja de sumar en caja y cuentas (antes anular_venta dejaba conservar_ingreso_anulacion = TRUE).
-- No se borra nada: la venta y sus pagos quedan como historial.
DO $mig$
DECLARE d text; n text;
BEGIN
  SELECT pg_get_functiondef(p.oid) INTO d FROM pg_proc p
   WHERE p.pronamespace='public'::regnamespace AND p.proname='anular_venta';
  n := regexp_replace(d, 'conservar_ingreso_anulacion\s*=\s*TRUE', 'conservar_ingreso_anulacion = FALSE', 'g');
  IF n = d THEN RAISE EXCEPTION 'No se pudo corregir anular_venta'; END IF;
  EXECUTE n;
END
$mig$;

-- Corrección de datos: las dos ventas anuladas de Angel Blanco (2026-12-03).
SELECT set_config('app.allow_financial_annulment','true',true);
UPDATE public.ventas SET conservar_ingreso_anulacion = FALSE
WHERE id IN ('67c93510-0407-4959-8758-0dbcee5a3844','bed5048f-4815-4f8b-91e8-e1acec04ca93')
  AND estado_venta='ANULADA';
