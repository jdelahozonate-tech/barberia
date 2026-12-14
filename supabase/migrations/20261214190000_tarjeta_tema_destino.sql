alter table public.negocios add column if not exists tarjeta_tema text;
update public.negocios set tarjeta_tema = 'destino' where id = 'fe12118c-488b-4246-bf5c-e28070f71a77';
