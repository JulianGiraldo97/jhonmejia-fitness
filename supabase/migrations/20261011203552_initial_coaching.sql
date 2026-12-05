-- Fitness Coach: database and private Storage. No demo accounts or client data.
create schema if not exists private;
revoke all on schema private from public;
grant usage on schema private to authenticated, service_role;
create table public.profiles (
 id uuid primary key references auth.users(id) on delete cascade,
 email text not null, full_name text not null default '',
 role text not null default 'client' check(role in ('superadmin','coach','client')),
 status text not null default 'active' check(status in ('active','paused','archived')),
 timezone text not null default 'Europe/Madrid', phone text not null default '',
 created_at timestamptz not null default now()
);
create table public.clients (
 id uuid primary key default gen_random_uuid(), user_id uuid unique references public.profiles(id) on delete set null,
 coach_id uuid not null references public.profiles(id), full_name text not null, email text not null unique,
 status text not null default 'invited' check(status in ('invited','active','paused','archived')),
 details jsonb not null default '{}'::jsonb, referral_code text not null unique default upper(substr(replace(gen_random_uuid()::text,'-',''),1,8)),
 created_at timestamptz not null default now()
);
create table public.library_items (
 id uuid primary key default gen_random_uuid(), coach_id uuid not null references public.profiles(id),
 kind text not null check(kind in ('exercise','training_template','nutrition_template','academy')),
 title text not null, category text not null default '', description text not null default '',
 video_url text not null default '', published boolean not null default false,
 audience text not null default 'all' check(audience in ('all','selected')),
 data jsonb not null default '{}'::jsonb, created_at timestamptz not null default now()
);
create table public.academy_assignments (
 id uuid primary key default gen_random_uuid(), item_id uuid not null references public.library_items(id) on delete cascade,
 client_id uuid not null references public.clients(id) on delete cascade, unique(item_id,client_id)
);
create table public.plans (
 id uuid primary key default gen_random_uuid(), client_id uuid not null references public.clients(id) on delete cascade,
 coach_id uuid not null references public.profiles(id), template_id uuid references public.library_items(id) on delete set null,
 kind text not null check(kind in ('training','nutrition')), title text not null,
 starts_on date not null, ends_on date not null, data jsonb not null,
 replaces_id uuid references public.plans(id), active boolean not null default true,
 created_at timestamptz not null default now(), check(ends_on>=starts_on)
);
create table public.activity_logs (
 id uuid primary key default gen_random_uuid(), client_id uuid not null references public.clients(id) on delete cascade,
 plan_id uuid not null references public.plans(id), day date not null,
 kind text not null check(kind in ('workout','meal')), item_key text not null,
 completed boolean not null default false, data jsonb not null default '{}'::jsonb,
 updated_at timestamptz not null default now(), unique(client_id,plan_id,day,kind,item_key)
);
create table public.measurements (
 id uuid primary key default gen_random_uuid(), client_id uuid not null references public.clients(id) on delete cascade,
 day date not null, weight numeric check(weight>0 and weight<600), body_fat numeric check(body_fat>=0 and body_fat<=100),
 muscle numeric check(muscle>0 and muscle<600), chest numeric, waist numeric, hip numeric, arm numeric, leg numeric,
 created_at timestamptz not null default now(), unique(client_id,day)
);
create table public.check_ins (
 id uuid primary key default gen_random_uuid(), client_id uuid not null references public.clients(id) on delete cascade,
 day date not null, energy integer not null check(energy between 1 and 5), sleep numeric not null check(sleep between 0 and 24),
 comments text not null default '', response text not null default '', reviewed_at timestamptz,
 created_at timestamptz not null default now(), unique(client_id,day)
);
create table public.coach_notes (
 id uuid primary key default gen_random_uuid(), client_id uuid not null references public.clients(id) on delete cascade,
 author_id uuid not null references public.profiles(id), body text not null, created_at timestamptz not null default now()
);
create table public.messages (
 id uuid primary key default gen_random_uuid(), client_id uuid not null references public.clients(id) on delete cascade,
 sender_id uuid not null references public.profiles(id), body text not null check(length(body) between 1 and 5000),
 read_at timestamptz, created_at timestamptz not null default now()
);
create table public.ai_conversations (
 id uuid primary key default gen_random_uuid(), client_id uuid not null unique references public.clients(id) on delete cascade,
 created_at timestamptz not null default now()
);
create table public.ai_messages (
 id uuid primary key default gen_random_uuid(), conversation_id uuid not null references public.ai_conversations(id) on delete cascade,
 role text not null check(role in ('user','assistant')), content text not null,
 status text not null default 'complete' check(status in ('pending','complete','failed')),
 tokens integer not null default 0, created_at timestamptz not null default now()
);
create table public.payments (
 id uuid primary key default gen_random_uuid(), client_id uuid not null references public.clients(id) on delete cascade,
 title text not null, amount bigint not null check(amount>0), currency text not null default 'COP', due_on date not null,
 status text not null default 'pending' check(status in ('pending','review','paid','rejected')),
 response text not null default '', paid_at timestamptz, created_at timestamptz not null default now()
);
create table public.referrals (
 id uuid primary key default gen_random_uuid(), client_id uuid not null references public.clients(id) on delete cascade,
 referred_client_id uuid unique references public.clients(id) on delete set null,
 name text not null, status text not null default 'invited' check(status in ('invited','converted','rewarded')),
 reward text not null default '', created_at timestamptz not null default now(), check(client_id<>referred_client_id)
);
create table public.support_tickets (
 id uuid primary key default gen_random_uuid(), client_id uuid not null references public.clients(id) on delete cascade,
 title text not null, body text not null, status text not null default 'open' check(status in ('open','closed')),
 response text not null default '', created_at timestamptz not null default now()
);
create table public.files (
 id uuid primary key default gen_random_uuid(), client_id uuid references public.clients(id) on delete cascade,
 library_id uuid references public.library_items(id) on delete cascade, plan_id uuid references public.plans(id) on delete cascade,
 payment_id uuid references public.payments(id) on delete cascade,
 uploaded_by uuid not null references public.profiles(id), path text not null unique, name text not null,
 kind text not null check(kind in ('photo','pdf','receipt')), pose text check(pose in ('front','side','back')),
 day date not null default current_date, created_at timestamptz not null default now(),
 check((client_id is not null)::integer+(library_id is not null)::integer=1),
 check(kind<>'photo' or (client_id is not null and pose is not null)),
 check(kind<>'receipt' or payment_id is not null)
);
create table public.academy_progress (
 id uuid primary key default gen_random_uuid(), client_id uuid not null references public.clients(id) on delete cascade,
 item_id uuid not null references public.library_items(id) on delete cascade,
 favorite boolean not null default false, watched boolean not null default false, unique(client_id,item_id)
);
create table public.notifications (
 id uuid primary key default gen_random_uuid(), user_id uuid not null references public.profiles(id) on delete cascade,
 title text not null, body text not null default '', href text not null default '/app', read_at timestamptz,
 created_at timestamptz not null default now()
);
create table public.invitations (
 id uuid primary key default gen_random_uuid(), client_id uuid references public.clients(id) on delete cascade,
 user_id uuid not null references public.profiles(id) on delete cascade, email text not null,
 created_by uuid not null references public.profiles(id), intended_role text not null check(intended_role in ('coach','client')),
 status text not null default 'pending' check(status in ('pending','accepted','revoked')),
 created_at timestamptz not null default now()
);
create table public.app_settings (
 id integer primary key default 1 check(id=1), brand_name text not null default 'Jhon Mejía',
 tagline text not null default 'Hagamos que las cosas pasen.', ai_instructions text not null default 'Habla con cercanía, claridad y motivación. Responde en español.',
 ai_daily_limit integer not null default 30 check(ai_daily_limit between 0 and 200),
 referral_reward text not null default '', support_email text not null default ''
);
insert into public.app_settings(id) values(1);
create function private.current_role() returns text language sql stable security definer set search_path='' as $$
 select role from public.profiles where id=(select auth.uid()) and status='active'
