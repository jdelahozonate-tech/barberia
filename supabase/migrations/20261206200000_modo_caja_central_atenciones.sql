-- Modo "caja central" (por barbería) + atenciones / turnos.
-- Aditivo: con modo_caja_central = false (por defecto) nada cambia para el negocio.

alter table public.negocios
  add column if not exists modo_caja_central boolean not null default false;

update public.negocios
   set modo_caja_central = true
 where slug = 'destino-barber';

create table if not exists public.atenciones (
  id uuid primary key default gen_random_uuid(),
  negocio_id uuid not null references public.negocios(id),
  barbero_id uuid not null references public.barberos(id),
  cliente_id uuid references public.clientes(id),
  cliente_nombre text,
  servicio_id uuid references public.servicios(id),
  estado text not null default 'EN_ATENCION'
    check (estado in ('EN_ATENCION','REALIZADO','COBRADO','CANCELADO')),
  inicio timestamptz not null default now(),
  fin_estimado timestamptz,
  terminado_en timestamptz,
  venta_id uuid references public.ventas(id),
  creado_por uuid default auth.uid(),
  creado_en timestamptz not null default now()
);

create index if not exists atenciones_negocio_estado_idx on public.atenciones (negocio_id, estado, inicio desc);
create index if not exists atenciones_barbero_estado_idx on public.atenciones (barbero_id, estado);
-- Un barbero no puede tener dos atenciones en curso a la vez.
create unique index if not exists atenciones_una_en_curso_idx on public.atenciones (barbero_id) where estado = 'EN_ATENCION';

alter table public.atenciones enable row level security;

drop policy if exists atenciones_admin_select on public.atenciones;
create policy atenciones_admin_select on public.atenciones for select to authenticated
  using (negocio_id = public.mi_negocio() and public.mi_rol() = any (array['ADMINISTRADOR','SUPERVISOR']));

drop policy if exists atenciones_barbero_select on public.atenciones;
create policy atenciones_barbero_select on public.atenciones for select to authenticated
  using (
    negocio_id = public.mi_negocio()
    and public.mi_rol() = 'BARBERO'
    and barbero_id = (select p.barbero_id from public.perfiles p where p.id = auth.uid() and p.negocio_id = public.mi_negocio())
  );

revoke all on public.atenciones from anon;
revoke insert, update, delete on public.atenciones from authenticated;
grant select on public.atenciones to authenticated;

-- ---------------------------------------------------------------- RPCs
create or replace function public.iniciar_atencion(
  p_barbero uuid, p_servicio uuid, p_cliente uuid default null, p_cliente_nombre text default null
) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  v_neg uuid := public.mi_negocio();
  v_dur int; v_nombre text; v_id uuid;
begin
  if public.mi_rol() is null or public.mi_rol() not in ('ADMINISTRADOR','SUPERVISOR') then
    raise exception 'Solo administración puede asignar atenciones';
  end if;
  if not exists (select 1 from barberos where id = p_barbero and negocio_id = v_neg and estado = 'ACTIVO') then
    raise exception 'Barbero no válido';
  end if;
  select coalesce(duracion_minutos, 30) into v_dur from servicios where id = p_servicio and negocio_id = v_neg;
  if not found then raise exception 'Servicio no válido'; end if;
  if exists (select 1 from atenciones where barbero_id = p_barbero and estado = 'EN_ATENCION') then
    raise exception 'Este barbero ya está atendiendo a otro cliente';
  end if;
  if exists (select 1 from ausencias_barbero where barbero_id = p_barbero and desde <= now() and hasta > now()) then
    raise exception 'Este barbero está en descanso';
  end if;
  v_nombre := nullif(trim(coalesce(p_cliente_nombre, '')), '');
  if p_cliente is not null then
    select nombre into v_nombre from clientes where id = p_cliente and negocio_id = v_neg;
    if not found then raise exception 'Cliente no válido'; end if;
  end if;
  insert into atenciones (negocio_id, barbero_id, cliente_id, cliente_nombre, servicio_id, fin_estimado)
  values (v_neg, p_barbero, p_cliente, v_nombre, p_servicio, now() + make_interval(mins => v_dur))
  returning id into v_id;
  return v_id;
