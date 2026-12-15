-- El enlace personal por barbero (y que el barbero confirme sus citas) queda activo solo en los negocios que lo tengan encendido.
-- Dhbarber conserva exactamente su comportamiento anterior.
alter table public.negocios add column if not exists enlace_barbero_activo boolean not null default false;
update public.negocios set enlace_barbero_activo = true where id = 'fe12118c-488b-4246-bf5c-e28070f71a77';

create or replace function public.reservar_cita_publica_barbero(
  p_slug text, p_nombre text, p_telefono text, p_barbero uuid, p_servicio uuid, p_inicio timestamptz)
returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if not exists(select 1 from negocios n where n.slug = lower(trim(p_slug)) and n.enlace_barbero_activo) then
    raise exception 'Este enlace no está disponible';
  end if;
  perform set_config('app.reserva_enlace_barbero', '1', true);
  return public.reservar_cita_publica(p_slug, p_nombre, p_telefono, p_barbero, p_servicio, p_inicio);
end $$;

-- Trigger del barbero: con el enlace apagado se aplica la regla original (solo marcar ATENDIDA).
create or replace function public.proteger_cita_barbero() returns trigger
language plpgsql set search_path to 'public','pg_temp' as $$
declare v_activo boolean;
begin
  if public.mi_rol() = 'BARBERO' then
    if old.barbero_id is distinct from (select p.barbero_id from public.perfiles p where p.id = auth.uid() and p.negocio_id = public.mi_negocio()) then
      raise exception 'Solo puedes modificar tus propias citas.';
    end if;
    select coalesce(n.enlace_barbero_activo,false) into v_activo from public.negocios n where n.id = old.negocio_id;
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
      if new.observaciones is distinct from old.observaciones then raise exception 'Como barbero solo puedes marcar tu cita como atendida.'; end if;
    elsif v_activo and new.estado = 'CONFIRMADA' and old.estado = 'PENDIENTE' then
      if new.observaciones is distinct from old.observaciones then raise exception 'Como barbero solo puedes confirmar, rechazar o marcar tu cita como atendida.'; end if;
    elsif v_activo and new.estado = 'CANCELADA' and old.estado in ('PENDIENTE','CONFIRMADA') then
      null;
    else
      raise exception 'Como barbero solo puedes marcar tu cita como atendida.';
    end if;
  end if;
  return new;
end $$;

drop policy if exists citas_barbero_update on public.citas;
create policy citas_barbero_update on public.citas for update to authenticated
  using (negocio_id = public.mi_negocio() and public.mi_rol() = 'BARBERO'
    and barbero_id = (select p.barbero_id from public.perfiles p where p.id = auth.uid() and p.negocio_id = public.mi_negocio()))
  with check (negocio_id = public.mi_negocio() and public.mi_rol() = 'BARBERO'
    and barbero_id = (select p.barbero_id from public.perfiles p where p.id = auth.uid() and p.negocio_id = public.mi_negocio())
    and (estado = 'ATENDIDA'
      or (estado in ('CONFIRMADA','CANCELADA') and exists(select 1 from public.negocios n where n.id = public.mi_negocio() and n.enlace_barbero_activo))));

-- El catálogo público solo informa la reserva y el enlace personal en los negocios que lo tienen encendido.
do $$
declare d text; a text := '''reserva_barbero_valor'', n.reserva_barbero_valor)';
begin
  d := pg_get_functiondef('public.catalogo_publico(text)'::regprocedure);
  if position(a in d)=0 then raise exception 'ancla no encontrada'; end if;
  d := replace(d, a, '''reserva_barbero_valor'', case when n.enlace_barbero_activo then n.reserva_barbero_valor end, ''enlace_barbero_activo'', n.enlace_barbero_activo)');
  execute d;
end $$;