$$;
create function private.is_staff() returns boolean language sql stable security definer set search_path='' as $$
 select coalesce(private.current_role() in ('coach','superadmin'),false)
$$;
create function private.can_access_client(cid uuid) returns boolean language sql stable security definer set search_path='' as $$
 select coalesce(exists(select 1 from public.clients c where c.id=cid and (
 private.current_role()='superadmin' or (private.current_role()='coach' and c.coach_id=(select auth.uid())) or
 (private.current_role()='client' and c.user_id=(select auth.uid()) and c.status='active'))),false)
$$;
create function private.can_read_library(lid uuid) returns boolean language sql stable security definer set search_path='' as $$
 select exists (
   select 1 from public.library_items l where l.id=lid and (
     private.current_role()='superadmin'
     or (private.current_role()='coach' and l.coach_id=(select auth.uid()))
     or (private.current_role()='client' and l.published and exists (
       select 1 from public.clients c
       where c.user_id=(select auth.uid()) and c.status='active' and c.coach_id=l.coach_id
       and (l.kind='exercise' or (l.kind='academy' and (
         l.audience='all' or exists (
           select 1 from public.academy_assignments a where a.item_id=l.id and a.client_id=c.id
         )
       )))
     ))
   )
 )
$$;
create function private.handle_new_user() returns trigger language plpgsql security definer set search_path='' as $$
 begin insert into public.profiles(id,email,full_name) values(new.id,new.email,coalesce(new.raw_user_meta_data->>'full_name','')); return new; end
