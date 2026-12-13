-- Stamp the ₱15 custom print fee into stored quotes whose custom rows have none.
--
-- Why: a completed order cannot take the fee through a save — `mergeQuoteRecords`
-- re-imposes the stored record — so a closed quote whose custom rows carry no fee
-- stays short of what the editor shows, on every read. This is the one write that
-- can stamp those records.
--
-- What it does: for every print-texts row whose words are non-blank and are not a
-- phrase in `payload.texts`, and whose `customFee` is absent, not a figure, or not
-- positive, it writes `customFee = 15`. A custom row with its own higher figure
-- keeps it, and a figure stored as digits in text counts: `Number()` on the page
-- keeps `"18.75"`, so this keeps it too. The digits are tested before the cast, or
-- a word in that field would stop the whole update. A preset phrase loses any fee it still carries: the page's rule drops
-- one (`ensureCustomPrintFee`), and this file had not run on the live database, so
-- a figure written onto a preset before that rule is cleared here rather than
-- carried by the one write that can reach a closed order. Nothing else moves, and a
-- payload that needs no change is not written at all, so a second run leaves the
-- revision alone. Run `scripts/check-custom-print-fee.mjs`
-- first: it reports the count, then proves this file on a throwaway PGlite.
--
-- The arrays are rebuilt from `jsonb_agg`, never patched by index: PGlite reads an
-- array-index path as 0-based and Postgres reads it as 1-based, so a patch by
-- index cannot be right on both.

with preset as (
  /* Normalised exactly the way the page compares (`printWordsKey` in
     `lib/shop-model.mjs`): ends trimmed, every internal run of whitespace
     collapsed to one space, then lower-cased. So a line reading "Keri Pa Ba?" is
     the preset "Keri pa ba?", and one typed "Stress  Malala" with a doubled space
     is "Stress Malala". The two sides must use the same normalisation or this file
     stamps a fee the page would not. */
  select coalesce(
    jsonb_agg(lower(regexp_replace(btrim(coalesce(t.value->>'text', ''), E' \t\r\n'), '\s+', ' ', 'g'))),
    '[]'::jsonb
  ) as list
  from app_state s
  cross join lateral jsonb_array_elements(
    case when jsonb_typeof(s.payload->'texts') = 'array' then s.payload->'texts' else '[]'::jsonb end
  ) as t(value)
  where s.id = 'shared'
    and btrim(coalesce(t.value->>'text', ''), E' \t\r\n') <> ''
),
/* The four quotes priced before the shop charged the custom print fee (owner,
   2026-12-13): KM00002, KM00003, KM00004 and KM00015. Their custom text is
   deliberately free. Written out, not inferred from a date, because the decision
   was made order by order. `exempt`, not `exception`: the latter is a reserved
   word in PostgreSQL. */
exempt as (
  select array['KM00002', 'KM00003', 'KM00004', 'KM00015']::text[] as numbers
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
                    /* Blank words stand as stored. A preset phrase loses any fee,
                       the way the page's rule drops one.

                       An early-phase quote comes NEXT, before "a figure above zero
                       keeps it": a row saved before this file ran already carries
                       ₱15 (the page's rule stamped it), and that branch would keep
                       it. Order matters — the exemption must win over a figure the
                       old rule invented, or the four quotes stay billed.

                       After that, an explicit 0 is a DECISION (owner, 2026-12-13)
                       and is kept; a custom row with a figure above zero keeps it;
                       a custom row with no figure takes the default. */
                    when w.words = '' then r.value
                    when preset.list ? w.words then r.value - 'customFee'
                    /* Early-phase quote: no fee was ever agreed. A row with no
                       figure, or with exactly the default the page invents, becomes
                       an explicit 0. A DIFFERENT figure is something a person typed
                       on purpose, and this file must not wipe a real decision — so
                       it is left as it stands. */
                    when (q.value->>'number') = any (e.numbers) then
                      case
                        when (r.value->'customFee') is null then
                          r.value || jsonb_build_object('customFee', 0)
                        when (r.value->>'customFee')
                          ~ '^\s*[+-]?([0-9]+(\.[0-9]*)?|\.[0-9]+)\s*$'
                          and (r.value->>'customFee')::numeric = 15 then
                          r.value || jsonb_build_object('customFee', 0)
                        else r.value
                      end
                    when (r.value->>'customFee') = '0' then r.value
                    when case
                      when jsonb_typeof(r.value->'customFee') = 'number'
                        then (r.value->>'customFee')::numeric > 0
                      /* A figure can also arrive as digits in text, from a hand-edited
                         record or a copy that kept it as a string. The page's Number()
                         keeps it, so this does too. The cast runs only after the digits
                         are proven: a word in that field would stop the whole update. */
                      when jsonb_typeof(r.value->'customFee') = 'string'
                        then case
                          when btrim(r.value->>'customFee')
                            ~ '^[+-]?([0-9]+(\.[0-9]*)?|\.[0-9]+)([eE][+-]?[0-9]+)?$'
                            then btrim(r.value->>'customFee')::numeric > 0
                          else false
                        end
                      else false
                    end then r.value
                    /* Custom words with no figure take the default. The exemption
                       was handled above, so only a quote NOT on the list reaches
                       here; KM00015 in particular already charges its ₱75 as five
                       special requests, so 15 there would have been a double
                       charge. */
                    else r.value || jsonb_build_object('customFee', 15)
                  end
                  order by r.ord
                )
                from jsonb_array_elements(l.value->'printTexts') with ordinality as r(value, ord)
                cross join lateral (select lower(regexp_replace(btrim(coalesce(r.value->>'text', ''), E' \t\r\n'), '\s+', ' ', 'g')) as words) w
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
  cross join exempt e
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
