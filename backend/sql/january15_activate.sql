-- JANUARY15 activation. Do not run until checkout validation is deployed
-- and you approve turning the code on.
-- Production still uses the live backend. Activating before that deploy
-- would let the old backend apply JANUARY15 without the new rules.

-- 1) Inspect
select id, code, active, discount_percentage, starts_at, expires_at,
       min_subtotal_cents, applies_to, once_per_customer, signed_in_only,
       first_time_only, max_uses, used_count
from public.promo_codes
where code ilike 'JANUARY15';

-- 2) Activate only if the row is id 14 and the rules above look right
update public.promo_codes
set active = true
where id = 14
  and code ilike 'JANUARY15';

-- 3) Confirm
select id, code, active, starts_at, expires_at, min_subtotal_cents, applies_to
from public.promo_codes
where id = 14;
