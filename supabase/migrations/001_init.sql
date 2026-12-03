-- Certiform initial database schema
-- Access model: RLS enabled on all tables with NO policies;
-- only the Supabase service_role key (server-side) may read or write.

create table if not exists submissions (
  id uuid primary key default gen_random_uuid(),
  event_slug text not null,
  email text not null,
  full_name text not null,
  answers jsonb not null,
  ip_hash text,
  user_agent text,
  created_at timestamptz not null default now(),
  unique (event_slug, email)
);

create table if not exists certificates (
  code text primary key check (code ~ '^[A-Z2-9]{10}$'),
  submission_id uuid unique not null references submissions(id) on delete cascade,
  event_slug text not null,
  full_name text not null,
  issued_at timestamptz not null default now(),
  email_status text not null default 'pending' check (email_status in ('pending', 'sent', 'failed', 'skipped')),
  email_error text,
  email_sent_at timestamptz
);

create table if not exists members (
  email text primary key,
  full_name text not null,
  student_no text,
  phone text,
  units text[] not null default '{}',
  department text,
  year text,
  consent_at timestamptz not null,
  source_event text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Indexes
create index if not exists idx_submissions_event_slug on submissions (event_slug);
create index if not exists idx_certificates_event_slug on certificates (event_slug);

-- Row Level Security: enable with no policies so only service_role has access
alter table submissions enable row level security;
alter table certificates enable row level security;
alter table members enable row level security;

-- Defense in depth: revoke all privileges from public-facing Supabase roles
revoke all on table submissions from anon, authenticated;
revoke all on table certificates from anon, authenticated;
revoke all on table members from anon, authenticated;
