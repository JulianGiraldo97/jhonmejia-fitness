PRAGMA foreign_keys = ON;
CREATE TABLE migration_state(id INTEGER PRIMARY KEY CHECK(id=1),importing INTEGER NOT NULL DEFAULT 0,source_hash TEXT);
INSERT INTO migration_state(id) VALUES(1);
CREATE TABLE user_changes(user_id TEXT PRIMARY KEY REFERENCES profiles(id) ON DELETE CASCADE,revision INTEGER NOT NULL DEFAULT 0);
-- Better Auth core schema. Credentials and sessions are never exposed through the app query API.
CREATE TABLE user (id TEXT PRIMARY KEY, name TEXT NOT NULL, email TEXT NOT NULL UNIQUE, emailVerified INTEGER NOT NULL DEFAULT 0, image TEXT, createdAt INTEGER NOT NULL, updatedAt INTEGER NOT NULL);
CREATE TABLE session (id TEXT PRIMARY KEY, expiresAt INTEGER NOT NULL, token TEXT NOT NULL UNIQUE, createdAt INTEGER NOT NULL, updatedAt INTEGER NOT NULL, ipAddress TEXT, userAgent TEXT, userId TEXT NOT NULL REFERENCES user(id) ON DELETE CASCADE);
CREATE INDEX session_user_idx ON session(userId);
CREATE TABLE account (id TEXT PRIMARY KEY, accountId TEXT NOT NULL, providerId TEXT NOT NULL, userId TEXT NOT NULL REFERENCES user(id) ON DELETE CASCADE, accessToken TEXT, refreshToken TEXT, idToken TEXT, accessTokenExpiresAt INTEGER, refreshTokenExpiresAt INTEGER, scope TEXT, password TEXT, createdAt INTEGER NOT NULL, updatedAt INTEGER NOT NULL);
CREATE INDEX account_user_idx ON account(userId);
CREATE UNIQUE INDEX account_credential_idx ON account(userId,providerId);
CREATE TABLE verification (id TEXT PRIMARY KEY, identifier TEXT NOT NULL, value TEXT NOT NULL, expiresAt INTEGER NOT NULL, createdAt INTEGER, updatedAt INTEGER);
CREATE INDEX verification_identifier_idx ON verification(identifier);
CREATE TABLE activation_tokens (hash TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES user(id) ON DELETE CASCADE, kind TEXT NOT NULL CHECK(kind IN ('invite','recovery')), expires_at INTEGER NOT NULL);
CREATE TABLE rate_limits (key TEXT PRIMARY KEY, attempts INTEGER NOT NULL DEFAULT 0, resets_at INTEGER NOT NULL);
CREATE TABLE ai_reservations (client_id TEXT PRIMARY KEY REFERENCES clients(id) ON DELETE CASCADE, day TEXT NOT NULL, used INTEGER NOT NULL, pending_until INTEGER NOT NULL DEFAULT 0, request_id TEXT NOT NULL DEFAULT '');

