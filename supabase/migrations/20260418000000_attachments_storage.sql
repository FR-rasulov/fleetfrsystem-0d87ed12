-- Public bucket for fleet attachments (vehicles / companies / cases).
-- App has no auth — anon role needs full read/write on this bucket.
insert into storage.buckets (id, name, public)
values ('attachments', 'attachments', true)
on conflict (id) do nothing;

-- RLS policies on storage.objects scoped to this bucket
create policy "attachments anon read"
  on storage.objects for select
  using (bucket_id = 'attachments');

create policy "attachments anon insert"
  on storage.objects for insert
  with check (bucket_id = 'attachments');

create policy "attachments anon update"
  on storage.objects for update
  using (bucket_id = 'attachments');

create policy "attachments anon delete"
  on storage.objects for delete
  using (bucket_id = 'attachments');
