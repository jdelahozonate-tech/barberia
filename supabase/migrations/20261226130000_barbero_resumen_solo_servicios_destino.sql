-- Destino Barber: el resumen del barbero muestra solo servicios y reservas (los productos son de la empresa).
ALTER TABLE negocios ADD COLUMN IF NOT EXISTS barbero_resumen_solo_servicios boolean NOT NULL DEFAULT false;
UPDATE negocios SET barbero_resumen_solo_servicios = true WHERE id = 'fe12118c-488b-4246-bf5c-e28070f71a77';
