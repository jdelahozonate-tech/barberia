-- Toda barbería nueva nace con su cuenta "Efectivo oficina" (sin ella no se puede abrir caja).
create or replace function public.crear_cuenta_efectivo_inicial() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if not exists (select 1 from cuentas where negocio_id = new.id and tipo = 'EFECTIVO') then
    insert into cuentas (negocio_id, nombre, detalle, tipo, estado, saldo_inicial)
    values (new.id, 'Efectivo oficina', 'Dinero en efectivo de la barbería', 'EFECTIVO', 'ACTIVO', 0);
  end if;
  return new;
end $$;
revoke all on function public.crear_cuenta_efectivo_inicial() from public, anon, authenticated;

drop trigger if exists trg_cuenta_efectivo_inicial on public.negocios;
create trigger trg_cuenta_efectivo_inicial after insert on public.negocios
  for each row execute function public.crear_cuenta_efectivo_inicial();

-- Destino Barber ya existía: se le agrega la misma cuenta.
insert into public.cuentas (negocio_id, nombre, detalle, tipo, estado, saldo_inicial)
select n.id, 'Efectivo oficina', 'Dinero en efectivo de la barbería', 'EFECTIVO', 'ACTIVO', 0
from public.negocios n
where n.slug = 'destino-barber'
  and not exists (select 1 from public.cuentas c where c.negocio_id = n.id and c.tipo = 'EFECTIVO');
