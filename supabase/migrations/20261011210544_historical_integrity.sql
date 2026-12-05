-- Preserve reviewed records; clients cannot forge staff-only fields at insertion.
create or replace function private.guard_check_in() returns trigger language plpgsql set search_path='' as $$
begin
 if (select auth.role())='authenticated' and not private.is_staff() then
   if tg_op='INSERT' then
     if new.response<>'' or new.reviewed_at is not null then raise exception 'Coach fields are protected'; end if;
   elsif old.reviewed_at is not null then raise exception 'Reviewed check-in is immutable';
   elsif tg_op='UPDATE' and (new.response is distinct from old.response or new.reviewed_at is distinct from old.reviewed_at) then raise exception 'Coach fields are protected';
   end if;
 end if;
 if tg_op='DELETE' then return old; end if;
 return new;
end $$;
drop trigger guard_check_in on public.check_ins;
create trigger guard_check_in before insert or update or delete on public.check_ins for each row execute function private.guard_check_in();
create or replace function private.guard_ticket() returns trigger language plpgsql set search_path='' as $$
begin
 if (select auth.role())='authenticated' and not private.is_staff() then
   if tg_op='INSERT' then
     if new.response<>'' or new.status<>'open' then raise exception 'Staff fields are protected'; end if;
   elsif new.response is distinct from old.response or new.status is distinct from old.status then raise exception 'Staff fields are protected'; end if;
 end if;
 return new;
end $$;
drop trigger guard_ticket on public.support_tickets;
create trigger guard_ticket before insert or update on public.support_tickets for each row execute function private.guard_ticket();

alter table public.plans add column superseded_on date;
-- An assignment is an independent immutable snapshot. Only validity/active fields may change.
create function private.guard_plan_snapshot() returns trigger language plpgsql set search_path='' as $$
begin
 if (to_jsonb(new)-'active'-'superseded_on') is distinct from (to_jsonb(old)-'active'-'superseded_on') then raise exception 'Create a revision instead of changing a plan snapshot'; end if;
 return new;
end $$;
create trigger guard_plan_snapshot before update on public.plans for each row execute function private.guard_plan_snapshot();
create or replace function public.assign_plan(p_client_id uuid,p_kind text,p_title text,p_start date,p_end date,p_data jsonb,p_template_id uuid default null,p_replaces_id uuid default null) returns uuid language plpgsql security invoker set search_path='' as $$
declare new_id uuid; owner_id uuid; begin
 if not private.is_staff() or not private.can_access_client(p_client_id) then raise exception 'Forbidden'; end if;
 if p_end<p_start or p_kind not in ('training','nutrition') or length(p_title) not between 1 and 150
   or jsonb_typeof(p_data->'days') is distinct from 'array' or jsonb_array_length(p_data->'days')<>7 then raise exception 'Invalid plan'; end if;
 perform pg_advisory_xact_lock(hashtextextended(p_client_id::text||p_kind,0));
 select coach_id into owner_id from public.clients where id=p_client_id;
 if p_template_id is not null and not exists(select 1 from public.library_items where id=p_template_id and kind=p_kind||'_template' and coach_id=owner_id) then raise exception 'Invalid template'; end if;
 if p_replaces_id is not null and not exists(select 1 from public.plans where id=p_replaces_id and client_id=p_client_id and kind=p_kind and starts_on<=p_start) then raise exception 'Invalid revision'; end if;
 -- Close overlapping current plans at the start of the new assignment, without deleting snapshots or logs.
 update public.plans set active=false, superseded_on=p_start
 where client_id=p_client_id and kind=p_kind and active and starts_on<=p_end and ends_on>=p_start;
 insert into public.plans(client_id,coach_id,kind,title,starts_on,ends_on,data,template_id,replaces_id)
 values(p_client_id,owner_id,p_kind,p_title,p_start,p_end,p_data,p_template_id,p_replaces_id) returning id into new_id;
 return new_id; end
$$;
-- Direct RPC calls receive the same input limits as the server endpoint.
create or replace function public.reserve_ai_message(p_client_id uuid,p_request_id uuid,p_content text) returns uuid language plpgsql security invoker set search_path='' as $$
begin
 if length(trim(p_content)) not between 1 and 3000 then raise exception 'Invalid content'; end if;
 return private.reserve_ai_message(p_client_id,p_request_id,p_content);
end $$;
-- A receipt and its review state change commit together. Paid charges cannot be reopened by uploads.
create function private.receipt_review() returns trigger language plpgsql security definer set search_path='' as $$
begin
 if new.kind='receipt' then
   perform 1 from public.payments where id=new.payment_id and client_id=new.client_id and status<>'paid' for update;
   if not found then raise exception 'Payment does not accept receipts'; end if;
   update public.payments set status='review',response='',paid_at=null where id=new.payment_id;
 end if;
 return new;
