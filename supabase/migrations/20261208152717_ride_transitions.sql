-- Keep the same driver-facing RPC signature for installed copies of the PWA.
create unique index rides_one_active_driver on public.rides(driver_id) where status='accepted' and driver_id is not null;
create index bids_ride_status_idx on public.bids(ride_id,status);
create index bids_driver_status_idx on public.bids(driver_id,status);
create index rides_passenger_created_idx on public.rides(passenger_id,created_at desc);
create index rides_status_created_idx on public.rides(status,created_at desc);

grant usage on schema muet_private to authenticated;
create function muet_private.assign_ride(p_ride_id uuid,p_bid_id uuid,p_driver_id uuid,p_price numeric)
returns jsonb language plpgsql security definer set search_path='' as $$
declare r public.rides%rowtype; b public.bids%rowtype; d public.profiles%rowtype;
  caller_id uuid; driver uuid; fare numeric;
begin
  select id into caller_id from public.profiles where user_id=(select auth.uid());
  if caller_id is null then return jsonb_build_object('success',false,'error','Sign in to manage this ride.'); end if;
  select * into r from public.rides where id=p_ride_id for update;
  if not found or r.status not in ('pending','negotiating') or r.driver_id is not null then
    return jsonb_build_object('success',false,'error','This ride is no longer available.');
  end if;
  if p_bid_id is null then
    if caller_id is distinct from p_driver_id or caller_id=r.passenger_id then
      return jsonb_build_object('success',false,'error','You cannot accept this ride.');
    end if;
    if p_price is distinct from r.offered_price then
      return jsonb_build_object('success',false,'error','The fare changed. Refresh the offer and try again.');
    end if;
    driver:=caller_id; fare:=r.offered_price;
  else
    if caller_id<>r.passenger_id then return jsonb_build_object('success',false,'error','You cannot accept this bid.'); end if;
    select * into b from public.bids where id=p_bid_id and ride_id=r.id for update;
    if not found or b.status<>'pending' or b.created_at+interval '60 seconds' <= clock_timestamp() then
      return jsonb_build_object('success',false,'error','This bid expired or is no longer available.');
    end if;
    driver:=b.driver_id; fare:=b.counter_price;
  end if;
  select * into d from public.profiles where id=driver for update;
  if not found or not coalesce(d.is_driver_mode,false) or driver=r.passenger_id or
     (r.gender_filter is true and lower(d.gender) is distinct from 'female') then
    return jsonb_build_object('success',false,'error','This driver is not eligible for this ride.');
  end if;
  if exists(select 1 from public.rides where driver_id=driver and status='accepted') then
    return jsonb_build_object('success',false,'error','This driver already has an active ride.');
  end if;
  update public.rides set driver_id=driver,final_price=fare,status='accepted' where id=r.id;
  update public.bids set status=case when id=p_bid_id then 'accepted' else 'declined' end
    where ride_id=r.id and status='pending';
  return jsonb_build_object('success',true,'passenger_id',r.passenger_id,'dropoff',r.dropoff);
exception when unique_violation then
  return jsonb_build_object('success',false,'error','This driver already has an active ride.');
end $$;
revoke all on function muet_private.assign_ride(uuid,uuid,uuid,numeric) from public,anon,authenticated;
grant execute on function muet_private.assign_ride(uuid,uuid,uuid,numeric) to authenticated;

create or replace function public.accept_ride(p_ride_id uuid,p_driver_id uuid,p_final_price numeric)
returns jsonb language sql security invoker set search_path='' as $$
  select muet_private.assign_ride(p_ride_id,null,p_driver_id,p_final_price)
$$;
create function public.accept_ride_bid(p_ride_id uuid,p_bid_id uuid)
returns jsonb language sql security invoker set search_path='' as $$
  select muet_private.assign_ride(p_ride_id,p_bid_id,null,null)
$$;

-- These operations run with passenger RLS and commit ride and bid state together.
create function public.revise_ride_offer(p_ride_id uuid,p_price numeric) returns boolean
language plpgsql security invoker set search_path='' as $$
begin
  if p_price is null or p_price not between 1 and 10000 then return false; end if;
  update public.rides set offered_price=p_price,status='pending'
    where id=p_ride_id and passenger_id=(select public.get_current_profile_id())
      and status in ('pending','negotiating') and driver_id is null;
  if not found then return false; end if;
  update public.bids set status='countered' where ride_id=p_ride_id and status='pending';
  return true;
