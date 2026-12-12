-- En barberías con caja central el barbero SÍ puede crear citas (su agenda); sigue sin poder crear ventas.
create or replace function public.bloquear_barbero_modo_caja() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if TG_TABLE_NAME = 'ventas'
     and public.mi_rol() = 'BARBERO'
     and exists (select 1 from negocios where id = new.negocio_id and modo_caja_central) then
    raise exception 'En esta barbería el cobro lo maneja caja. Confirma el servicio realizado.';
  end if;
  return new;
end $$;
