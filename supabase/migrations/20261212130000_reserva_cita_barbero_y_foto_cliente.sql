-- Reserva de cita agendada por el barbero: $2.000 al cliente, de los cuales $1.500 son comisión del barbero.
-- Solo aplica a negocios con reserva_barbero_valor > 0 (Destino Barber). Dhbarber no cambia.
alter table public.negocios add column if not exists reserva_barbero_valor numeric(12,2) not null default 0;
alter table public.negocios add column if not exists reserva_barbero_comision numeric(12,2) not null default 0;
alter table public.citas add column if not exists reserva_barbero boolean not null default false;

update public.negocios set reserva_barbero_valor=2000, reserva_barbero_comision=1500
 where id='fe12118c-488b-4246-bf5c-e28070f71a77';

insert into public.servicios(negocio_id,nombre,categoria,precio,duracion_minutos,estado)
select 'fe12118c-488b-4246-bf5c-e28070f71a77','Cita (reserva)','CITA',2000,1,'ACTIVO'
where not exists(select 1 from public.servicios where negocio_id='fe12118c-488b-4246-bf5c-e28070f71a77' and categoria='CITA');

-- Marca la cita con reserva cuando la crea el propio barbero (no se puede falsear desde el navegador).
create or replace function public.marcar_reserva_cita_barbero() returns trigger
language plpgsql security definer set search_path=public as $$
begin
  new.reserva_barbero := false;
  if auth.uid() is not null
     and exists(select 1 from perfiles p where p.id=auth.uid() and p.barbero_id is not null and p.barbero_id=new.barbero_id)
     and exists(select 1 from negocios n where n.id=new.negocio_id and n.reserva_barbero_valor>0) then
    new.reserva_barbero := true;
  end if;
  return new;
end $$;
drop trigger if exists trg_marcar_reserva_cita_barbero on public.citas;
create trigger trg_marcar_reserva_cita_barbero before insert on public.citas
  for each row execute function public.marcar_reserva_cita_barbero();

-- Comisión fija de la reserva en registrar_venta_transaccional y editar_venta.
do $$
declare d text; a text;
begin
  d := pg_get_functiondef('public.registrar_venta_transaccional'::regproc);
  a := 'v_comision := ROUND(v_base*v_porcentaje/100,2);';
  if position(a in d)=0 then raise exception 'ancla registrar no encontrada'; end if;
  d := replace(d,a,'v_comision := CASE WHEN v_servicio.categoria=''CITA'' AND COALESCE((SELECT n.reserva_barbero_comision FROM public.negocios n WHERE n.id=v_negocio),0)>0 THEN LEAST(v_linea,(SELECT n.reserva_barbero_comision FROM public.negocios n WHERE n.id=v_negocio)) ELSE ROUND(v_base*v_porcentaje/100,2) END;');
  execute d;

  d := pg_get_functiondef('public.editar_venta'::regproc);
  a := 'UPDATE public.ventas SET estado_venta=CASE';
  if position(a in d)=0 then raise exception 'ancla editar no encontrada'; end if;
  d := replace(d,a,'UPDATE public.detalle_ventas dv SET comision_generada=LEAST(dv.subtotal,(SELECT n.reserva_barbero_comision FROM public.negocios n WHERE n.id=v_negocio)) FROM public.servicios sv WHERE dv.venta_id=p_venta_id AND dv.negocio_id=v_negocio AND dv.servicio_id=sv.id AND sv.categoria=''CITA'' AND p_barbero_id IS NOT NULL AND COALESCE(v_modelo_pago,'''')<>''ALQUILER'' AND COALESCE((SELECT n.reserva_barbero_comision FROM public.negocios n WHERE n.id=v_negocio),0)>0;
  '||a);
  execute d;
end $$;

-- Foto del cliente desde la agenda del barbero.
drop policy if exists clientes_fotos_insertar_barbero on storage.objects;
create policy clientes_fotos_insertar_barbero on storage.objects for insert to authenticated
  with check (bucket_id='clientes' and (storage.foldername(name))[1]=(public.mi_negocio())::text and public.mi_rol()='BARBERO');

create or replace function public.poner_foto_cliente(p_cliente_id uuid, p_url text)
returns void language plpgsql security definer set search_path=public as $$
begin
  if public.mi_rol() not in ('ADMINISTRADOR','SUPERVISOR','BARBERO') then raise exception 'Sin permiso.'; end if;
  if p_url is null or p_url not like 'https://%' then raise exception 'Dirección de foto no válida.'; end if;
  if public.mi_rol()='BARBERO' and not exists(
     select 1 from clientes c where c.id=p_cliente_id and c.negocio_id=public.mi_negocio()
       and public.cliente_es_de_mi_barbero(c.id,c.barbero_preferido,c.creado_por_barbero)) then
    raise exception 'Este cliente no es tuyo.'; end if;
  update clientes set foto_url=p_url where id=p_cliente_id and negocio_id=public.mi_negocio();
end $$;
grant execute on function public.poner_foto_cliente(uuid,text) to authenticated;
