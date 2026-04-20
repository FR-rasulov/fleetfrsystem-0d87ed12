-- Ensure attachments bucket is public
update storage.buckets set public = true where id = 'attachments';

-- Drop any existing policies on storage.objects for attachments bucket to avoid conflicts
do $$
declare pol record;
begin
  for pol in select policyname from pg_policies where schemaname='storage' and tablename='objects' loop
    execute format('drop policy if exists %I on storage.objects', pol.policyname);
  end loop;
end $$;

-- Public access policies (single-tenant, no auth)
create policy "Public read attachments"
on storage.objects for select
using (bucket_id = 'attachments');

create policy "Public upload attachments"
on storage.objects for insert
with check (bucket_id = 'attachments');

create policy "Public update attachments"
on storage.objects for update
using (bucket_id = 'attachments');

create policy "Public delete attachments"
on storage.objects for delete
using (bucket_id = 'attachments');