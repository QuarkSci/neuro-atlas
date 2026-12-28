-- Quark Neuro AI: who may ask, how much a day, and what every answer cost.
-- Money is in millionths of a US dollar. No question or answer is stored.
-- Only the server function (service role) may read or call anything here.

create table public.ai_settings (
  one boolean primary key default true check (one),
  -- Off: nobody can ask (the quick way to stop spending).
  enabled boolean not null default true,
  -- On: only the addresses in ai_testers can ask.
  invite_only boolean not null default true,
  -- A reader's allowance per day, and what all readers together may spend per day.
  daily_free bigint not null default 120000 check (daily_free >= 0),
  daily_total bigint not null default 500000 check (daily_total >= 0)
);
insert into public.ai_settings default values;

create table public.ai_testers (
  email text primary key check (email = lower(trim(email)))
);

-- What a reader spent on a day of the Tashkent calendar.
create table public.ai_days (
  user_id uuid not null references auth.users on delete cascade,
  day date not null,
  spent bigint not null default 0,
  primary key (user_id, day)
);

-- The same for everyone together; it stays when an account is deleted.
create table public.ai_totals (
  day date primary key,
  spent bigint not null default 0
);

-- Questions being answered now, each with the part of the allowance held for it.
create table public.ai_questions (
  user_id uuid not null references auth.users on delete cascade,
  id uuid not null,
  model text not null,
  first_hold bigint not null,
  held bigint not null,
  rounds int not null default 1,
  ended boolean not null default false,
  touched timestamptz not null default now(),
  primary key (user_id, id)
);

-- One row per request to a model (a question that uses tools takes several): the measured cost.
create table public.ai_requests (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references auth.users on delete set null,
  question uuid not null,
  model text not null,
  reserve bigint not null,
  cost bigint,
  input int,
  cached int,
  output int,
  -- done | stopped | failed | lost (the server was cut off: the reserve is charged)
  how text,
  at timestamptz not null default now(),
  settled_at timestamptz
);
create index on public.ai_requests (user_id, question) where settled_at is null;
create index on public.ai_requests (at) where settled_at is null;

create function public.ai_today() returns date
language sql stable set search_path = '' as $$ select (now() at time zone 'Asia/Tashkent')::date $$;

