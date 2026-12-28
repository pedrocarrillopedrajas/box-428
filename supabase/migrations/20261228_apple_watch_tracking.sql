-- BOX 4.28 · Seguimiento Apple Watch
-- Ejecutar una sola vez en Supabase > SQL Editor.
create table if not exists public.apple_watch_datos (
 id uuid primary key default gen_random_uuid(),
 entrenamiento_id bigint not null unique references public.entrenamientos(id) on delete cascade,
 usuaria_id uuid not null references auth.users(id) on delete cascade,
 fc_media integer,
 fc_maxima integer,
 calorias_activas integer,
 calorias_totales integer,
 duracion_min numeric(7,2),
 zonas text,
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now()
);
create table if not exists public.apple_watch_fotos (
 id uuid primary key default gen_random_uuid(),
 entrenamiento_id bigint not null references public.entrenamientos(id) on delete cascade,
 usuaria_id uuid not null references auth.users(id) on delete cascade,
 storage_path text not null unique,
 created_at timestamptz not null default now()
);
alter table public.apple_watch_datos enable row level security;
alter table public.apple_watch_fotos enable row level security;
drop policy if exists "apple_watch_datos_select_own" on public.apple_watch_datos;
create policy "apple_watch_datos_select_own" on public.apple_watch_datos for select to authenticated using (usuaria_id = auth.uid());
drop policy if exists "apple_watch_datos_insert_own" on public.apple_watch_datos;
create policy "apple_watch_datos_insert_own" on public.apple_watch_datos for insert to authenticated with check (usuaria_id = auth.uid() and exists(select 1 from public.entrenamientos e where e.id=entrenamiento_id and e.usuaria_id=auth.uid()));
drop policy if exists "apple_watch_datos_update_own" on public.apple_watch_datos;
create policy "apple_watch_datos_update_own" on public.apple_watch_datos for update to authenticated using (usuaria_id = auth.uid()) with check (usuaria_id = auth.uid());
drop policy if exists "apple_watch_fotos_select_own" on public.apple_watch_fotos;
create policy "apple_watch_fotos_select_own" on public.apple_watch_fotos for select to authenticated using (usuaria_id = auth.uid());
drop policy if exists "apple_watch_fotos_insert_own" on public.apple_watch_fotos;
create policy "apple_watch_fotos_insert_own" on public.apple_watch_fotos for insert to authenticated with check (usuaria_id = auth.uid() and exists(select 1 from public.entrenamientos e where e.id=entrenamiento_id and e.usuaria_id=auth.uid()));
drop policy if exists "apple_watch_fotos_delete_own" on public.apple_watch_fotos;
create policy "apple_watch_fotos_delete_own" on public.apple_watch_fotos for delete to authenticated using (usuaria_id = auth.uid());
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values ('apple-watch','apple-watch',false,10485760,array['image/jpeg','image/png','image/webp','image/heic','image/heif'])
on conflict (id) do update set public=false,file_size_limit=10485760,allowed_mime_types=excluded.allowed_mime_types;
drop policy if exists "apple_watch_storage_select_own" on storage.objects;
create policy "apple_watch_storage_select_own" on storage.objects for select to authenticated using (bucket_id='apple-watch' and (storage.foldername(name))[1]=auth.uid()::text);
drop policy if exists "apple_watch_storage_insert_own" on storage.objects;
create policy "apple_watch_storage_insert_own" on storage.objects for insert to authenticated with check (bucket_id='apple-watch' and (storage.foldername(name))[1]=auth.uid()::text);
drop policy if exists "apple_watch_storage_delete_own" on storage.objects;
create policy "apple_watch_storage_delete_own" on storage.objects for delete to authenticated using (bucket_id='apple-watch' and (storage.foldername(name))[1]=auth.uid()::text);
