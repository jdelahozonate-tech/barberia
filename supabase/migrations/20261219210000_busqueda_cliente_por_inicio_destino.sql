-- Destino Barber: al buscar clientes, las letras escritas filtran por inicio del nombre ("jo" -> José, Jorge...). Dhbarber no cambia.
alter table public.negocios add column if not exists busqueda_cliente_inicial boolean not null default false;
update public.negocios set busqueda_cliente_inicial = true where id = 'fe12118c-488b-4246-bf5c-e28070f71a77';
