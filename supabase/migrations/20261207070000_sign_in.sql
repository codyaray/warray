-- There is sign-in now, so nothing needs to list every organization: the app asks only for one address's memberships
-- (app.memberships_for). Removing the list means the lookup login cannot learn other organizations' ids.
drop function app.list_orgs();