end $$;
create trigger receipt_review before insert on public.files for each row execute function private.receipt_review();

-- Notifications are created by database events, never by client-supplied recipient IDs.
create function private.notify_coaching_event() returns trigger language plpgsql security definer set search_path='' as $$
declare c public.clients; recipient uuid; heading text; route text; actor uuid; begin
 select * into c from public.clients where id=new.client_id;
 actor=(select auth.uid());
 if tg_table_name='messages' then
   recipient=case when new.sender_id=c.user_id then c.coach_id else c.user_id end;
   heading='Tienes un mensaje nuevo';route='mensajes';
 elsif tg_table_name='plans' then
   recipient=c.user_id;heading='Tu plan ha sido actualizado';route=case when new.kind='training' then 'entrenamiento' else 'alimentacion' end;
 elsif tg_table_name='check_ins' then
   recipient=case when tg_op='INSERT' then c.coach_id else c.user_id end;
   heading=case when tg_op='INSERT' then 'Revisión semanal pendiente' else 'Jhon respondió tu revisión' end;route='seguimiento';
   if tg_op='UPDATE' and new.response is not distinct from old.response then return new; end if;
 elsif tg_table_name='payments' then
   recipient=case when new.status='review' then c.coach_id else c.user_id end;
   heading=case when new.status='review' then 'Comprobante pendiente de revisión' else 'Actualización de tus pagos' end;route='pagos';
   if tg_op='UPDATE' and new.status is not distinct from old.status then return new; end if;
 elsif tg_table_name='support_tickets' then
   recipient=case when tg_op='INSERT' then c.coach_id else c.user_id end;
   heading=case when tg_op='INSERT' then 'Nueva solicitud de soporte' else 'Tu solicitud tiene una respuesta' end;route='soporte';
   if tg_op='UPDATE' and new.response is not distinct from old.response then return new; end if;
 end if;
 if recipient is not null and recipient is distinct from actor then
   insert into public.notifications(user_id,title,body,href) values(recipient,heading,c.full_name,
     case when recipient=c.user_id then '/app/'||route else '/admin/'||route||'?cliente='||c.id::text end);
 end if;
 return new;
end $$;
create trigger notify_message after insert on public.messages for each row execute function private.notify_coaching_event();
create trigger notify_plan after insert on public.plans for each row execute function private.notify_coaching_event();
create trigger notify_checkin after insert or update on public.check_ins for each row execute function private.notify_coaching_event();
create trigger notify_payment after insert or update on public.payments for each row execute function private.notify_coaching_event();
create trigger notify_ticket after insert or update on public.support_tickets for each row execute function private.notify_coaching_event();
revoke all on function private.guard_plan_snapshot(),private.receipt_review(),private.notify_coaching_event() from public,anon;
-- Index foreign keys used in policy checks and cascade deletions.
create index on public.plans(coach_id);
create index on public.plans(template_id);
create index on public.plans(replaces_id);
create index on public.coach_notes(author_id);
create index on public.messages(sender_id);
create index on public.files(plan_id);
create index on public.files(payment_id);
create index on public.files(uploaded_by);
create index on public.invitations(user_id);
-- Prevent logs that point at a plan of the wrong kind or outside its effective dates.
create function private.validate_activity_log() returns trigger language plpgsql set search_path='' as $$
declare p public.plans; items jsonb; begin
 select * into p from public.plans where id=new.plan_id and client_id=new.client_id;
 if not found or new.day<p.starts_on or new.day>p.ends_on or (p.superseded_on is not null and new.day>=p.superseded_on)
   or (new.kind='workout' and p.kind<>'training') or (new.kind='meal' and p.kind<>'nutrition') then raise exception 'Plan is not effective for this log'; end if;
 select d->'items' into items from jsonb_array_elements(p.data->'days') d where (d->>'day')::integer=extract(isodow from new.day)::integer;
 if coalesce(jsonb_array_length(items),0)=0 then raise exception 'No activities scheduled'; end if;
 if new.kind='workout' and new.item_key<>'session' then raise exception 'Invalid session key'; end if;
 if new.kind='meal' and not exists(select 1 from jsonb_array_elements(items) i where i->>'id'=new.item_key) then raise exception 'Invalid meal key'; end if;
 return new;
end $$;
create trigger validate_activity_log before insert or update on public.activity_logs for each row execute function private.validate_activity_log();
revoke all on function private.validate_activity_log() from public,anon;
