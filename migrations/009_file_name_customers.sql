-- File every name-only buyer under a customer id.
--
-- Why: quotes written before the Buyer card required a pick carry a buyer and no
-- `customerId`. The directory then lists them as "by name", File has nothing to
-- join under, and a completed order cannot take an id through the API —
-- `mergeQuoteRecords` re-imposes the stored record. This migration is the one
-- write that can stamp those records.
--
-- What it does:
--   - groups non-test quotes that lack `customerId` by a normalized buyer
--     (lowercased, accents folded, punctuation collapsed — the same heuristic
--     `normalizeBuyerName` uses for the name-key fallback)
--   - reuses an id already held by any non-test quote of that name when one
--     exists; otherwise mints `c-` + first 8 hex of md5 (stable, idempotent)
--   - writes that id onto every matching quote
--   - pins `customerNames[id]` to the newest buyer spelling when the map has none
--
-- What it does NOT do: rewrite quotes that already have an id, touch test quotes,
-- invent aliases, or change buyer spellings on the quotes themselves.
--
-- A payload patch rather than a state write, for the same reason as the payment
-- ledger backfill. Verified by `scripts/check-file-name-customers.mjs`.

with src as (
  select
    ord,
    value as q,
    nullif(trim(both from regexp_replace(
      lower(
        translate(
          coalesce(value->>'buyer', ''),
          'ÁÀÂÄÃÅáàâäãåÉÈÊËéèêëÍÌÎÏíìîïÓÒÔÖÕóòôöõÚÙÛÜúùûüÑñÇçŸÿ',
          'AAAAAAaaaaaaEEEEeeeeIIIIiiiiOOOOOoooooUUUUuuuuNnCcYy'
        )
      ),
      '[^a-z0-9]+', ' ', 'g'
    )), '') as name_norm,
    nullif(trim(coalesce(value->>'customerId', '')), '') as customer_id,
    coalesce(value->>'savedAt', '') as saved_at,
    (value->'isTest') = 'true'::jsonb as is_test
  from app_state s
  cross join lateral jsonb_array_elements(coalesce(s.payload->'quotes', '[]'::jsonb))
    with ordinality as t(value, ord)
),
/* One preferred id per name: an id already on that buyer wins; else a stable mint. */
name_ids as (
  select
    name_norm,
    coalesce(
      min(customer_id) filter (where customer_id is not null),
      'c-' || substr(md5('kmlabs-file-name:' || name_norm), 1, 8)
    ) as customer_id
  from src
  where not is_test
    and name_norm is not null
  group by name_norm
),
need as (
  select s.ord, s.q, n.customer_id
  from src s
  join name_ids n on n.name_norm = s.name_norm
  where not s.is_test
    and s.customer_id is null
    and s.name_norm is not null
),
/* Newest spelling per id, only used when customerNames does not already pin it. */
name_pins as (
  select distinct on (n.customer_id)
    n.customer_id,
    trim(s.q->>'buyer') as display_name
  from src s
  join name_ids n on n.name_norm = s.name_norm
  where not s.is_test
    and s.name_norm is not null
    and trim(coalesce(s.q->>'buyer', '')) <> ''
  order by n.customer_id, s.saved_at desc, s.ord desc
),
new_names as (
  select coalesce(
    (
      select jsonb_object_agg(p.customer_id, to_jsonb(p.display_name))
      from name_pins p
      where not (coalesce(s.payload->'customerNames', '{}'::jsonb) ? p.customer_id)
    ),
    '{}'::jsonb
  ) as patch
  from app_state s
  where s.id = 'shared'
)
update app_state s
set
  payload = jsonb_set(
    jsonb_set(
      s.payload,
      '{quotes}',
      (
        select jsonb_agg(
          case
            when n.customer_id is null then q.value
            else q.value || jsonb_build_object('customerId', n.customer_id)
          end
          order by q.ord
        )
        from jsonb_array_elements(s.payload->'quotes') with ordinality as q(value, ord)
        left join need n on n.ord = q.ord
      )
    ),
    '{customerNames}',
    coalesce(s.payload->'customerNames', '{}'::jsonb) || (select patch from new_names)
  ),
  revision = s.revision + 1,
  updated_at = now()
where s.id = 'shared'
  and s.payload ? 'quotes'
  and exists (select 1 from need);
