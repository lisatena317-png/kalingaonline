-- Optional nurse-review queue for KALINGA online results.
-- Run this in Supabase: SQL Editor -> New query -> paste -> Run.
-- Then set SUPABASE_URL and SUPABASE_SERVICE_KEY on the server (never in the website code).

create table if not exists public.kalinga_reviews (
  id           bigint generated always as identity primary key,
  created_at   timestamptz not null default now(),
  claim        text not null,              -- the claim text only; no name, IP or browser data
  verdict      text not null check (verdict in ('supported','partial','contradicted','insufficient')),
  confidence   text,
  explanation  text,
  sources      jsonb,                      -- [{url,title,quotes[]}] returned by the live search
  model        text,
  status       text not null default 'pending' check (status in ('pending','approved','corrected','rejected')),
  reviewer     text,                        -- nurse who reviewed it
  review_note  text,                        -- correction or reason
  reviewed_at  timestamptz
);

-- Lock the table: only the server (service key) can read or write it.
alter table public.kalinga_reviews enable row level security;

-- Nurses review entries in the Supabase Table Editor: set status, reviewer, review_note, reviewed_at.
-- Approved entries can then be added to the offline database (DB array in public/index.html).
