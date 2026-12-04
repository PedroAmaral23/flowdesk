begin;

create table public.projects (
  id uuid primary key default pg_catalog.gen_random_uuid(),
  owner_id uuid not null default auth.uid(),
  title text not null,
  short_label text,
  area text not null,
  status text not null default 'planned',
  priority text not null default 'medium',
  baseline smallint not null default 0,
  icon text not null default 'folder',
  color text not null default 'fern',
  created_at timestamptz not null default current_timestamp,
  updated_at timestamptz not null default current_timestamp,

  constraint projects_owner_fk foreign key (owner_id)
    references auth.users (id) on delete restrict,
  constraint projects_owner_id_id_key unique (owner_id, id),
  constraint projects_title_check check (title ~ '[^[:space:]]' and char_length(title) <= 100),
  constraint projects_short_label_check check (
    short_label is null or (short_label ~ '[^[:space:]]' and char_length(short_label) <= 30)
  ),
  constraint projects_area_check check (area ~ '[^[:space:]]' and char_length(area) <= 100),
  constraint projects_status_check check (status in ('active', 'planned', 'done')),
  constraint projects_priority_check check (priority in ('high', 'medium', 'low')),
  constraint projects_baseline_check check (baseline between 0 and 100),
  constraint projects_icon_check check (icon in ('window', 'phone', 'megaphone', 'layers', 'folder')),
  constraint projects_color_check check (color in ('fern', 'violet', 'peach', 'blue', 'sand'))
);

create table public.tasks (
  id uuid primary key default pg_catalog.gen_random_uuid(),
  owner_id uuid not null default auth.uid(),
  project_id uuid not null,
  title text not null,
  description text not null default '',
  status text not null default 'pending',
  priority text not null default 'medium',
  due_date date,
  previous_status text,
  created_at timestamptz not null default current_timestamp,
  updated_at timestamptz not null default current_timestamp,

  constraint tasks_owner_fk foreign key (owner_id)
    references auth.users (id) on delete restrict,
  constraint tasks_project_owner_fk foreign key (owner_id, project_id)
    references public.projects (owner_id, id) on delete restrict,
  constraint tasks_title_check check (title ~ '[^[:space:]]' and char_length(title) <= 100),
  constraint tasks_description_check check (char_length(description) <= 400),
  constraint tasks_status_check check (status in ('pending', 'active', 'done')),
  constraint tasks_priority_check check (priority in ('high', 'medium', 'low')),
  constraint tasks_previous_status_check check (
    previous_status is null or (status = 'done' and previous_status in ('pending', 'active'))
  )
);

create index tasks_owner_id_project_id_idx on public.tasks (owner_id, project_id);

create schema flowdesk_private;
revoke all privileges on schema flowdesk_private from public, anon, authenticated, service_role;

create function flowdesk_private.set_updated_at()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
begin
  new.updated_at := pg_catalog.statement_timestamp();
  return new;
end;
$$;

revoke all privileges on function flowdesk_private.set_updated_at()
  from public, anon, authenticated, service_role;

create trigger projects_set_updated_at
before update on public.projects
for each row execute function flowdesk_private.set_updated_at();

create trigger tasks_set_updated_at
before update on public.tasks
for each row execute function flowdesk_private.set_updated_at();

alter table public.projects enable row level security;
alter table public.tasks enable row level security;

create policy projects_select_own on public.projects
  for select to authenticated using (owner_id = (select auth.uid()));
create policy projects_insert_own on public.projects
  for insert to authenticated with check (owner_id = (select auth.uid()));
create policy projects_update_own on public.projects
  for update to authenticated
  using (owner_id = (select auth.uid()))
  with check (owner_id = (select auth.uid()));
create policy projects_delete_own on public.projects
  for delete to authenticated using (owner_id = (select auth.uid()));

create policy tasks_select_own on public.tasks
  for select to authenticated using (owner_id = (select auth.uid()));
create policy tasks_insert_own on public.tasks
  for insert to authenticated with check (owner_id = (select auth.uid()));
create policy tasks_update_own on public.tasks
  for update to authenticated
  using (owner_id = (select auth.uid()))
  with check (owner_id = (select auth.uid()));
create policy tasks_delete_own on public.tasks
  for delete to authenticated using (owner_id = (select auth.uid()));

-- Reset Supabase default table grants before allowing explicit client operations.
revoke all privileges on table public.projects, public.tasks
  from public, anon, authenticated, service_role;
grant select, delete on table public.projects, public.tasks to authenticated;

-- Column grants keep identity and audit fields outside client writes.
grant insert (title, short_label, area, status, priority, baseline, icon, color),
      update (title, short_label, area, status, priority, baseline, icon, color)
  on table public.projects to authenticated;

grant insert (project_id, title, description, status, priority, due_date, previous_status),
      update (project_id, title, description, status, priority, due_date, previous_status)
  on table public.tasks to authenticated;

commit;
