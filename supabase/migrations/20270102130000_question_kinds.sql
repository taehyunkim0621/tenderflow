-- Questions and answers: two notification kinds. On their own, because Postgres cannot add a
-- kind and use it in the same migration.
alter type public.notification_kind add value 'QUESTION_ASKED';
alter type public.notification_kind add value 'QUESTION_ANSWERED';
