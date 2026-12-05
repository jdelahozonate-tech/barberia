-- Registro en el repositorio de una migración ya aplicada en la base.
revoke execute on function public.asignar_caja_venta() from public, anon, authenticated;
revoke execute on function public.nueva_suscripcion_prueba() from public, anon, authenticated;
