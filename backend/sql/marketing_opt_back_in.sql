-- Opt the two test accounts back in to marketing.
-- Missing marketing key, or marketing other than false, means they can receive marketing.
-- Run the SELECT first. Run the UPDATE only if the SELECT looks right.

-- 1) Inspect
select email, first_name, email_prefs
from public.users
where email in (
  'tayrinecristina2@gmail.com',
  'tayrine@mykitchenops.com'
);

-- 2) Remove a marketing opt-out without changing reminder prefs
update public.users
set email_prefs = coalesce(email_prefs, '{}'::jsonb) - 'marketing'
where email in (
  'tayrinecristina2@gmail.com',
  'tayrine@mykitchenops.com'
);

-- 3) Confirm
select email, email_prefs
from public.users
where email in (
  'tayrinecristina2@gmail.com',
  'tayrine@mykitchenops.com'
);
