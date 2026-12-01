-- My day: pick tasks for a given day and put them in order.
-- planned_for is the day the task is planned for (null = not in any plan); plan_position orders
-- the tasks within that day. A task is in at most one day's plan. Done tasks keep planned_for, so
-- the plan still shows what was finished that day. Work tasks keep the same two fields inside
-- their encrypted payload, so the server never learns them.
alter table public.tasks
  add column planned_for date,
  add column plan_position integer not null default 0 check (plan_position between -1000000 and 1000000);

create index tasks_planned_for_idx on public.tasks (user_id, planned_for) where planned_for is not null;
