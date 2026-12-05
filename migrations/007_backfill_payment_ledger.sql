-- Seal the payment ledger on orders that settled before it existed.
--
-- Why: `payments[]` drives pay status and remaining balance once a quote owns
-- that key. Orders written before the ledger carry only `payStatus` and a
-- `statusDates.payment` stamp, so a settled order shows no payment rows and an
-- apparently unpaid balance. This gives those orders the two rows they would
-- have had, so the ledger agrees with the status each already carries.
--
-- What it does NOT do: it never touches `payStatus`, any status date, or any
-- price. Only `payments` is written, and only where that key is absent. A quote
-- with `payments: []` is left alone — an empty list is a deliberate ledger.
--
-- The split (chosen 2026-12-04):
--   row 1 = the down payment actually due — half the goods, the same figure the
--           panel shows as "Down payment due"
--   row 2 = whatever clears the rest of the grand total
-- Two halves of the grand total were rejected: that overstates the down payment
-- whenever an order carries packing/rush/shipping, and row 1 would no longer
-- match the DP due printed on the quote.
--
-- Both rows take the `Fully Paid` day: the only settled day the record knows.
--
-- A payload patch rather than a state write, because a completed order is
-- re-imposed by `mergeQuoteRecords` on every save and the API route cannot
-- reach it. Verified by `scripts/check-payment-backfill.mjs`, which runs this
-- against the real payload and compares every figure to the model.
with quotes as (
  select
    ord,
    value as q,
    value->>'id' as quote_id,
    value->'statusDates'->'payment'->>'Fully Paid' as paid_day,
    coalesce((value->>'packing')::numeric, 0)
      + coalesce((value->>'rushFee')::numeric, 0)
      + coalesce((value->>'shipping')::numeric, 0) as fees,
    nullif(value->>'downPaymentDue', '')::numeric as pinned_dp
  from app_state s
  cross join lateral jsonb_array_elements(coalesce(s.payload->'quotes', '[]'::jsonb))
    with ordinality as t(value, ord)
  where value->>'payStatus' = 'Fully Paid'
    and not (value ? 'payments')
),
line_totals as (
  -- One row per line, priced the way the model prices it: a peso discount is
  -- clamped and taken per piece or once for the quantity, a percent discount
  -- scales the gross. Kept as its own step so the sum below is per quote.
  select
    q.ord,
    case
      when lower(coalesce(l->>'discountMode', '')) = 'amount' then
        greatest(
          0,
          coalesce((l->>'qty')::numeric, 0) * coalesce((l->>'unitPrice')::numeric, 0)
            - least(
                coalesce((l->>'qty')::numeric, 0) * coalesce((l->>'unitPrice')::numeric, 0),
                greatest(0, coalesce((l->>'discountAmount')::numeric, 0))
                  * case when lower(coalesce(l->>'discountScope', '')) = 'total' then 1
                         else coalesce((l->>'qty')::numeric, 0) end
              )
        )
      else
        coalesce((l->>'qty')::numeric, 0) * coalesce((l->>'unitPrice')::numeric, 0)
          * (1 - least(100, greatest(0, coalesce((l->>'discountPct')::numeric, 0))) / 100)
    end as line_total
  from quotes q
  cross join lateral jsonb_array_elements(coalesce(q.q->'lines', '[]'::jsonb)) as l
),
calc as (
  select
    q.ord,
    q.quote_id,
    q.paid_day,
    coalesce(sum(lt.line_total), 0) as base,
    q.fees,
    q.pinned_dp
  from quotes q
  left join line_totals lt on lt.ord = q.ord
  group by q.ord, q.quote_id, q.paid_day, q.fees, q.pinned_dp
),
split as (
  select
    ord,
    quote_id,
    paid_day,
    round(coalesce(pinned_dp, base / 2.0) * 100) / 100 as dp_due,
    round((base + fees) * 100) / 100 as grand_total
  from calc
),
rows as (
  select
    ord,
    quote_id,
    paid_day,
    dp_due,
    round((grand_total - dp_due) * 100) / 100 as remainder
  from split
  where paid_day ~ '^\d{4}-\d{2}-\d{2}$'
    and dp_due > 0
    and grand_total > dp_due
)
update app_state s
set
  payload = jsonb_set(
    s.payload,
    '{quotes}',
    (
      select jsonb_agg(
        case
          when r.quote_id is null then q.value
          else q.value || jsonb_build_object(
            'payments',
            jsonb_build_array(
              jsonb_build_object('id', 'paybf' || left(r.quote_id, 10) || 'a', 'amount', r.dp_due, 'date', r.paid_day),
              jsonb_build_object('id', 'paybf' || left(r.quote_id, 10) || 'b', 'amount', r.remainder, 'date', r.paid_day)
            )
          )
        end
        order by q.ord
      )
      from jsonb_array_elements(s.payload->'quotes') with ordinality as q(value, ord)
      left join rows r on r.ord = q.ord
    )
  ),
  revision = s.revision + 1,
  updated_at = now()
where s.payload ? 'quotes'
  and exists (select 1 from rows);
