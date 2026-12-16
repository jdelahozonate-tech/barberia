-- Traslados en los dos sentidos (Efectivo oficina -> Nequi y Nequi -> Efectivo oficina), solo en los negocios que lo tengan activo.
-- Dhbarber conserva la regla original: los traslados solo salen de Efectivo oficina y entran a Nequi.
alter table public.negocios add column if not exists traslados_dos_sentidos boolean not null default false;
update public.negocios set traslados_dos_sentidos = true where id = 'fe12118c-488b-4246-bf5c-e28070f71a77';

do $$
declare d text; a text := 'OR v_origen.tipo<>''EFECTIVO'' OR v_destino.tipo<>''NEQUI'' THEN';
begin
  d := pg_get_functiondef('public.trasladar_dinero_cuenta(uuid,uuid,numeric,text)'::regprocedure);
  if position(a in d)=0 then raise exception 'ancla no encontrada'; end if;
  d := replace(d, a, 'OR NOT ((v_origen.tipo=''EFECTIVO'' AND v_destino.tipo=''NEQUI'') OR (v_origen.tipo=''NEQUI'' AND v_destino.tipo=''EFECTIVO'' AND COALESCE((SELECT n.traslados_dos_sentidos FROM public.negocios n WHERE n.id=v_negocio),false))) THEN');
  execute d;
end $$;