CREATE TABLE profiles (

 id text primary key references user(id) on delete cascade,
 email text not null, full_name text not null default '',
 role text not null default 'client' check(role in ('superadmin','coach','client')),
 status text not null default 'active' check(status in ('active','paused','archived')),
 timezone text not null default 'America/Bogota', phone text not null default '',
 created_at text not null default (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);

CREATE TABLE clients (

 id text primary key default (lower(hex(randomblob(4)))||'-'||lower(hex(randomblob(2)))||'-4'||substr(lower(hex(randomblob(2))),2)||'-a'||substr(lower(hex(randomblob(2))),2)||'-'||lower(hex(randomblob(6)))), user_id text unique references profiles(id) on delete set null,
 coach_id text not null references profiles(id), full_name text not null, email text not null unique,
 status text not null default 'invited' check(status in ('invited','active','paused','archived')),
 details text not null default '{}', referral_code text not null unique default (upper(hex(randomblob(4)))),
 created_at text not null default (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);

CREATE TABLE library_items (

 id text primary key default (lower(hex(randomblob(4)))||'-'||lower(hex(randomblob(2)))||'-4'||substr(lower(hex(randomblob(2))),2)||'-a'||substr(lower(hex(randomblob(2))),2)||'-'||lower(hex(randomblob(6)))), coach_id text not null references profiles(id),
 kind text not null check(kind in ('exercise','training_template','nutrition_template','academy')),
 title text not null, category text not null default '', description text not null default '',
 video_url text not null default '', published integer not null default false,
 audience text not null default 'all' check(audience in ('all','selected')),
 data text not null default '{}', created_at text not null default (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);

CREATE TABLE academy_assignments (

 id text primary key default (lower(hex(randomblob(4)))||'-'||lower(hex(randomblob(2)))||'-4'||substr(lower(hex(randomblob(2))),2)||'-a'||substr(lower(hex(randomblob(2))),2)||'-'||lower(hex(randomblob(6)))), item_id text not null references library_items(id) on delete cascade,
 client_id text not null references clients(id) on delete cascade, unique(item_id,client_id)
);

CREATE TABLE plans (

 id text primary key default (lower(hex(randomblob(4)))||'-'||lower(hex(randomblob(2)))||'-4'||substr(lower(hex(randomblob(2))),2)||'-a'||substr(lower(hex(randomblob(2))),2)||'-'||lower(hex(randomblob(6)))), client_id text not null references clients(id) on delete cascade,
 coach_id text not null references profiles(id), template_id text references library_items(id) on delete set null,
 kind text not null check(kind in ('training','nutrition')), title text not null,
 starts_on text not null, ends_on text not null, data text not null,
 replaces_id text references plans(id), active integer not null default true,
 created_at text not null default (strftime('%Y-%m-%dT%H:%M:%fZ','now')), superseded_on text, check(ends_on>=starts_on)
);

CREATE TABLE activity_logs (

 id text primary key default (lower(hex(randomblob(4)))||'-'||lower(hex(randomblob(2)))||'-4'||substr(lower(hex(randomblob(2))),2)||'-a'||substr(lower(hex(randomblob(2))),2)||'-'||lower(hex(randomblob(6)))), client_id text not null references clients(id) on delete cascade,
 plan_id text not null references plans(id), day text not null,
 kind text not null check(kind in ('workout','meal')), item_key text not null,
 completed integer not null default false, data text not null default '{}',
 updated_at text not null default (strftime('%Y-%m-%dT%H:%M:%fZ','now')), unique(client_id,plan_id,day,kind,item_key)
);

CREATE TABLE measurements (

 id text primary key default (lower(hex(randomblob(4)))||'-'||lower(hex(randomblob(2)))||'-4'||substr(lower(hex(randomblob(2))),2)||'-a'||substr(lower(hex(randomblob(2))),2)||'-'||lower(hex(randomblob(6)))), client_id text not null references clients(id) on delete cascade,
 day text not null, weight real check(weight>0 and weight<600), body_fat real check(body_fat>=0 and body_fat<=100),
 muscle real check(muscle>0 and muscle<600), chest real, waist real, hip real, arm real, leg real,
 created_at text not null default (strftime('%Y-%m-%dT%H:%M:%fZ','now')), unique(client_id,day)
);

CREATE TABLE check_ins (

 id text primary key default (lower(hex(randomblob(4)))||'-'||lower(hex(randomblob(2)))||'-4'||substr(lower(hex(randomblob(2))),2)||'-a'||substr(lower(hex(randomblob(2))),2)||'-'||lower(hex(randomblob(6)))), client_id text not null references clients(id) on delete cascade,
 day text not null, energy integer not null check(energy between 1 and 5), sleep real not null check(sleep between 0 and 24),
 comments text not null default '', response text not null default '', reviewed_at text,
 created_at text not null default (strftime('%Y-%m-%dT%H:%M:%fZ','now')), unique(client_id,day)
);

CREATE TABLE coach_notes (

 id text primary key default (lower(hex(randomblob(4)))||'-'||lower(hex(randomblob(2)))||'-4'||substr(lower(hex(randomblob(2))),2)||'-a'||substr(lower(hex(randomblob(2))),2)||'-'||lower(hex(randomblob(6)))), client_id text not null references clients(id) on delete cascade,
 author_id text not null references profiles(id), body text not null, created_at text not null default (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);

CREATE TABLE messages (

 id text primary key default (lower(hex(randomblob(4)))||'-'||lower(hex(randomblob(2)))||'-4'||substr(lower(hex(randomblob(2))),2)||'-a'||substr(lower(hex(randomblob(2))),2)||'-'||lower(hex(randomblob(6)))), client_id text not null references clients(id) on delete cascade,
 sender_id text not null references profiles(id), body text not null check(length(body) between 1 and 5000),
 read_at text, created_at text not null default (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);

CREATE TABLE ai_conversations (

 id text primary key default (lower(hex(randomblob(4)))||'-'||lower(hex(randomblob(2)))||'-4'||substr(lower(hex(randomblob(2))),2)||'-a'||substr(lower(hex(randomblob(2))),2)||'-'||lower(hex(randomblob(6)))), client_id text not null unique references clients(id) on delete cascade,
 created_at text not null default (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);

CREATE TABLE ai_messages (

 id text primary key default (lower(hex(randomblob(4)))||'-'||lower(hex(randomblob(2)))||'-4'||substr(lower(hex(randomblob(2))),2)||'-a'||substr(lower(hex(randomblob(2))),2)||'-'||lower(hex(randomblob(6)))), conversation_id text not null references ai_conversations(id) on delete cascade,
 role text not null check(role in ('user','assistant')), content text not null,
 status text not null default 'complete' check(status in ('pending','complete','failed')),
 tokens integer not null default 0, created_at text not null default (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);

CREATE TABLE payments (

 id text primary key default (lower(hex(randomblob(4)))||'-'||lower(hex(randomblob(2)))||'-4'||substr(lower(hex(randomblob(2))),2)||'-a'||substr(lower(hex(randomblob(2))),2)||'-'||lower(hex(randomblob(6)))), client_id text not null references clients(id) on delete cascade,
 title text not null, amount integer not null check(amount>0), currency text not null default 'COP', due_on text not null,
 status text not null default 'pending' check(status in ('pending','review','paid','rejected')),
 response text not null default '', paid_at text, created_at text not null default (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);

CREATE TABLE referrals (

 id text primary key default (lower(hex(randomblob(4)))||'-'||lower(hex(randomblob(2)))||'-4'||substr(lower(hex(randomblob(2))),2)||'-a'||substr(lower(hex(randomblob(2))),2)||'-'||lower(hex(randomblob(6)))), client_id text not null references clients(id) on delete cascade,
 referred_client_id text unique references clients(id) on delete set null,
 name text not null, status text not null default 'invited' check(status in ('invited','converted','rewarded')),
 reward text not null default '', created_at text not null default (strftime('%Y-%m-%dT%H:%M:%fZ','now')), check(client_id<>referred_client_id)
);

CREATE TABLE support_tickets (

 id text primary key default (lower(hex(randomblob(4)))||'-'||lower(hex(randomblob(2)))||'-4'||substr(lower(hex(randomblob(2))),2)||'-a'||substr(lower(hex(randomblob(2))),2)||'-'||lower(hex(randomblob(6)))), client_id text not null references clients(id) on delete cascade,
 title text not null, body text not null, status text not null default 'open' check(status in ('open','closed')),
 response text not null default '', created_at text not null default (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);

CREATE TABLE files (

 id text primary key default (lower(hex(randomblob(4)))||'-'||lower(hex(randomblob(2)))||'-4'||substr(lower(hex(randomblob(2))),2)||'-a'||substr(lower(hex(randomblob(2))),2)||'-'||lower(hex(randomblob(6)))), client_id text references clients(id) on delete cascade,
 library_id text references library_items(id) on delete cascade, plan_id text references plans(id) on delete cascade,
 payment_id text references payments(id) on delete cascade,
 uploaded_by text not null references profiles(id), path text not null unique, name text not null,
 kind text not null check(kind in ('photo','pdf','receipt')), pose text check(pose in ('front','side','back')),
 day text not null default (date('now')), created_at text not null default (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
 check((client_id is not null)+(library_id is not null)=1),
 check(kind<>'photo' or (client_id is not null and pose is not null)),
 check(kind<>'receipt' or payment_id is not null)
);

CREATE TABLE academy_progress (

 id text primary key default (lower(hex(randomblob(4)))||'-'||lower(hex(randomblob(2)))||'-4'||substr(lower(hex(randomblob(2))),2)||'-a'||substr(lower(hex(randomblob(2))),2)||'-'||lower(hex(randomblob(6)))), client_id text not null references clients(id) on delete cascade,
 item_id text not null references library_items(id) on delete cascade,
 favorite integer not null default false, watched integer not null default false, unique(client_id,item_id)
);

CREATE TABLE notifications (

 id text primary key default (lower(hex(randomblob(4)))||'-'||lower(hex(randomblob(2)))||'-4'||substr(lower(hex(randomblob(2))),2)||'-a'||substr(lower(hex(randomblob(2))),2)||'-'||lower(hex(randomblob(6)))), user_id text not null references profiles(id) on delete cascade,
 title text not null, body text not null default '', href text not null default '/app', read_at text,
 created_at text not null default (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);

CREATE TABLE invitations (

 id text primary key default (lower(hex(randomblob(4)))||'-'||lower(hex(randomblob(2)))||'-4'||substr(lower(hex(randomblob(2))),2)||'-a'||substr(lower(hex(randomblob(2))),2)||'-'||lower(hex(randomblob(6)))), client_id text references clients(id) on delete cascade,
 user_id text not null references profiles(id) on delete cascade, email text not null,
 created_by text not null references profiles(id), intended_role text not null check(intended_role in ('coach','client')),
 status text not null default 'pending' check(status in ('pending','accepted','revoked')),
 created_at text not null default (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);

CREATE TABLE app_settings (

 id integer primary key default 1 check(id=1), brand_name text not null default 'Jhon Mejía',
 tagline text not null default 'Hagamos que las cosas pasen.', ai_instructions text not null default 'Habla con cercanía, claridad y motivación. Responde en español.',
 ai_daily_limit integer not null default 30 check(ai_daily_limit between 0 and 200),
 referral_reward text not null default '', support_email text not null default ''
);

INSERT INTO app_settings(id) VALUES(1);
CREATE INDEX clients_coach_id_idx ON clients(coach_id);
CREATE INDEX plans_client_id_kind_starts_on_idx ON plans(client_id,kind,starts_on);
CREATE INDEX library_items_coach_id_kind_idx ON library_items(coach_id,kind);
CREATE INDEX academy_assignments_client_id_idx ON academy_assignments(client_id);
CREATE INDEX activity_logs_plan_id_idx ON activity_logs(plan_id);
CREATE INDEX measurements_client_id_idx ON measurements(client_id);
CREATE INDEX check_ins_client_id_idx ON check_ins(client_id);
CREATE INDEX coach_notes_client_id_idx ON coach_notes(client_id);
CREATE INDEX messages_client_id_created_at_idx ON messages(client_id,created_at);
CREATE INDEX ai_messages_conversation_id_created_at_idx ON ai_messages(conversation_id,created_at);
CREATE INDEX payments_client_id_due_on_idx ON payments(client_id,due_on);
CREATE INDEX referrals_client_id_idx ON referrals(client_id);
CREATE INDEX support_tickets_client_id_idx ON support_tickets(client_id);
CREATE INDEX files_client_id_idx ON files(client_id);
CREATE INDEX files_library_id_idx ON files(library_id);
CREATE INDEX academy_progress_item_id_idx ON academy_progress(item_id);
CREATE INDEX notifications_user_id_idx ON notifications(user_id);
CREATE INDEX invitations_created_by_idx ON invitations(created_by);
CREATE INDEX plans_coach_id_idx ON plans(coach_id);
CREATE INDEX plans_template_id_idx ON plans(template_id);
CREATE INDEX plans_replaces_id_idx ON plans(replaces_id);
CREATE INDEX coach_notes_author_id_idx ON coach_notes(author_id);
CREATE INDEX messages_sender_id_idx ON messages(sender_id);
CREATE INDEX files_plan_id_idx ON files(plan_id);
CREATE INDEX files_payment_id_idx ON files(payment_id);
CREATE INDEX files_uploaded_by_idx ON files(uploaded_by);
CREATE INDEX invitations_user_id_idx ON invitations(user_id);
CREATE INDEX invitations_client_id_idx ON invitations(client_id);

CREATE TRIGGER plans_immutable BEFORE UPDATE OF client_id,coach_id,template_id,kind,title,starts_on,ends_on,data,replaces_id,created_at ON plans WHEN (SELECT importing FROM migration_state WHERE id=1)=0 BEGIN SELECT RAISE(ABORT,'Create a revision instead of changing a plan snapshot'); END;
CREATE TRIGGER activity_effective BEFORE INSERT ON activity_logs WHEN (SELECT importing FROM migration_state WHERE id=1)=0 BEGIN
 SELECT CASE WHEN NOT EXISTS(SELECT 1 FROM plans p WHERE p.id=NEW.plan_id AND p.client_id=NEW.client_id AND NEW.day>=p.starts_on AND NEW.day<=p.ends_on AND (p.superseded_on IS NULL OR NEW.day<p.superseded_on) AND ((NEW.kind='workout' AND p.kind='training' AND NEW.item_key='session') OR (NEW.kind='meal' AND p.kind='nutrition')) AND EXISTS(SELECT 1 FROM json_each(p.data,'$.days') d WHERE json_extract(d.value,'$.day')=CASE strftime('%w',NEW.day) WHEN '0' THEN 7 ELSE CAST(strftime('%w',NEW.day) AS INTEGER) END AND json_array_length(d.value,'$.items')>0 AND (NEW.kind='workout' OR EXISTS(SELECT 1 FROM json_each(d.value,'$.items') i WHERE json_extract(i.value,'$.id')=NEW.item_key)))) THEN RAISE(ABORT,'Plan is not effective for this log') END;
END;
CREATE TRIGGER activity_effective_update BEFORE UPDATE ON activity_logs WHEN (SELECT importing FROM migration_state WHERE id=1)=0 BEGIN
 SELECT CASE WHEN NOT EXISTS(SELECT 1 FROM plans p WHERE p.id=NEW.plan_id AND p.client_id=NEW.client_id AND NEW.day>=p.starts_on AND NEW.day<=p.ends_on AND (p.superseded_on IS NULL OR NEW.day<p.superseded_on) AND ((NEW.kind='workout' AND p.kind='training' AND NEW.item_key='session') OR (NEW.kind='meal' AND p.kind='nutrition')) AND EXISTS(SELECT 1 FROM json_each(p.data,'$.days') d WHERE json_extract(d.value,'$.day')=CASE strftime('%w',NEW.day) WHEN '0' THEN 7 ELSE CAST(strftime('%w',NEW.day) AS INTEGER) END AND json_array_length(d.value,'$.items')>0 AND (NEW.kind='workout' OR EXISTS(SELECT 1 FROM json_each(d.value,'$.items') i WHERE json_extract(i.value,'$.id')=NEW.item_key)))) THEN RAISE(ABORT,'Plan is not effective for this log') END;
END;
CREATE TRIGGER receipt_validate BEFORE INSERT ON files WHEN NEW.kind='receipt' AND (SELECT importing FROM migration_state WHERE id=1)=0 BEGIN
 SELECT CASE WHEN NOT EXISTS(SELECT 1 FROM payments WHERE id=NEW.payment_id AND client_id=NEW.client_id AND status<>'paid') THEN RAISE(ABORT,'Payment does not accept receipts') END;
END;
CREATE TRIGGER receipt_review AFTER INSERT ON files WHEN NEW.kind='receipt' AND (SELECT importing FROM migration_state WHERE id=1)=0 BEGIN UPDATE payments SET status='review',response='',paid_at=NULL WHERE id=NEW.payment_id; END;
CREATE TRIGGER ai_reserved BEFORE INSERT ON ai_messages WHEN NEW.role='user' AND (SELECT importing FROM migration_state WHERE id=1)=0 BEGIN
 SELECT CASE WHEN NOT EXISTS(SELECT 1 FROM ai_reservations r JOIN ai_conversations c ON c.client_id=r.client_id WHERE c.id=NEW.conversation_id AND r.request_id=NEW.id AND r.used<=(SELECT ai_daily_limit FROM app_settings WHERE id=1)) THEN RAISE(ABORT,'Daily limit or response already running') END;
END;
CREATE TRIGGER notify_messages_insert AFTER INSERT ON messages WHEN (1) AND (SELECT importing FROM migration_state WHERE id=1)=0 BEGIN INSERT INTO notifications(id,user_id,title,body,href) SELECT (lower(hex(randomblob(4)))||'-'||lower(hex(randomblob(2)))||'-4'||substr(lower(hex(randomblob(2))),2)||'-a'||substr(lower(hex(randomblob(2))),2)||'-'||lower(hex(randomblob(6)))),CASE WHEN NEW.sender_id=c.user_id THEN c.coach_id ELSE c.user_id END,'Tienes un mensaje nuevo',c.full_name,CASE WHEN (CASE WHEN NEW.sender_id=c.user_id THEN c.coach_id ELSE c.user_id END)=c.user_id THEN '/app/' ELSE '/admin/' END || 'mensajes' || CASE WHEN (CASE WHEN NEW.sender_id=c.user_id THEN c.coach_id ELSE c.user_id END)=c.user_id THEN '' ELSE '?cliente='||c.id END FROM clients c WHERE c.id=NEW.client_id AND (CASE WHEN NEW.sender_id=c.user_id THEN c.coach_id ELSE c.user_id END) IS NOT NULL; END;
CREATE TRIGGER notify_plans_insert AFTER INSERT ON plans WHEN (1) AND (SELECT importing FROM migration_state WHERE id=1)=0 BEGIN INSERT INTO notifications(id,user_id,title,body,href) SELECT (lower(hex(randomblob(4)))||'-'||lower(hex(randomblob(2)))||'-4'||substr(lower(hex(randomblob(2))),2)||'-a'||substr(lower(hex(randomblob(2))),2)||'-'||lower(hex(randomblob(6)))),c.user_id,'Tu plan ha sido actualizado',c.full_name,CASE WHEN (c.user_id)=c.user_id THEN '/app/' ELSE '/admin/' END || '' || CASE NEW.kind WHEN 'training' THEN 'entrenamiento' ELSE 'alimentacion' END || '' || CASE WHEN (c.user_id)=c.user_id THEN '' ELSE '?cliente='||c.id END FROM clients c WHERE c.id=NEW.client_id AND (c.user_id) IS NOT NULL; END;
CREATE TRIGGER notify_check_ins_insert AFTER INSERT ON check_ins WHEN (1) AND (SELECT importing FROM migration_state WHERE id=1)=0 BEGIN INSERT INTO notifications(id,user_id,title,body,href) SELECT (lower(hex(randomblob(4)))||'-'||lower(hex(randomblob(2)))||'-4'||substr(lower(hex(randomblob(2))),2)||'-a'||substr(lower(hex(randomblob(2))),2)||'-'||lower(hex(randomblob(6)))),c.coach_id,'Revisión semanal pendiente',c.full_name,CASE WHEN (c.coach_id)=c.user_id THEN '/app/' ELSE '/admin/' END || 'seguimiento' || CASE WHEN (c.coach_id)=c.user_id THEN '' ELSE '?cliente='||c.id END FROM clients c WHERE c.id=NEW.client_id AND (c.coach_id) IS NOT NULL; END;
CREATE TRIGGER notify_check_ins_update AFTER UPDATE ON check_ins WHEN (NEW.response<>OLD.response) AND (SELECT importing FROM migration_state WHERE id=1)=0 BEGIN INSERT INTO notifications(id,user_id,title,body,href) SELECT (lower(hex(randomblob(4)))||'-'||lower(hex(randomblob(2)))||'-4'||substr(lower(hex(randomblob(2))),2)||'-a'||substr(lower(hex(randomblob(2))),2)||'-'||lower(hex(randomblob(6)))),c.user_id,'Jhon respondió tu revisión',c.full_name,CASE WHEN (c.user_id)=c.user_id THEN '/app/' ELSE '/admin/' END || 'seguimiento' || CASE WHEN (c.user_id)=c.user_id THEN '' ELSE '?cliente='||c.id END FROM clients c WHERE c.id=NEW.client_id AND (c.user_id) IS NOT NULL; END;
CREATE TRIGGER notify_payments_insert AFTER INSERT ON payments WHEN (1) AND (SELECT importing FROM migration_state WHERE id=1)=0 BEGIN INSERT INTO notifications(id,user_id,title,body,href) SELECT (lower(hex(randomblob(4)))||'-'||lower(hex(randomblob(2)))||'-4'||substr(lower(hex(randomblob(2))),2)||'-a'||substr(lower(hex(randomblob(2))),2)||'-'||lower(hex(randomblob(6)))),c.user_id,'Actualización de tus pagos',c.full_name,CASE WHEN (c.user_id)=c.user_id THEN '/app/' ELSE '/admin/' END || 'pagos' || CASE WHEN (c.user_id)=c.user_id THEN '' ELSE '?cliente='||c.id END FROM clients c WHERE c.id=NEW.client_id AND (c.user_id) IS NOT NULL; END;
CREATE TRIGGER notify_payments_update AFTER UPDATE ON payments WHEN (NEW.status<>OLD.status) AND (SELECT importing FROM migration_state WHERE id=1)=0 BEGIN INSERT INTO notifications(id,user_id,title,body,href) SELECT (lower(hex(randomblob(4)))||'-'||lower(hex(randomblob(2)))||'-4'||substr(lower(hex(randomblob(2))),2)||'-a'||substr(lower(hex(randomblob(2))),2)||'-'||lower(hex(randomblob(6)))),CASE WHEN NEW.status='review' THEN c.coach_id ELSE c.user_id END,'Actualización de tus pagos',c.full_name,CASE WHEN (CASE WHEN NEW.status='review' THEN c.coach_id ELSE c.user_id END)=c.user_id THEN '/app/' ELSE '/admin/' END || 'pagos' || CASE WHEN (CASE WHEN NEW.status='review' THEN c.coach_id ELSE c.user_id END)=c.user_id THEN '' ELSE '?cliente='||c.id END FROM clients c WHERE c.id=NEW.client_id AND (CASE WHEN NEW.status='review' THEN c.coach_id ELSE c.user_id END) IS NOT NULL; END;
CREATE TRIGGER notify_support_tickets_insert AFTER INSERT ON support_tickets WHEN (1) AND (SELECT importing FROM migration_state WHERE id=1)=0 BEGIN INSERT INTO notifications(id,user_id,title,body,href) SELECT (lower(hex(randomblob(4)))||'-'||lower(hex(randomblob(2)))||'-4'||substr(lower(hex(randomblob(2))),2)||'-a'||substr(lower(hex(randomblob(2))),2)||'-'||lower(hex(randomblob(6)))),c.coach_id,'Nueva solicitud de soporte',c.full_name,CASE WHEN (c.coach_id)=c.user_id THEN '/app/' ELSE '/admin/' END || 'soporte' || CASE WHEN (c.coach_id)=c.user_id THEN '' ELSE '?cliente='||c.id END FROM clients c WHERE c.id=NEW.client_id AND (c.coach_id) IS NOT NULL; END;
CREATE TRIGGER notify_support_tickets_update AFTER UPDATE ON support_tickets WHEN (NEW.response<>OLD.response) AND (SELECT importing FROM migration_state WHERE id=1)=0 BEGIN INSERT INTO notifications(id,user_id,title,body,href) SELECT (lower(hex(randomblob(4)))||'-'||lower(hex(randomblob(2)))||'-4'||substr(lower(hex(randomblob(2))),2)||'-a'||substr(lower(hex(randomblob(2))),2)||'-'||lower(hex(randomblob(6)))),c.user_id,'Tu solicitud tiene una respuesta',c.full_name,CASE WHEN (c.user_id)=c.user_id THEN '/app/' ELSE '/admin/' END || 'soporte' || CASE WHEN (c.user_id)=c.user_id THEN '' ELSE '?cliente='||c.id END FROM clients c WHERE c.id=NEW.client_id AND (c.user_id) IS NOT NULL; END;
CREATE TRIGGER events_messages_insert_user_id AFTER INSERT ON messages BEGIN INSERT INTO user_changes(user_id,revision) SELECT c.user_id,1 FROM clients c WHERE c.id=NEW.client_id AND c.user_id IS NOT NULL ON CONFLICT(user_id) DO UPDATE SET revision=revision+1; END;
CREATE TRIGGER events_messages_insert_coach_id AFTER INSERT ON messages BEGIN INSERT INTO user_changes(user_id,revision) SELECT c.coach_id,1 FROM clients c WHERE c.id=NEW.client_id AND c.coach_id IS NOT NULL ON CONFLICT(user_id) DO UPDATE SET revision=revision+1; END;
CREATE TRIGGER events_messages_update_user_id AFTER UPDATE ON messages BEGIN INSERT INTO user_changes(user_id,revision) SELECT c.user_id,1 FROM clients c WHERE c.id=NEW.client_id AND c.user_id IS NOT NULL ON CONFLICT(user_id) DO UPDATE SET revision=revision+1; END;
CREATE TRIGGER events_messages_update_coach_id AFTER UPDATE ON messages BEGIN INSERT INTO user_changes(user_id,revision) SELECT c.coach_id,1 FROM clients c WHERE c.id=NEW.client_id AND c.coach_id IS NOT NULL ON CONFLICT(user_id) DO UPDATE SET revision=revision+1; END;
CREATE TRIGGER events_notifications_insert AFTER INSERT ON notifications BEGIN INSERT INTO user_changes(user_id,revision) VALUES(NEW.user_id,1) ON CONFLICT(user_id) DO UPDATE SET revision=revision+1; END;
CREATE TRIGGER events_notifications_update AFTER UPDATE ON notifications BEGIN INSERT INTO user_changes(user_id,revision) VALUES(NEW.user_id,1) ON CONFLICT(user_id) DO UPDATE SET revision=revision+1; END;
