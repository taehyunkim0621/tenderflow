-- Iteration 3, feature 5a: tell head contractors when an award is accepted or declined.
-- See docs/iteration-3/05a-award-response-notifications.md
--
-- The new kinds are in a file of their own: Postgres does not let a new enum value be used in
-- the same transaction that adds it.

alter type public.notification_kind add value 'AWARD_ACCEPTED';
alter type public.notification_kind add value 'AWARD_DECLINED';