$$;
create trigger on_auth_user_created after insert on auth.users for each row execute function private.handle_new_user();
create function private.guard_client_changes() returns trigger language plpgsql set search_path='' as $$
 begin
 if (select auth.role())='authenticated' and not private.is_staff() and (to_jsonb(new)-'details') is distinct from (to_jsonb(old)-'details') then raise exception 'Only profile details may be changed'; end if;
 return new; end
$$;
create trigger guard_client_changes before update on public.clients for each row execute function private.guard_client_changes();
create function private.guard_check_in() returns trigger language plpgsql set search_path='' as $$
 begin
 if (select auth.role())='authenticated' and not private.is_staff() and (new.response is distinct from old.response or new.reviewed_at is distinct from old.reviewed_at) then raise exception 'Coach fields are protected'; end if;
 return new; end
$$;
create trigger guard_check_in before update on public.check_ins for each row execute function private.guard_check_in();
create function private.guard_ticket() returns trigger language plpgsql set search_path='' as $$
 begin
 if (select auth.role())='authenticated' and not private.is_staff() and (new.response is distinct from old.response or new.status is distinct from old.status) then raise exception 'Staff fields are protected'; end if;
 return new; end
$$;
create trigger guard_ticket before update on public.support_tickets for each row execute function private.guard_ticket();
create function private.valid_client_object(object_name text) returns boolean language plpgsql stable security definer set search_path='' as $$
 declare prefix text; begin
 prefix=split_part(object_name,'/',1);
 if prefix='library' then return private.can_read_library(split_part(object_name,'/',2)::uuid); end if;
 return private.can_access_client(prefix::uuid);
 exception when invalid_text_representation then return false; end
