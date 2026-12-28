-- Suspender una barbería ahora sí bloquea: sin negocio efectivo (RLS) y con estado SUSPENDIDA en la suscripción.
CREATE OR REPLACE FUNCTION public.mi_negocio()
 RETURNS uuid LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $function$
  select p.negocio_id from perfiles p join negocios n on n.id = p.negocio_id
  where p.id = auth.uid() and p.estado = 'ACTIVO' and not coalesce(n.suspendido, false)
$function$;

CREATE OR REPLACE FUNCTION public.mi_suscripcion()
 RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $function$
    SELECT jsonb_build_object(
        'negocio', n.nombre,
        'plan', s.plan,
        'estado', CASE WHEN COALESCE(n.suspendido,false) THEN 'SUSPENDIDA' ELSE s.estado END,
        'vence_en', s.vence_en,
        'dias', (s.vence_en::date - (now() AT TIME ZONE COALESCE(n.zona_horaria,'America/Bogota'))::date),
        'contacto', null::text
    )
    FROM public.perfiles p
    JOIN public.negocios n ON n.id = p.negocio_id
    JOIN public.suscripciones s ON s.negocio_id = n.id
    WHERE p.id = auth.uid();
$function$;
