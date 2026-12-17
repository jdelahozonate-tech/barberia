-- Interruptor por negocio: en ventas con servicios el barbero es obligatorio (hoy solo Destino). Dhbarber no cambia.
alter table public.negocios add column if not exists barbero_obligatorio_servicios boolean not null default false;
update public.negocios set barbero_obligatorio_servicios = true where id = 'fe12118c-488b-4246-bf5c-e28070f71a77';
