-- Lets operators extend (or shorten) an event's form window at runtime without a redeploy.
-- Only applies when window_mode = 'auto'; 'open'/'closed' still take precedence.
alter table public.event_overrides add column if not exists closes_at timestamptz;
