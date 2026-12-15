-- Las citas reservadas por el enlace personal de un barbero llegan PENDIENTES; el barbero las confirma o las rechaza.
-- (Las reservas por el enlace general no cambian: siguen entrando como hasta ahora.)
create or replace function public.cita_enlace_barbero_pendiente() returns trigger
language plpgsql security definer set search_path=public as $$
begin
  if new.origen='PUBLICA' and coalesce(current_setting('app.reserva_enlace_barbero', true),'')='1' then
    new.estado := 'PENDIENTE';
  end if;
  return new;
end $$;
drop trigger if exists trg_cita_enlace_barbero_pendiente on public.citas;
create trigger trg_cita_enlace_barbero_pendiente before insert on public.citas
  for each row execute function public.cita_enlace_barbero_pendiente();

-- El barbero, sobre sus propias citas, puede: marcar ATENDIDA, confirmar una PENDIENTE y cancelar (rechazar) una PENDIENTE o CONFIRMADA.
create or replace function public.proteger_cita_barbero() returns trigger
language plpgsql set search_path to 'public','pg_temp' as $$
begin
  if public.mi_rol() = 'BARBERO' then
    if old.barbero_id is distinct from (select p.barbero_id from public.perfiles p where p.id = auth.uid() and p.negocio_id = public.mi_negocio()) then
      raise exception 'Solo puedes modificar tus propias citas.';
    end if;
    if new.negocio_id is distinct from old.negocio_id
      or new.cliente_id is distinct from old.cliente_id
      or new.barbero_id is distinct from old.barbero_id
      or new.servicio_id is distinct from old.servicio_id
      or new.inicio is distinct from old.inicio
      or new.fin is distinct from old.fin
      or new.origen is distinct from old.origen
      or new.creado_por is distinct from old.creado_por
      or new.token is distinct from old.token
      or new.creado_en is distinct from old.creado_en then
      raise exception 'Como barbero solo puedes confirmar, rechazar o marcar tu cita como atendida.';
    end if;
    if new.estado = 'ATENDIDA' then
      if new.observaciones is distinct from old.observaciones then raise exception 'Como barbero solo puedes confirmar, rechazar o marcar tu cita como atendida.'; end if;
    elsif new.estado = 'CONFIRMADA' and old.estado = 'PENDIENTE' then
      if new.observaciones is distinct from old.observaciones then raise exception 'Como barbero solo puedes confirmar, rechazar o marcar tu cita como atendida.'; end if;
    elsif new.estado = 'CANCELADA' and old.estado in ('PENDIENTE','CONFIRMADA') then
      null; -- al rechazar se anota el motivo en observaciones
    else
      raise exception 'Como barbero solo puedes confirmar, rechazar o marcar tu cita como atendida.';
    end if;
  end if;
  return new;
end $$;

-- La política de UPDATE del barbero también permitía solo ATENDIDA; el trigger de arriba controla qué transiciones son válidas.
drop policy if exists citas_barbero_update on public.citas;
create policy citas_barbero_update on public.citas for update to authenticated
  using (negocio_id = public.mi_negocio() and public.mi_rol() = 'BARBERO'
    and barbero_id = (select p.barbero_id from public.perfiles p where p.id = auth.uid() and p.negocio_id = public.mi_negocio()))
  with check (negocio_id = public.mi_negocio() and public.mi_rol() = 'BARBERO'
    and barbero_id = (select p.barbero_id from public.perfiles p where p.id = auth.uid() and p.negocio_id = public.mi_negocio())
    and estado in ('ATENDIDA','CONFIRMADA','CANCELADA'));
