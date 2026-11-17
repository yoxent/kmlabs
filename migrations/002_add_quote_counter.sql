-- Allocates quote numbers on the server so two devices saving at the same moment
-- can never receive the same number. A single row is updated under a row lock
-- inside one transaction, which serialises concurrent allocations.
create table if not exists quote_counter (
  id text primary key,
  next_value bigint not null default 1
);

-- Seed the counter. Idempotent: only inserts once, and the API raises it to at
-- least max(existing number)+1 on first use so it cannot collide with records
-- created before this table existed.
insert into quote_counter (id, next_value)
values ('shared', 1)
on conflict (id) do nothing;
