select
  trigger_name,
  event_object_schema,
  event_object_table,
  action_statement
from information_schema.triggers
where (
    event_object_schema = 'auth'
    and event_object_table = 'users'
  )
  or (
    event_object_schema = 'public'
    and event_object_table = 'profiles'
  )
order by event_object_schema, event_object_table, trigger_name;

select
  count(*) as auth_user_count,
  count(p.id) as profile_count
from auth.users u
left join public.profiles p on p.id = u.id;
