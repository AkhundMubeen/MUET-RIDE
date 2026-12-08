-- Only the server-side functions can read or write these challenges.
create schema if not exists muet_private;
revoke all on schema muet_private from public, anon, authenticated;
grant usage on schema muet_private to service_role;

create table muet_private.otp_challenges (
  email text primary key,
  window_start timestamptz not null default now(),
  sends smallint not null default 0,
  last_send timestamptz,
  pending_id uuid,
  purpose text check (purpose in ('signup','reset','delete')),
  subject_id uuid,
  digest text,
  expires_at timestamptz,
  attempts smallint not null default 0
);
alter table muet_private.otp_challenges enable row level security;
revoke all on muet_private.otp_challenges from public, anon, authenticated;
grant select, insert, update, delete on muet_private.otp_challenges to service_role;
create index otp_challenges_last_send_idx on muet_private.otp_challenges(last_send);

-- Only this small lookup needs the auth schema owner's permissions.
create function muet_private.otp_subject(p_email text) returns uuid
language sql stable security definer set search_path = '' as $$
  select id from auth.users where email = p_email and deleted_at is null and is_sso_user is not true limit 1
$$;
revoke all on function muet_private.otp_subject(text) from public, anon, authenticated;
grant execute on function muet_private.otp_subject(text) to service_role;

create function public.reserve_ride_otp(p_email text) returns jsonb
language plpgsql security invoker set search_path = '' as $$
declare r muet_private.otp_challenges%rowtype; t timestamptz; wait_until timestamptz; ticket uuid := gen_random_uuid();
begin
  -- Bound retention without a second scheduler. Both lifetime and cooldown are under one day.
  delete from muet_private.otp_challenges where last_send < now() - interval '1 day';
  insert into muet_private.otp_challenges(email) values(p_email) on conflict do nothing;
  select * into strict r from muet_private.otp_challenges where email=p_email for update;
  t := clock_timestamp();
  if r.window_start <= t - interval '10 minutes' then r.window_start := t; r.sends := 0; end if;
  wait_until := r.last_send + interval '60 seconds';
  if r.sends >= 2 then wait_until := greatest(wait_until, r.window_start + interval '10 minutes'); end if;
  if wait_until > t then
    return jsonb_build_object('retry',ceil(extract(epoch from wait_until-t))::integer);
  end if;
  update muet_private.otp_challenges set window_start=r.window_start,sends=r.sends+1,last_send=t,pending_id=ticket where email=p_email;
  return jsonb_build_object('ticket',ticket,'subject',muet_private.otp_subject(p_email));
end $$;

-- A failed or superseded delivery cannot replace the last delivered code.
create function public.finish_ride_otp(p_email text,p_ticket uuid,p_action text,p_subject uuid,p_digest text) returns boolean
language plpgsql security invoker set search_path = '' as $$
begin
  if p_digest is null then
    update muet_private.otp_challenges set pending_id=null,sends=greatest(sends-1,0)
      where email=p_email and pending_id=p_ticket;
  else
    update muet_private.otp_challenges set pending_id=null,purpose=p_action,subject_id=p_subject,
        digest=p_digest,expires_at=clock_timestamp()+interval '10 minutes',attempts=0
      where email=p_email and pending_id=p_ticket;
  end if;
  return found;
end $$;

create function public.consume_ride_otp(p_email text,p_action text,p_digest text) returns jsonb
language plpgsql security invoker set search_path = '' as $$
declare r muet_private.otp_challenges%rowtype;
begin
  select * into r from muet_private.otp_challenges where email=p_email for update;
  if not found or r.digest is null or r.purpose is distinct from p_action or
     r.expires_at <= clock_timestamp() or r.attempts >= 3 then return jsonb_build_object('ok',false); end if;
  if r.digest is distinct from p_digest then
    update muet_private.otp_challenges set attempts=attempts+1 where email=p_email;
    return jsonb_build_object('ok',false);
  end if;
  -- Consume before any account operation. Preserve resend counters across consumption.
  update muet_private.otp_challenges set digest=null,expires_at=null,subject_id=null where email=p_email;
  if r.subject_id is distinct from muet_private.otp_subject(p_email) then return jsonb_build_object('ok',false); end if;
  return jsonb_build_object('ok',true,'subject',r.subject_id);
end $$;

revoke all on function public.reserve_ride_otp(text), public.finish_ride_otp(text,uuid,text,uuid,text),
  public.consume_ride_otp(text,text,text) from public, anon, authenticated;
grant execute on function public.reserve_ride_otp(text), public.finish_ride_otp(text,uuid,text,uuid,text),
  public.consume_ride_otp(text,text,text) to service_role;

-- The hosted driver foreign key cascades on profile deletion. Refuse self-service
-- removal of shared rides instead of modifying another user's history.
create function public.can_remove_ride_account(p_subject uuid) returns boolean
language sql stable security invoker set search_path = '' as $$
  select not exists (
    select 1 from public.profiles p
    where p.user_id=p_subject and (
      p.is_driver_mode is true or exists (
        select 1 from public.rides r where r.driver_id=p.id or
          (r.passenger_id=p.id and (r.driver_id is not null or r.status in ('pending','negotiating','accepted')))
      )
    )
  )
$$;
revoke all on function public.can_remove_ride_account(uuid) from public, anon, authenticated;
grant execute on function public.can_remove_ride_account(uuid) to service_role;
