-- Destino Barber: formulario de venta guiado para créditos (textos de ayuda y fiado automático al escribir un abono).
-- Interruptor por barbería; Dhbarber no cambia.
alter table public.negocios add column if not exists venta_credito_guiado boolean not null default false;
update public.negocios set venta_credito_guiado=true where id='fe12118c-488b-4246-bf5c-e28070f71a77';
