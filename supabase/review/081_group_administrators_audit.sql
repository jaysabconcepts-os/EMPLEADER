-- Read-only. No member identities or message bodies.
select
 (select relrowsecurity from pg_class where oid=to_regclass('public.em_group_administrators')) as group_admin_rls,
 not has_table_privilege('authenticated','public.em_group_administrators','SELECT') as raw_assignments_hidden,
 to_regprocedure('public.em_group_admins(uuid)') is not null as management_read_rpc,
 to_regprocedure('public.em_set_group_admin(uuid,uuid,boolean)') is not null as assignment_rpc,
 not has_function_privilege('anon','public.em_set_group_admin(uuid,uuid,boolean)','EXECUTE') as anonymous_assignment_denied,
 not has_function_privilege('authenticated','em_private.group_admin(uuid,uuid)','EXECUTE') as private_helper_hidden,
 (select count(*) from public.em_group_administrators admin join public.group_members gm on gm.id=admin.membership_id join public.groups g on g.id=gm.group_id join public.members m on m.id=gm.member_id where g.community_id<>m.community_id or g.workspace_id<>m.workspace_id or gm.workspace_id<>m.workspace_id) as assignment_scope_mismatches,
 (select count(*) from public.em_group_administrators) as assignments;