end $$;
create function public.cancel_open_ride(p_ride_id uuid) returns boolean
language plpgsql security invoker set search_path='' as $$
begin
  update public.rides set status='cancelled'
    where id=p_ride_id and passenger_id=(select public.get_current_profile_id())
      and status in ('pending','negotiating') and driver_id is null;
  if not found then return false; end if;
  update public.bids set status='declined' where ride_id=p_ride_id and status='pending';
  return true;
end $$;
revoke all on function public.accept_ride(uuid,uuid,numeric),public.accept_ride_bid(uuid,uuid),
 public.revise_ride_offer(uuid,numeric),public.cancel_open_ride(uuid),public.complete_ride(uuid,uuid),
 public.negotiate_ride(uuid,uuid,numeric),public.get_active_users(boolean,timestamptz),
 public.get_chat_sender_profile(uuid),public.get_current_profile_id() from public,anon;
grant execute on function public.accept_ride(uuid,uuid,numeric),public.accept_ride_bid(uuid,uuid),
 public.revise_ride_offer(uuid,numeric),public.cancel_open_ride(uuid),public.complete_ride(uuid,uuid),
 public.negotiate_ride(uuid,uuid,numeric),public.get_active_users(boolean,timestamptz),
 public.get_chat_sender_profile(uuid),public.get_current_profile_id() to authenticated;

-- A new ride must start as an open request and have no preassigned fare or driver.
alter policy "Users can create rides" on public.rides with check
  (passenger_id=(select public.get_current_profile_id()) and status='pending' and driver_id is null and final_price is null);

-- NULL must never bypass an identity comparison in a legacy procedure.
alter function public.complete_ride(uuid,uuid) returns null on null input;
alter function public.negotiate_ride(uuid,uuid,numeric) returns null on null input;
-- Only negotiate_ride may insert a bid. Clients may decline/counter, never assign
-- another driver, change a quoted fare, or fake an acceptance notification.
revoke insert,update on public.bids from public,anon,authenticated;
grant update(status) on public.bids to authenticated;
alter policy "Ride owners can update bids on their rides" on public.bids
  using (status='pending' and exists (select 1 from public.rides r where r.id=ride_id and r.passenger_id=(select public.get_current_profile_id())))
  with check (status in ('declined','countered') and exists (select 1 from public.rides r where r.id=ride_id and r.passenger_id=(select public.get_current_profile_id())));
alter policy "Bid owners can update their bids" on public.bids
  using (false) with check (false);

-- Resolve only actual lounge senders under the caller's message permissions.
create or replace view public.chat_sender_profiles with (security_invoker=true) as
 select p.id, p.full_name, p.department
 from (select distinct user_id from public.global_messages) as sender
 cross join lateral public.get_chat_sender_profile(sender.user_id) p;
revoke all on public.chat_sender_profiles from public,anon;
grant select on public.chat_sender_profiles to authenticated;

-- Index the other user lookups used by active rides, chat and account cleanup.
create index rides_driver_created_idx on public.rides(driver_id,created_at desc);
create index driver_locations_driver_idx on public.driver_locations(driver_id);
create index global_messages_sender_idx on public.global_messages(user_id);
create index message_reactions_user_idx on public.message_reactions(user_id);
create index ride_chat_sender_idx on public.ride_chat(sender_id);
create index ride_chat_reactions_user_idx on public.ride_chat_reactions(user_id);

-- Save the mode only after checking the same user's current ride and live bids.
create function public.switch_ride_mode(p_driver boolean) returns boolean
language plpgsql security invoker set search_path='' as $$
declare me uuid;
begin
  select id into me from public.profiles where user_id=(select auth.uid()) for update;
  if me is null or p_driver is null then return false; end if;
  if p_driver then
    if exists(select 1 from public.rides where passenger_id=me and status in ('pending','negotiating','accepted')) then return false; end if;
  elsif exists(select 1 from public.rides where driver_id=me and status='accepted')
     or exists(select 1 from public.bids b join public.rides r on r.id=b.ride_id
       where b.driver_id=me and b.status='pending' and b.created_at>clock_timestamp()-interval '60 seconds'
         and r.status in ('pending','negotiating')) then
    return false;
  end if;
  update public.profiles set is_driver_mode=p_driver,last_seen=clock_timestamp() where id=me;
  return found;
end $$;
revoke all on function public.switch_ride_mode(boolean) from public,anon;
grant execute on function public.switch_ride_mode(boolean) to authenticated;
