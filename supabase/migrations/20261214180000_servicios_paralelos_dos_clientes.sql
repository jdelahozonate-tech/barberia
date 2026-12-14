-- Servicios con tiempo de espera (tinte, etc.): el barbero puede atender a un segundo cliente mientras tanto (máximo 2).
alter table public.servicios add column if not exists permite_paralelo boolean not null default false;
update public.servicios set permite_paralelo=true
 where negocio_id='fe12118c-488b-4246-bf5c-e28070f71a77' and nombre in ('Platinado','Rayitos','Corte + Tintura Negro');
drop index if exists public.atenciones_una_en_curso_idx;
do $$
declare d text; a text;
begin
  d := pg_get_functiondef('public.iniciar_atencion'::regproc);
  a := 'if exists (select 1 from atenciones where barbero_id = p_barbero and estado = ''EN_ATENCION'') then raise exception ''Este barbero ya está atendiendo a otro cliente''; end if;';
  if position(a in d)=0 then raise exception 'ancla no encontrada'; end if;
  d := replace(d,a,'perform 1 from barberos where id = p_barbero for update;
  if exists (select 1 from atenciones a2 left join servicios s2 on s2.id = a2.servicio_id where a2.barbero_id = p_barbero and a2.estado = ''EN_ATENCION'' and not coalesce(s2.permite_paralelo,false))
     or (select count(*) from atenciones where barbero_id = p_barbero and estado = ''EN_ATENCION'') >= 2 then
    raise exception ''Este barbero ya está atendiendo a otro cliente'';
  end if;');
  execute d;
end $$;
