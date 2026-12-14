-- Enlace personal de reservas por barbero: la cita queda solo con ese barbero y cuenta como reserva suya.
-- La función reservar_cita_publica ya valida que el barbero sea de la barbería, esté activo y acepte citas.
create or replace function public.reservar_cita_publica_barbero(
  p_slug text, p_nombre text, p_telefono text, p_barbero uuid, p_servicio uuid, p_inicio timestamptz)
returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
begin
  perform set_config('app.reserva_enlace_barbero', '1', true);
  return public.reservar_cita_publica(p_slug, p_nombre, p_telefono, p_barbero, p_servicio, p_inicio);
end $$;
revoke all on function public.reservar_cita_publica_barbero(text,text,text,uuid,uuid,timestamptz) from public;
grant execute on function public.reservar_cita_publica_barbero(text,text,text,uuid,uuid,timestamptz) to anon, authenticated;

create or replace function public.marcar_reserva_cita_barbero() returns trigger
language plpgsql security definer set search_path=public as $$
begin
  new.reserva_barbero := false;
  if exists(select 1 from negocios n where n.id=new.negocio_id and n.reserva_barbero_valor>0) then
    if auth.uid() is not null
       and exists(select 1 from perfiles p where p.id=auth.uid() and p.barbero_id is not null and p.barbero_id=new.barbero_id) then
      new.reserva_barbero := true;
    elsif new.origen='PUBLICA' and coalesce(current_setting('app.reserva_enlace_barbero', true),'')='1' then
      new.reserva_barbero := true;
    end if;
  end if;
  return new;
end $$;
