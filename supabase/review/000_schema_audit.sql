-- READ ONLY. Run the ENTIRE file in the Supabase SQL editor before reviewing 001/002.
-- One query, one row, one JSON document: a CSV export includes every audit section.
-- Contains schema metadata, not member records, credentials or invitation tokens.
-- Review function bodies locally before sharing if your own SQL embeds secrets.
select jsonb_build_object(
  'columns', coalesce((
    select jsonb_agg(to_jsonb(x) order by x.table_name,x.ordinal_position)
    from (
      select table_name,column_name,ordinal_position,data_type,udt_name,is_nullable,column_default
      from information_schema.columns where table_schema='public'
    ) x
  ), '[]'::jsonb),
  'policies', coalesce((
    select jsonb_agg(to_jsonb(x) order by x.schemaname,x.tablename,x.policyname)
    from (
      select schemaname,tablename,policyname,permissive,roles,cmd,qual,with_check
      from pg_policies where schemaname in ('public','storage')
    ) x
  ), '[]'::jsonb),
  'table_security', coalesce((
    select jsonb_agg(to_jsonb(x) order by x.table_name)
    from (
      select c.relname as table_name,c.relrowsecurity as rls_enabled,c.relforcerowsecurity as rls_forced
      from pg_class c join pg_namespace n on n.oid=c.relnamespace
      where n.nspname='public' and c.relkind in ('r','p')
    ) x
  ), '[]'::jsonb),
  'functions', coalesce((
    select jsonb_agg(to_jsonb(x) order by x.function_name,x.arguments)
    from (
      select p.proname as function_name,pg_get_function_identity_arguments(p.oid) as arguments,
        p.prosecdef as security_definer,p.proconfig as configuration,p.proacl as privileges,
        pg_get_userbyid(p.proowner) as owner,pg_get_functiondef(p.oid) as definition
      from pg_proc p join pg_namespace n on n.oid=p.pronamespace
      where n.nspname='public' and p.prokind in ('f','p')
    ) x
  ), '[]'::jsonb),
  'constraints', coalesce((
    select jsonb_agg(to_jsonb(x) order by x.table_name,x.constraint_name)
    from (
      select c.relname as table_name,k.conname as constraint_name,k.contype as constraint_type,
        pg_get_constraintdef(k.oid,true) as definition
      from pg_constraint k join pg_class c on c.oid=k.conrelid
      join pg_namespace n on n.oid=c.relnamespace where n.nspname='public'
    ) x
  ), '[]'::jsonb),
  'extensions', coalesce((
    select jsonb_agg(to_jsonb(x) order by x.extension_name)
    from (
      select e.extname as extension_name,n.nspname as extension_schema
      from pg_extension e join pg_namespace n on n.oid=e.extnamespace
    ) x
  ), '[]'::jsonb),
  'table_grants', coalesce((
    select jsonb_agg(to_jsonb(x) order by x.table_name,x.grantee,x.privilege_type)
    from (
      select table_name,grantee,privilege_type from information_schema.role_table_grants
      where table_schema='public' and grantee in ('anon','authenticated','PUBLIC')
    ) x
  ), '[]'::jsonb),
  'views', coalesce((
    select jsonb_agg(to_jsonb(x) order by x.view_name)
    from (
      select v.viewname as view_name,v.definition,c.reloptions as options
      from pg_views v join pg_namespace n on n.nspname=v.schemaname
      join pg_class c on c.relnamespace=n.oid and c.relname=v.viewname
      where v.schemaname='public'
    ) x
  ), '[]'::jsonb),
  'triggers', coalesce((
    select jsonb_agg(to_jsonb(x) order by x.event_object_table,x.trigger_name,x.event_manipulation)
    from (
      select event_object_table,trigger_name,action_timing,event_manipulation,action_statement
      from information_schema.triggers where trigger_schema='public'
    ) x
  ), '[]'::jsonb)
) as schema_audit;
