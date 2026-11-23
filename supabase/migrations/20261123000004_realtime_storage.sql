-- TABLEFLOW — Realtime y Storage

-- Realtime (postgres_changes respeta las políticas RLS de SELECT)
do $$
begin
  if not exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    create publication supabase_realtime;
  end if;
end $$;

alter publication supabase_realtime add table
  public.orders,
  public.service_requests,
  public.table_sessions,
  public.payments;

-- Storage: imágenes de carta y logotipos.
-- Lectura pública (la carta es pública por naturaleza); escritura solo para
-- OWNER y únicamente dentro de la carpeta de su restaurante: <restaurant_id>/...
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('restaurant-media', 'restaurant-media', true, 5242880,
        array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do update set
  public = excluded.public,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

create or replace function public.storage_restaurant_id(p_name text)
returns uuid
language plpgsql
immutable
set search_path = ''
as $$
begin
  return split_part(p_name, '/', 1)::uuid;
exception when others then
  return null;
end;
$$;

create policy "media_owner_insert" on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'restaurant-media'
    and public.has_restaurant_role(public.storage_restaurant_id(name), array['OWNER']::public.member_role[])
  );

create policy "media_owner_update" on storage.objects
  for update to authenticated
  using (
    bucket_id = 'restaurant-media'
    and public.has_restaurant_role(public.storage_restaurant_id(name), array['OWNER']::public.member_role[])
  )
  with check (
    bucket_id = 'restaurant-media'
    and public.has_restaurant_role(public.storage_restaurant_id(name), array['OWNER']::public.member_role[])
  );

create policy "media_owner_delete" on storage.objects
  for delete to authenticated
  using (
    bucket_id = 'restaurant-media'
    and public.has_restaurant_role(public.storage_restaurant_id(name), array['OWNER']::public.member_role[])
  );

-- Necesario para que el SDK pueda listar/consultar sus propios objetos
create policy "media_member_select" on storage.objects
  for select to authenticated
  using (
    bucket_id = 'restaurant-media'
    and public.is_restaurant_member(public.storage_restaurant_id(name))
  );