$$;
revoke all on all functions in schema private from public, anon;
grant execute on all functions in schema private to authenticated, service_role;
grant select,insert,update,delete on all tables in schema public to authenticated;
revoke update on public.profiles from authenticated;
grant update(full_name,timezone,phone) on public.profiles to authenticated;
alter table public.profiles enable row level security;
alter table public.clients enable row level security;
alter table public.library_items enable row level security;
alter table public.academy_assignments enable row level security;
alter table public.plans enable row level security;
alter table public.activity_logs enable row level security;
alter table public.measurements enable row level security;
alter table public.check_ins enable row level security;
alter table public.coach_notes enable row level security;
alter table public.messages enable row level security;
alter table public.ai_conversations enable row level security;
alter table public.ai_messages enable row level security;
alter table public.payments enable row level security;
alter table public.referrals enable row level security;
alter table public.support_tickets enable row level security;
alter table public.files enable row level security;
alter table public.academy_progress enable row level security;
alter table public.notifications enable row level security;
alter table public.invitations enable row level security;
alter table public.app_settings enable row level security;

create policy profiles_read on public.profiles for select to authenticated using(id=(select auth.uid()) or private.current_role()='superadmin' or (private.current_role()='coach' and (id in (select user_id from public.clients where coach_id=(select auth.uid())) or role='coach')));
create policy profiles_update on public.profiles for update to authenticated using(id=(select auth.uid()) and private.current_role() is not null) with check(id=(select auth.uid()));
create policy clients_read on public.clients for select to authenticated using(private.can_access_client(id));
create policy clients_insert on public.clients for insert to authenticated with check(private.current_role()='superadmin' or (private.current_role()='coach' and coach_id=(select auth.uid())));
create policy clients_update on public.clients for update to authenticated using(private.can_access_client(id)) with check(private.can_access_client(id));
create policy clients_delete on public.clients for delete to authenticated using(private.is_staff() and private.can_access_client(id));
create policy library_read on public.library_items for select to authenticated using(private.can_read_library(id));
create policy library_write on public.library_items for all to authenticated using(private.current_role()='superadmin' or (private.current_role()='coach' and coach_id=(select auth.uid()))) with check(private.current_role()='superadmin' or (private.current_role()='coach' and coach_id=(select auth.uid())));
create policy assignments_read on public.academy_assignments for select to authenticated using(private.can_access_client(client_id));
create policy assignments_write on public.academy_assignments for all to authenticated using(private.is_staff() and private.can_access_client(client_id) and private.can_read_library(item_id)) with check(private.is_staff() and private.can_access_client(client_id) and private.can_read_library(item_id));
create policy plans_read on public.plans for select to authenticated using(private.can_access_client(client_id));
create policy plans_staff_write on public.plans for all to authenticated using(private.is_staff() and private.can_access_client(client_id)) with check(private.is_staff() and private.can_access_client(client_id));
create policy payments_read on public.payments for select to authenticated using(private.can_access_client(client_id));
create policy payments_staff_write on public.payments for all to authenticated using(private.is_staff() and private.can_access_client(client_id)) with check(private.is_staff() and private.can_access_client(client_id));
create policy referrals_read on public.referrals for select to authenticated using(private.can_access_client(client_id));
create policy referrals_staff_write on public.referrals for all to authenticated using(private.is_staff() and private.can_access_client(client_id)) with check(private.is_staff() and private.can_access_client(client_id));
create policy activity_logs_access on public.activity_logs for all to authenticated using(private.can_access_client(client_id)) with check(private.can_access_client(client_id) and exists(select 1 from public.plans p where p.id=plan_id and p.client_id=activity_logs.client_id));
create policy measurements_access on public.measurements for all to authenticated using(private.can_access_client(client_id)) with check(private.can_access_client(client_id));
create policy check_ins_access on public.check_ins for all to authenticated using(private.can_access_client(client_id)) with check(private.can_access_client(client_id));
create policy support_tickets_access on public.support_tickets for all to authenticated using(private.can_access_client(client_id)) with check(private.can_access_client(client_id));
create policy academy_progress_access on public.academy_progress for all to authenticated using(private.can_access_client(client_id)) with check(private.can_access_client(client_id) and private.can_read_library(item_id));

