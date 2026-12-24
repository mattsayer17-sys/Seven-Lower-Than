-- Read-only. First observed Build 61 deal per installation, not first-ever users.
-- UTC return = another recorded start, excluding tutorial. Immature cohorts stay null.
-- Offline events can be missing. Never count a share tap as a successful referral.
with e as (
  select anon, at, (at at time zone 'UTC')::date as day, kind,
         data->>'deal' as deal, data->>'channel' as channel
  from public.shed_events
  where data->>'release' = '61' and data->>'channel' <> 'review'
    and mode in ('solo','daily','online') and kind in ('start','end','share')
), firsts as (
  select distinct on (channel,anon) channel,anon,day,deal,at
  from e where kind='start' and deal is not null order by channel,anon,at,deal
), installs as (
  select f.channel,f.day,f.anon,
    min(e.at) filter(where e.kind='end' and e.deal=f.deal) as finish,
    max(e.at) filter(where e.kind='start' and e.deal<>f.deal) as replay,
    bool_or(e.kind='start' and e.day=f.day+1) as d1,
    bool_or(e.kind='start' and e.day=f.day+7) as d7,
    bool_or(e.kind='share') as shared
  from firsts f join e using(channel,anon)
  group by f.channel,f.day,f.anon
)
select channel,day,count(*) as devices,count(finish) as matched_finishes,
  count(*) filter(where replay>finish) as started_another,
  count(*) filter(where shared) as share_actions_by_device,
  case when day+1 < (now() at time zone 'UTC')::date then sum(d1::int) end as returned_d1,
  case when day+7 < (now() at time zone 'UTC')::date then sum(d7::int) end as returned_d7
from installs group by channel,day order by day desc,channel;

-- Unique share links with at least one recorded start on a different installation.
with events as (
 select anon,kind,data->>'ref' as ref from public.shed_events
 where mode='online' and data->>'release'='61' and data->>'channel'<>'review'
 and data->>'ref' is not null
)
select count(distinct s.ref) as links_opened_for_sharing,
 count(distinct j.ref) as links_with_a_game, count(distinct j.anon) as joining_devices
from events s left join events j on j.ref=s.ref and j.kind='start' and j.anon<>s.anon
where s.kind='share';
