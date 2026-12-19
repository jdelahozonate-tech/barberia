-- Destino Barber: (1) su cuenta digital se llama "Bolt" (datáfono) en vez de Nequi; (2) puede editar y anular gastos.
-- Aditivo: Dhbarber y demás negocios quedan igual (nombre 'Nequi', sin edición de gastos).
alter table public.negocios add column if not exists nombre_cuenta_digital text not null default 'Nequi';
alter table public.negocios add column if not exists gastos_editables boolean not null default false;
alter table public.gastos add column if not exists anulado_por uuid references public.perfiles(id);
alter table public.gastos add column if not exists anulado_en timestamptz;
alter table public.gastos add column if not exists motivo_anulacion text;
update public.negocios set nombre_cuenta_digital='Bolt', gastos_editables=true where id='fe12118c-488b-4246-bf5c-e28070f71a77';
update public.cuentas set nombre='Bolt', detalle='Bolt (datáfono) de Destino Barber'
 where negocio_id='fe12118c-488b-4246-bf5c-e28070f71a77' and tipo='NEQUI';