end $$;

create or replace function public.terminar_atencion(p_id uuid) returns void
language plpgsql security definer set search_path = public as $$
declare a atenciones%rowtype; v_barbero uuid;
begin
  select * into a from atenciones where id = p_id and negocio_id = public.mi_negocio() for update;
  if not found then raise exception 'Atención no encontrada'; end if;
  if public.mi_rol() = 'BARBERO' then
    select barbero_id into v_barbero from perfiles where id = auth.uid();
    if v_barbero is distinct from a.barbero_id then raise exception 'Esta atención no es tuya'; end if;
  elsif public.mi_rol() is null or public.mi_rol() not in ('ADMINISTRADOR','SUPERVISOR') then
    raise exception 'Sin permisos';
  end if;
  if a.estado <> 'EN_ATENCION' then raise exception 'La atención ya no está en curso'; end if;
  update atenciones set estado = 'REALIZADO', terminado_en = now() where id = p_id;
end $$;

create or replace function public.cancelar_atencion(p_id uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  if public.mi_rol() is null or public.mi_rol() not in ('ADMINISTRADOR','SUPERVISOR') then
    raise exception 'Solo administración puede cancelar atenciones';
  end if;
  update atenciones set estado = 'CANCELADO', terminado_en = coalesce(terminado_en, now())
   where id = p_id and negocio_id = public.mi_negocio() and estado in ('EN_ATENCION','REALIZADO');
  if not found then raise exception 'La atención no se puede cancelar'; end if;
end $$;

create or replace function public.marcar_atencion_cobrada(p_atencion uuid, p_venta uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  if public.mi_rol() is null or public.mi_rol() not in ('ADMINISTRADOR','SUPERVISOR') then
    raise exception 'Sin permisos';
  end if;
  if not exists (select 1 from ventas where id = p_venta and negocio_id = public.mi_negocio()) then
    raise exception 'Venta no válida';
  end if;
  update atenciones set estado = 'COBRADO', venta_id = p_venta, terminado_en = coalesce(terminado_en, now())
   where id = p_atencion and negocio_id = public.mi_negocio() and estado in ('EN_ATENCION','REALIZADO');
  if not found then raise exception 'La atención ya no está pendiente de cobro'; end if;
end $$;

revoke all on function public.iniciar_atencion(uuid,uuid,uuid,text) from public, anon;
revoke all on function public.terminar_atencion(uuid) from public, anon;
revoke all on function public.cancelar_atencion(uuid) from public, anon;
revoke all on function public.marcar_atencion_cobrada(uuid,uuid) from public, anon;
grant execute on function public.iniciar_atencion(uuid,uuid,uuid,text) to authenticated;
grant execute on function public.terminar_atencion(uuid) to authenticated;
grant execute on function public.cancelar_atencion(uuid) to authenticated;
grant execute on function public.marcar_atencion_cobrada(uuid,uuid) to authenticated;

-- ------------------------------------------- Barbero no crea ventas ni citas
-- Solo en barberías con modo_caja_central = true; el resto no cambia.
create or replace function public.bloquear_barbero_modo_caja() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if public.mi_rol() = 'BARBERO'
     and exists (select 1 from negocios where id = new.negocio_id and modo_caja_central) then
    raise exception 'En esta barbería el cobro y la agenda los maneja caja. Confirma el servicio realizado.';
  end if;
  return new;
end $$;

drop trigger if exists trg_bloquear_barbero_modo_caja_ventas on public.ventas;
create trigger trg_bloquear_barbero_modo_caja_ventas before insert on public.ventas
  for each row execute function public.bloquear_barbero_modo_caja();

drop trigger if exists trg_bloquear_barbero_modo_caja_citas on public.citas;
create trigger trg_bloquear_barbero_modo_caja_citas before insert on public.citas
  for each row execute function public.bloquear_barbero_modo_caja();

revoke all on function public.bloquear_barbero_modo_caja() from public, anon, authenticated;
