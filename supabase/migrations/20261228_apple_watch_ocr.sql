-- BOX 4.28 · Estado del análisis automático de capturas Apple Watch
alter table public.apple_watch_fotos
  add column if not exists analisis_estado text not null default 'pendiente'
    check (analisis_estado in ('pendiente','procesando','completado','error')),
  add column if not exists analisis_resultado jsonb,
  add column if not exists analisis_error text;
