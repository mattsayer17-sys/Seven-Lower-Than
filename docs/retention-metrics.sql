-- Run read-only. One installation can have several profiles or change its ID.
-- Use first observed real start per build. D1 and D7 require a full UTC day.
-- Excludes unversioned starts, tutorials and web. Daily includes practice.
with activity as (
  select anon, at, build, kind, mode, (at at time zone 'UTC')::date as day
  from public.shed_events
  where platform = 'ios' and mode in ('online','solo','daily')
    and kind in ('start','end')
), cohort as (
  select anon, build, min(at) as started, min(day) as d
  from activity where kind='start' and build is not null
  group by anon, build
), per_install as (
  select c.build, c.anon, (now() at time zone 'UTC')::date - c.d as age,
    count(*) filter (where a.kind='end' and a.day=c.d and a.build=c.build) as finishes,
    bool_or(a.kind='start' and a.day=c.d+1) as d1,
    bool_or(a.kind='start' and a.day=c.d+7) as d7
  from cohort c join activity a on a.anon=c.anon and a.at>=c.started and a.day<=c.d+7
  group by c.build,c.anon,c.d
)
select build, count(*) as started,
  count(*) filter(where finishes>=1) as finished_day_zero,
  count(*) filter(where finishes>=2) as finished_twice_day_zero,
  count(*) filter(where age>1 and d1) as returned_d1,
  count(*) filter(where age>1) as eligible_d1,
  count(*) filter(where age>7 and d7) as returned_d7,
  count(*) filter(where age>7) as eligible_d7
from per_install group by build order by build;