create policy notes_staff on public.coach_notes for all to authenticated using(private.is_staff() and private.can_access_client(client_id)) with check(private.is_staff() and author_id=(select auth.uid()) and private.can_access_client(client_id));
create policy messages_read on public.messages for select to authenticated using(private.can_access_client(client_id));
create policy messages_insert on public.messages for insert to authenticated with check(sender_id=(select auth.uid()) and private.can_access_client(client_id));
create policy messages_mark_read on public.messages for update to authenticated using(sender_id<>(select auth.uid()) and private.can_access_client(client_id)) with check(sender_id<>(select auth.uid()) and private.can_access_client(client_id));
revoke update on public.messages from authenticated;
grant update(read_at) on public.messages to authenticated;
create policy ai_conversations_read on public.ai_conversations for select to authenticated using(private.can_access_client(client_id));
create policy ai_messages_read on public.ai_messages for select to authenticated using(exists(select 1 from public.ai_conversations c where c.id=conversation_id and private.can_access_client(c.client_id)));
create policy files_read on public.files for select to authenticated using((client_id is not null and private.can_access_client(client_id)) or (library_id is not null and private.can_read_library(library_id)));
create policy files_insert on public.files for insert to authenticated with check(uploaded_by=(select auth.uid()) and ((client_id is not null and private.can_access_client(client_id) and path like client_id::text||'/%') or (library_id is not null and private.is_staff() and private.can_read_library(library_id) and path like 'library/'||library_id::text||'/%')) and (payment_id is null or exists(select 1 from public.payments p where p.id=payment_id and p.client_id=files.client_id)) and (plan_id is null or exists(select 1 from public.plans p where p.id=plan_id and p.client_id=files.client_id)));
create policy files_delete on public.files for delete to authenticated using((uploaded_by=(select auth.uid()) or private.is_staff()) and ((client_id is not null and private.can_access_client(client_id)) or (library_id is not null and private.can_read_library(library_id))));
create policy notifications_read on public.notifications for select to authenticated using(user_id=(select auth.uid()));
create policy notifications_update on public.notifications for update to authenticated using(user_id=(select auth.uid())) with check(user_id=(select auth.uid()));
revoke update on public.notifications from authenticated;
grant update(read_at) on public.notifications to authenticated;
create policy invitations_read on public.invitations for select to authenticated using(private.current_role()='superadmin' or (private.is_staff() and created_by=(select auth.uid())));
create policy settings_read on public.app_settings for select to authenticated using(private.current_role() is not null);
create policy settings_update on public.app_settings for update to authenticated using(private.current_role()='superadmin') with check(private.current_role()='superadmin');
-- Atomic revisions: the previous plan remains readable for historical logs.
create function public.assign_plan(p_client_id uuid,p_kind text,p_title text,p_start date,p_end date,p_data jsonb,p_template_id uuid default null,p_replaces_id uuid default null) returns uuid language plpgsql security invoker set search_path='' as $$
 declare new_id uuid; owner_id uuid; begin
 if not private.is_staff() or not private.can_access_client(p_client_id) then raise exception 'Forbidden'; end if;
 select coach_id into owner_id from public.clients where id=p_client_id;
 if p_replaces_id is not null then
   if not exists(select 1 from public.plans where id=p_replaces_id and client_id=p_client_id and kind=p_kind) then raise exception 'Invalid revision'; end if;
   update public.plans set active=false where id=p_replaces_id;
 end if;
 insert into public.plans(client_id,coach_id,kind,title,starts_on,ends_on,data,template_id,replaces_id) values(p_client_id,owner_id,p_kind,p_title,p_start,p_end,p_data,p_template_id,p_replaces_id) returning id into new_id;
 return new_id; end
