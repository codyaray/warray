-- Names for the AppFolio property groups that have been imported, and which one the dashboards open on.
-- Entered in the local database, not in the repo; a group with no row here is shown as "Property group <id>".
create table app.property_groups (
  group_id   bigint primary key,
  name       text not null,
  is_default boolean not null default false
);
create unique index property_groups_one_default on app.property_groups (is_default) where is_default;
alter table app.property_groups enable row level security;
revoke all on app.property_groups from anon, authenticated;
