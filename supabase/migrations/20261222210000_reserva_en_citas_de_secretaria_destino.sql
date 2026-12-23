-- Destino Barber: toda cita que la secretaria/administración agenda a mano ya trae la reserva pagada,
-- así que queda marcada con reserva (se cobra $2.000 y el barbero recibe su comisión de reserva al atenderla).
-- Interruptor por negocio; Dhbarber y demás quedan igual.
alter table public.negocios add column if not exists reserva_agenda_manual boolean not null default false;
update public.negocios set reserva_agenda_manual = true where id = 'fe12118c-488b-4246-bf5c-e28070f71a77';

create or replace function public.marcar_reserva_cita_barbero()
returns trigger language plpgsql security definer set search_path to 'public' as $function$
begin
  new.reserva_barbero := false;
  if exists(select 1 from negocios n where n.id=new.negocio_id and n.reserva_barbero_valor>0) then
    if auth.uid() is not null
       and exists(select 1 from perfiles p where p.id=auth.uid() and p.barbero_id is not null and p.barbero_id=new.barbero_id) then
      new.reserva_barbero := true;
    elsif new.origen='PUBLICA' and coalesce(current_setting('app.reserva_enlace_barbero', true),'')='1' then
      new.reserva_barbero := true;
    elsif new.origen='APP' and auth.uid() is not null and public.mi_rol() in ('ADMINISTRADOR','SUPERVISOR')
       and exists(select 1 from negocios n where n.id=new.negocio_id and n.reserva_agenda_manual) then
      new.reserva_barbero := true;
    end if;
  end if;
  return new;
end $function$;
