-- Stamp the ₱15 custom print fee into stored quotes whose custom rows have none.
--
-- Why: a completed order cannot take the fee through a save — `mergeQuoteRecords`
-- re-imposes the stored record — so a closed quote whose custom rows carry no fee
-- stays short of what the editor shows, on every read. This is the one write that
-- can stamp those records.
--
-- What it does: for every print-texts row whose words are non-blank and are not a
-- phrase in `payload.texts`, and whose `customFee` is absent, not a number, or not
-- positive, it writes `customFee = 15` — the same question `ensureCustomPrintFee`
-- asks. A row with its own higher figure keeps it; a preset phrase takes no fee.
-- Nothing else moves, and a payload that needs no fee is not written at all, so a
-- second run leaves the revision alone. Run `scripts/check-custom-print-fee.mjs`
-- first: it reports the count, then proves this file on a throwaway PGlite.
--
-- The arrays are rebuilt from `jsonb_agg`, never patched by index: PGlite reads an
-- array-index path as 0-based and Postgres reads it as 1-based, so a patch by
-- index cannot be right on both.

with preset as (
  select coalesce(jsonb_agg(btrim(coalesce(t.value->>'text', ''), E' \t\r\n')), '[]'::jsonb) as list
  from app_state s
  cross join lateral jsonb_array_elements(
    case when jsonb_typeof(s.payload->'texts') = 'array' then s.payload->'texts' else '[]'::jsonb end
  ) as t(value)
  where s.id = 'shared'
    and btrim(coalesce(t.value->>'text', ''), E' \t\r\n') <> ''
),
/* The whole payload, built once. `jsonb_agg` over an empty array is SQL NULL and
   `jsonb_set` with a NULL value returns NULL, so every rebuild keeps the empty
   array instead: a quote with no lines and a line with no print texts stay arrays. */
built as (
  select s.payload || jsonb_build_object('quotes', coalesce((
    select jsonb_agg(
      case
        when jsonb_typeof(q.value->'lines') = 'array' then q.value || jsonb_build_object('lines', coalesce((
          select jsonb_agg(
            case
              when jsonb_typeof(l.value->'printTexts') = 'array' then l.value || jsonb_build_object('printTexts', coalesce((
                select jsonb_agg(
                  case
                    /* Blank words, a preset phrase and a figure above zero all
                       stand as stored; only custom words with no figure take one. */
                    when w.words = '' then r.value
                    when preset.list ? w.words then r.value
                    when case
                      when jsonb_typeof(r.value->'customFee') = 'number'
                        then (r.value->>'customFee')::numeric > 0
                      else false
                    end then r.value
                    else r.value || jsonb_build_object('customFee', 15)
                  end
                  order by r.ord
                )
                from jsonb_array_elements(l.value->'printTexts') with ordinality as r(value, ord)
                cross join lateral (select btrim(coalesce(r.value->>'text', ''), E' \t\r\n') as words) w
              ), '[]'::jsonb))
              else l.value
            end
            order by l.ord
          )
          from jsonb_array_elements(q.value->'lines') with ordinality as l(value, ord)
        ), '[]'::jsonb))
        else q.value
      end
      order by q.ord
    )
    from jsonb_array_elements(s.payload->'quotes') with ordinality as q(value, ord)
  ), '[]'::jsonb)) as payload
  from app_state s
  /* Named here, not only in the WITH, so the row test below can read the list. */
  cross join preset
  where s.id = 'shared'
    and jsonb_typeof(s.payload->'quotes') = 'array'
)
update app_state s
set payload = built.payload,
    revision = s.revision + 1,
    updated_at = now()
from built
where s.id = 'shared'
  and s.payload is distinct from built.payload;
