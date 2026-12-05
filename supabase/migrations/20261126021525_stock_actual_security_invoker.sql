-- Registro en el repositorio de una migración ya aplicada en la base.
alter view public.stock_actual set (security_invoker = true);
revoke all on public.stock_actual from anon;
