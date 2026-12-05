-- Avoid redundant SELECT policies while preserving the same staff write permissions.
create index invitations_client_id_idx on public.invitations(client_id);

drop policy library_write on public.library_items;
create policy library_write_insert on public.library_items for insert to authenticated with check(private.current_role()='superadmin' or (private.current_role()='coach' and coach_id=(select auth.uid())));
create policy library_write_update on public.library_items for update to authenticated using(private.current_role()='superadmin' or (private.current_role()='coach' and coach_id=(select auth.uid()))) with check(private.current_role()='superadmin' or (private.current_role()='coach' and coach_id=(select auth.uid())));
create policy library_write_delete on public.library_items for delete to authenticated using(private.current_role()='superadmin' or (private.current_role()='coach' and coach_id=(select auth.uid())));

drop policy assignments_write on public.academy_assignments;
create policy assignments_write_insert on public.academy_assignments for insert to authenticated with check(private.is_staff() and private.can_access_client(client_id) and private.can_read_library(item_id));
create policy assignments_write_update on public.academy_assignments for update to authenticated using(private.is_staff() and private.can_access_client(client_id) and private.can_read_library(item_id)) with check(private.is_staff() and private.can_access_client(client_id) and private.can_read_library(item_id));
create policy assignments_write_delete on public.academy_assignments for delete to authenticated using(private.is_staff() and private.can_access_client(client_id) and private.can_read_library(item_id));

drop policy plans_staff_write on public.plans;
create policy plans_staff_write_insert on public.plans for insert to authenticated with check(private.is_staff() and private.can_access_client(client_id));
create policy plans_staff_write_update on public.plans for update to authenticated using(private.is_staff() and private.can_access_client(client_id)) with check(private.is_staff() and private.can_access_client(client_id));
create policy plans_staff_write_delete on public.plans for delete to authenticated using(private.is_staff() and private.can_access_client(client_id));

drop policy payments_staff_write on public.payments;
create policy payments_staff_write_insert on public.payments for insert to authenticated with check(private.is_staff() and private.can_access_client(client_id));
create policy payments_staff_write_update on public.payments for update to authenticated using(private.is_staff() and private.can_access_client(client_id)) with check(private.is_staff() and private.can_access_client(client_id));
create policy payments_staff_write_delete on public.payments for delete to authenticated using(private.is_staff() and private.can_access_client(client_id));

drop policy referrals_staff_write on public.referrals;
create policy referrals_staff_write_insert on public.referrals for insert to authenticated with check(private.is_staff() and private.can_access_client(client_id));
create policy referrals_staff_write_update on public.referrals for update to authenticated using(private.is_staff() and private.can_access_client(client_id)) with check(private.is_staff() and private.can_access_client(client_id));
create policy referrals_staff_write_delete on public.referrals for delete to authenticated using(private.is_staff() and private.can_access_client(client_id));
