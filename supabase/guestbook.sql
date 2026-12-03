-- Run in your Supabase project's SQL Editor. Safe to re-run.
begin;
create table if not exists public.guestbook_entries (
  id bigint generated always as identity primary key,
  name text not null check (char_length(btrim(name)) between 1 and 30),
  message text not null check (char_length(btrim(message)) between 1 and 500),
  created_at timestamptz not null default now()
);

alter table public.guestbook_entries enable row level security;
revoke all on public.guestbook_entries from anon, authenticated;
grant select on public.guestbook_entries to anon, authenticated;
grant insert (name, message) on public.guestbook_entries to anon, authenticated;
grant usage on sequence public.guestbook_entries_id_seq to anon, authenticated;

drop policy if exists "Anyone can read guestbook" on public.guestbook_entries;
create policy "Anyone can read guestbook" on public.guestbook_entries
  for select to anon, authenticated using (true);
drop policy if exists "Anyone can sign guestbook" on public.guestbook_entries;
create policy "Anyone can sign guestbook" on public.guestbook_entries
  for insert to anon, authenticated with check (
    char_length(btrim(name)) between 1 and 30
    and char_length(btrim(message)) between 1 and 500
  );

do $$
begin
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime'
      and schemaname = 'public' and tablename = 'guestbook_entries'
  ) then
    alter publication supabase_realtime add table public.guestbook_entries;
  end if;
end $$;
commit;
