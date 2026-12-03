-- Runtime emergency overrides per event slug.
-- Absence of a row means all defaults (auto window, no gates disabled).
-- Access model: RLS enabled with NO policies; only service_role may read or write.

create table public.event_overrides (
  slug text primary key,
  window_mode text not null default 'auto' check (window_mode in ('auto','open','closed')),
  disable_qr boolean not null default false,          -- form reachable without scanning the rotating QR
  disable_verbal_code boolean not null default false,
  disable_turnstile boolean not null default false,
  note text,
  updated_at timestamptz not null default now()
);

alter table public.event_overrides enable row level security;

revoke all on table public.event_overrides from anon, authenticated;
grant select, insert, update, delete on table public.event_overrides to service_role;
