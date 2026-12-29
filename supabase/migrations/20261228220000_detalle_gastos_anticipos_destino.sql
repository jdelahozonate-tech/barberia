-- Interruptor por negocio: detalle de gastos en efectivo en Caja y botón "Ver anticipos" en Liquidaciones.
-- Solo Destino Barber (pedido del cliente). Dhbarber no cambia.
alter table public.negocios add column if not exists detalle_gastos_anticipos boolean not null default false;
update public.negocios set detalle_gastos_anticipos = true where id = 'fe12118c-488b-4246-bf5c-e28070f71a77';
