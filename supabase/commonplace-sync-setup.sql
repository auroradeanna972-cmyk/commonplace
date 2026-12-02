-- Commonplace sync: one private table. Paste all of this into Supabase → SQL Editor → New query, then Run.
-- Each row is one page, topic or the contents list. Only you can read or change your own rows.
-- Nothing is ever removed here: a deleted note is kept as a marker so the deletion reaches your other devices.

create table if not exists public.commonplace_items (
  user_id        uuid        not null default auth.uid() references auth.users (id) on delete cascade,
  id             text        not null,
  kind           text        not null,
  data           jsonb       not null,
  deleted        boolean     not null default false,
  client_updated bigint      not null,              -- the device's own time, for information only
  updated_at     timestamptz not null default now(),
  primary key (user_id, id)
);

create index if not exists commonplace_items_updated on public.commonplace_items (user_id, updated_at, id);

alter table public.commonplace_items enable row level security;

drop policy if exists "Read my notes" on public.commonplace_items;
drop policy if exists "Add my notes" on public.commonplace_items;
drop policy if exists "Change my notes" on public.commonplace_items;

create policy "Read my notes"   on public.commonplace_items for select to authenticated using (user_id = auth.uid());
create policy "Add my notes"    on public.commonplace_items for insert to authenticated with check (user_id = auth.uid());
create policy "Change my notes" on public.commonplace_items for update to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());

grant select, insert, update on public.commonplace_items to authenticated;

-- The server stamps every change with its own clock, so devices with slightly different clocks still agree.
create or replace function public.commonplace_stamp() returns trigger language plpgsql as $$
begin new.updated_at := clock_timestamp(); return new; end $$;
drop trigger if exists commonplace_stamp on public.commonplace_items;
create trigger commonplace_stamp before insert or update on public.commonplace_items
  for each row execute function public.commonplace_stamp();
