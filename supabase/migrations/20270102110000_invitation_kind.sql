-- Iteration 3, feature 7 (step 2): a notification kind for invitations.
-- On its own, because Postgres cannot add a kind and use it in the same migration.
alter type public.notification_kind add value 'INVITED';
