-- Add actor attribution column for weekly inspections
alter table public.weekly_inspections
  add column if not exists created_by jsonb;

comment on column public.weekly_inspections.created_by is 'Snapshot of {id, displayName, avatarUrl} for the user who performed/created this inspection';
