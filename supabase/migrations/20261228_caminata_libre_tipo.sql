-- BOX 4.28 · Añadir Caminata libre a los tipos permitidos
-- Conserva automáticamente todos los tipos que ya aceptaba la restricción actual.
do $$
declare
  v_definition text;
  v_expression text;
begin
  select pg_get_constraintdef(oid)
    into v_definition
  from pg_constraint
  where conrelid = 'public.entrenamientos'::regclass
    and conname = 'entrenamientos_tipo_check';

  if v_definition is null then
    raise exception 'No se encontró la restricción entrenamientos_tipo_check en public.entrenamientos';
  end if;

  -- Quita únicamente el envoltorio CHECK (...) y conserva la expresión original.
  v_expression := substring(v_definition from 8 for length(v_definition) - 8);

  execute 'alter table public.entrenamientos drop constraint entrenamientos_tipo_check';
  execute 'alter table public.entrenamientos add constraint entrenamientos_tipo_check check (('
          || v_expression || ') or (tipo = ''Caminata libre''))';
end $$;
