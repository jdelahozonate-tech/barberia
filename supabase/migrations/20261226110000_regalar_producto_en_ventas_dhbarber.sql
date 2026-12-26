-- Dhbarber: botón "Regalar producto" en Ventas (registra un obsequio con registrar_obsequio, sin crear venta).
alter table public.negocios add column if not exists regalar_producto_en_ventas boolean not null default false;
update public.negocios set regalar_producto_en_ventas=true where id='8bc917cd-8c50-49b0-a56d-eca06747d29d';
