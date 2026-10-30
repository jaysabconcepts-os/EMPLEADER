-- Apply once. NOT VALID preserves existing records without scanning or changing them.
-- New inserts and updated rows must satisfy this rule, including imports/RPCs.
begin;
set local lock_timeout='5s';
set local statement_timeout='60s';
alter table public.members add constraint em_members_phone_digits
 check (phone is null or phone='' or phone ~ '^[+]?[0-9]{1,15}$') not valid;
commit;
