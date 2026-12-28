-- BOX 4.28 · Métricas de caminata Apple Watch
-- Ejecutar una sola vez en Supabase > SQL Editor.
alter table public.apple_watch_datos
 add column if not exists distancia_km numeric(8,3),
 add column if not exists ritmo_min_km numeric(7,3),
 add column if not exists pasos integer,
 add column if not exists desnivel_m numeric(8,2);