$$;
revoke all on function public.assign_plan from public,anon;
grant execute on function public.assign_plan to authenticated;
-- Quota reservation is serialized per client; concurrent requests cannot bypass limits.
create function private.reserve_ai_message(p_client_id uuid,p_request_id uuid,p_content text) returns uuid language plpgsql security definer set search_path='' as $$
 declare cid uuid; lim integer; begin
 if not private.can_access_client(p_client_id) or private.current_role()<>'client' then raise exception 'Forbidden'; end if;
 perform pg_advisory_xact_lock(hashtextextended(p_client_id::text,0));
 if exists(select 1 from public.ai_messages m join public.ai_conversations c on c.id=m.conversation_id where m.id=p_request_id and c.client_id=p_client_id) then raise exception 'Duplicate request'; end if;
 select ai_daily_limit into lim from public.app_settings where id=1;
 if (select count(*) from public.ai_messages m join public.ai_conversations c on c.id=m.conversation_id where c.client_id=p_client_id and m.role='user' and m.created_at>=date_trunc('day',now()))>=lim then raise exception 'Daily limit reached'; end if;
 if exists(select 1 from public.ai_messages m join public.ai_conversations c on c.id=m.conversation_id where c.client_id=p_client_id and m.status='pending' and m.created_at>now()-interval '2 minutes') then raise exception 'A response is already running'; end if;
 insert into public.ai_conversations(client_id) values(p_client_id) on conflict(client_id) do update set client_id=excluded.client_id returning id into cid;
 insert into public.ai_messages(id,conversation_id,role,content,status) values(p_request_id,cid,'user',p_content,'pending');
 return cid; end
$$;
revoke all on function private.reserve_ai_message from public,anon;
grant execute on function private.reserve_ai_message to authenticated;
create function public.reserve_ai_message(p_client_id uuid,p_request_id uuid,p_content text) returns uuid language sql security invoker set search_path='' as $$ select private.reserve_ai_message(p_client_id,p_request_id,p_content) $$;
revoke all on function public.reserve_ai_message from public,anon;
grant execute on function public.reserve_ai_message to authenticated;
create function public.finish_ai_message(p_request_id uuid,p_conversation_id uuid,p_assistant_id uuid,p_content text,p_tokens integer) returns void language plpgsql security invoker set search_path='' as $$
 begin
 update public.ai_messages set status='complete' where id=p_request_id and conversation_id=p_conversation_id;
 insert into public.ai_messages(id,conversation_id,role,content,tokens) values(p_assistant_id,p_conversation_id,'assistant',p_content,p_tokens) on conflict(id) do nothing;
 end $$;
revoke all on function public.finish_ai_message from public,anon,authenticated;
grant execute on function public.finish_ai_message to service_role;
grant all on all tables in schema public to service_role;
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types) values('coach-private','coach-private',false,3145728,array['image/jpeg','image/png','image/webp','application/pdf']) on conflict(id) do nothing;
create policy private_files_read on storage.objects for select to authenticated using(bucket_id='coach-private' and private.valid_client_object(name));
create policy private_files_upload on storage.objects for insert to authenticated with check(bucket_id='coach-private' and private.valid_client_object(name) and (split_part(name,'/',1)<>'library' or private.is_staff()));
create policy private_files_delete on storage.objects for delete to authenticated using(bucket_id='coach-private' and private.valid_client_object(name) and (owner_id=(select auth.uid())::text or private.is_staff()));
create index on public.clients(coach_id);
create index on public.plans(client_id,kind,starts_on);
create index on public.library_items(coach_id,kind);
create index on public.academy_assignments(client_id);
create index on public.activity_logs(plan_id);
create index on public.measurements(client_id);
create index on public.check_ins(client_id);
create index on public.coach_notes(client_id);
create index on public.messages(client_id,created_at);
create index on public.ai_messages(conversation_id,created_at);
create index on public.payments(client_id,due_on);
create index on public.referrals(client_id);
create index on public.support_tickets(client_id);
create index on public.files(client_id);
create index on public.files(library_id);
create index on public.academy_progress(item_id);
create index on public.notifications(user_id);
create index on public.invitations(created_by);
alter publication supabase_realtime add table public.messages, public.notifications;
