-- cumple_promocion: null = promoción por defecto (Dhbarber no cambia); '' = solo felicitar; otro texto = esa promoción.
alter table public.negocios add column if not exists cumple_promocion text;
update public.negocios set logo_url='logo-destino-barber.png', cumple_promocion=''
 where id='fe12118c-488b-4246-bf5c-e28070f71a77';