create function public.ai_settle(p_request uuid, p_cost bigint, p_input int, p_cached int, p_output int, p_how text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  r public.ai_requests;
  c bigint := greatest(0, coalesce(p_cost, 0));
begin
  perform pg_advisory_xact_lock(7201);
  -- A second report of the same request changes nothing.
  update public.ai_requests set cost = c, input = p_input, cached = p_cached, output = p_output, how = p_how, settled_at = now()
    where id = p_request and settled_at is null returning * into r;
  if not found then return; end if;
  if r.user_id is not null then
    insert into public.ai_days as d values (r.user_id, public.ai_today(), c) on conflict (user_id, day) do update set spent = d.spent + c;
  end if;
  insert into public.ai_totals as t values (public.ai_today(), c) on conflict (day) do update set spent = t.spent + c;
  update public.ai_questions set held = greatest(0, held - c), touched = now() where user_id = r.user_id and id = r.question;
  delete from public.ai_questions where user_id = r.user_id and id = r.question and ended;
end $$;

-- A request nobody reported (the server was cut off) is charged its reserve; a question left open gives its hold back.
create function public.ai_sweep() returns void
language plpgsql security definer set search_path = '' as $$
declare r record;
begin
  for r in select id, reserve from public.ai_requests where settled_at is null and at < now() - interval '10 minutes' loop
    perform public.ai_settle(r.id, r.reserve, null, null, null, 'lost');
  end loop;
  delete from public.ai_questions where touched < now() - interval '10 minutes';
end $$;

create function public.ai_open(p_email text) returns text
language sql stable security definer set search_path = '' as $$
  select case
    when not s.enabled then 'off'
    when s.invite_only and not exists (select 1 from public.ai_testers t where t.email = lower(trim(p_email))) then 'closed'
  end from public.ai_settings s
$$;

create function public.ai_me(p_user uuid, p_email text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  s public.ai_settings;
  d date := public.ai_today();
  no text := public.ai_open(p_email);
begin
  if no is not null then return jsonb_build_object('error', no); end if;
  perform pg_advisory_xact_lock(7201);
  perform public.ai_sweep();
  select * into s from public.ai_settings;
  return jsonb_build_object(
    'limit', s.daily_free,
    'spent', least(s.daily_free, coalesce((select spent from public.ai_days where user_id = p_user and day = d), 0)),
    'held', coalesce((select sum(held) from public.ai_questions where user_id = p_user), 0),
    'resetAt', (extract(epoch from (d + 1)::timestamp at time zone 'Asia/Tashkent') * 1000)::bigint
  );
end $$;

-- Before every request to a model. The first one of a question holds its expected cost, so ten questions sent at once
-- cannot spend the same allowance ten times; the later ones may pass the limit by that much, so an answer is not cut in half.
create function public.ai_begin(p_user uuid, p_email text, p_question uuid, p_model text, p_reserve bigint) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  s public.ai_settings;
  q public.ai_questions;
  d date := public.ai_today();
  mine bigint;
  mine_held bigint;
  everyone bigint;
  req uuid;
  no text := public.ai_open(p_email);
begin
  if no is not null then return jsonb_build_object('error', no); end if;
  if p_reserve is null or p_reserve <= 0 then return jsonb_build_object('error', 'bad'); end if;
  -- One at a time: the sums below must not change while they are compared.
  perform pg_advisory_xact_lock(7201);
  perform public.ai_sweep();
  select * into s from public.ai_settings;
  select coalesce(sum(spent), 0) into mine from public.ai_days where user_id = p_user and day = d;
  select coalesce(sum(held), 0) into mine_held from public.ai_questions where user_id = p_user and id <> p_question;
  select coalesce((select spent from public.ai_totals where day = d), 0) + coalesce((select sum(held) from public.ai_questions where not (user_id = p_user and id = p_question)), 0)
    into everyone;
  select * into q from public.ai_questions where user_id = p_user and id = p_question;
  if not found then
    -- An id is used once: a finished question cannot be opened again.
    if exists (select 1 from public.ai_requests where user_id = p_user and question = p_question) then return jsonb_build_object('error', 'bad'); end if;
    if (select count(*) from public.ai_questions where user_id = p_user) >= 2 then return jsonb_build_object('error', 'rate'); end if;
    if mine + mine_held + p_reserve > s.daily_free then return jsonb_build_object('error', 'credit'); end if;
    if everyone + p_reserve > s.daily_total then return jsonb_build_object('error', 'full'); end if;
    insert into public.ai_questions (user_id, id, model, first_hold, held) values (p_user, p_question, p_model, p_reserve, p_reserve);
  else
    if q.ended or q.model <> p_model then return jsonb_build_object('error', 'bad'); end if;
    -- Six tool rounds and two repeats after a busy answer.
    if q.rounds >= 8 or exists (select 1 from public.ai_requests where user_id = p_user and question = p_question and settled_at is null) then
      return jsonb_build_object('error', 'rate');
    end if;
    if mine + mine_held + p_reserve > s.daily_free + q.first_hold then return jsonb_build_object('error', 'credit'); end if;
    if everyone + p_reserve > s.daily_total then return jsonb_build_object('error', 'full'); end if;
    update public.ai_questions set rounds = rounds + 1, held = greatest(held, p_reserve), touched = now() where user_id = p_user and id = p_question;
  end if;
  insert into public.ai_requests (user_id, question, model, reserve) values (p_user, p_question, p_model, p_reserve) returning id into req;
  return jsonb_build_object('request', req);
end $$;

-- The question is over: what is left of its hold goes back, once its last request is settled.
create function public.ai_end(p_user uuid, p_question uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform pg_advisory_xact_lock(7201);
  update public.ai_questions set ended = true where user_id = p_user and id = p_question;
  delete from public.ai_questions where user_id = p_user and id = p_question
    and not exists (select 1 from public.ai_requests where user_id = p_user and question = p_question and settled_at is null);
end $$;

-- What questions really cost, by model, in US cents: read it in the dashboard to set the limits.
create view public.ai_costs with (security_invoker = true) as
  select model, count(*) as questions, round(avg(c) / 10000.0, 3) as cents_average, round(max(c) / 10000.0, 3) as cents_highest,
    round(avg(n), 1) as requests_each, round(avg(o)) as output_tokens
  from (select model, question, sum(cost) as c, count(*) as n, sum(output) as o from public.ai_requests where how in ('done', 'stopped') group by model, question) x
  group by model order by 3 desc;

alter table public.ai_settings enable row level security;
alter table public.ai_testers enable row level security;
alter table public.ai_days enable row level security;
alter table public.ai_totals enable row level security;
alter table public.ai_questions enable row level security;
alter table public.ai_requests enable row level security;
revoke all on public.ai_settings, public.ai_testers, public.ai_days, public.ai_totals, public.ai_questions, public.ai_requests, public.ai_costs from anon, authenticated;

do $$
declare f regprocedure;
begin
  for f in select p.oid::regprocedure from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname like 'ai\_%' loop
    execute format('revoke all on function %s from public, anon, authenticated', f);
    execute format('grant execute on function %s to service_role', f);
  end loop;
end $$;
