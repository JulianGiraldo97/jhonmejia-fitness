CREATE TABLE monthly_progress (
  client_id TEXT NOT NULL REFERENCES clients(id) ON DELETE CASCADE,
  month TEXT NOT NULL,
  day TEXT NOT NULL,
  weight REAL NOT NULL CHECK(weight > 0 AND weight < 600),
  waist REAL CHECK(waist > 0 AND waist <= 500),
  chest REAL CHECK(chest > 0 AND chest <= 500),
  hip REAL CHECK(hip > 0 AND hip <= 500),
  results TEXT NOT NULL DEFAULT '' CHECK(length(results) <= 2000),
  updated_at TEXT NOT NULL,
  PRIMARY KEY(client_id,month)
);
ALTER TABLE files ADD COLUMN progress_month TEXT;
CREATE UNIQUE INDEX files_monthly_pose_idx ON files(client_id,progress_month,pose)
  WHERE kind='photo' AND progress_month IS NOT NULL;

CREATE TABLE r2_budget (id INTEGER PRIMARY KEY CHECK(id=1), used_bytes INTEGER NOT NULL DEFAULT 0);
INSERT INTO r2_budget(id) VALUES(1);
CREATE TABLE r2_objects (path TEXT PRIMARY KEY, bytes INTEGER NOT NULL CHECK(bytes > 0));
CREATE TRIGGER r2_budget_add AFTER INSERT ON r2_objects BEGIN
  UPDATE r2_budget SET used_bytes=used_bytes+NEW.bytes WHERE id=1;
END;
CREATE TRIGGER r2_budget_remove AFTER DELETE ON r2_objects BEGIN
  UPDATE r2_budget SET used_bytes=used_bytes-OLD.bytes WHERE id=1;
END;

CREATE TABLE plan_documents (
  plan_id TEXT PRIMARY KEY REFERENCES plans(id) ON DELETE CASCADE,
  file_id TEXT NOT NULL UNIQUE REFERENCES files(id) ON DELETE CASCADE,
  revision TEXT NOT NULL,
  approved_at TEXT NOT NULL
);
CREATE TABLE plan_document_sections (
  plan_id TEXT NOT NULL REFERENCES plan_documents(plan_id) ON DELETE CASCADE,
  position INTEGER NOT NULL,
  page INTEGER NOT NULL CHECK(page > 0),
  weekday INTEGER CHECK(weekday BETWEEN 1 AND 7),
  body TEXT NOT NULL,
  search_text TEXT NOT NULL,
  PRIMARY KEY(plan_id,position)
);

CREATE TABLE ai_daily_usage (day TEXT PRIMARY KEY, used INTEGER NOT NULL CHECK(used BETWEEN 1 AND 150));
ALTER TABLE ai_messages ADD COLUMN scope_version TEXT;
CREATE TRIGGER ai_daily_budget AFTER UPDATE OF request_id ON ai_reservations
WHEN NEW.request_id<>OLD.request_id AND NEW.request_id<>'' BEGIN
  SELECT CASE WHEN coalesce((SELECT used FROM ai_daily_usage WHERE day=NEW.day),0)>=150
    THEN RAISE(ABORT,'AI global daily limit') END;
  INSERT INTO ai_daily_usage(day,used) VALUES(NEW.day,1)
    ON CONFLICT(day) DO UPDATE SET used=used+1;
END;

CREATE TABLE coach_schedules (
  coach_id TEXT PRIMARY KEY REFERENCES profiles(id) ON DELETE CASCADE,
  windows TEXT NOT NULL CHECK(json_valid(windows)),
  call_details TEXT NOT NULL CHECK(length(call_details) BETWEEN 1 AND 250)
);
CREATE TABLE google_calendar_connections (
  coach_id TEXT PRIMARY KEY REFERENCES profiles(id) ON DELETE CASCADE,
  google_subject TEXT NOT NULL,
  calendar_id TEXT NOT NULL,
  credentials TEXT NOT NULL
);
CREATE TABLE google_calendar_states (
  state_hash TEXT PRIMARY KEY,
  coach_id TEXT NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  verifier TEXT NOT NULL,
  expires_at INTEGER NOT NULL
);
CREATE INDEX google_calendar_states_expiry_idx ON google_calendar_states(expires_at);
CREATE TABLE reminder_contacts (
  client_id TEXT PRIMARY KEY REFERENCES clients(id) ON DELETE CASCADE,
  phone TEXT NOT NULL,
  whatsapp INTEGER NOT NULL CHECK(whatsapp IN (0,1))
);
CREATE TABLE appointments (
  id TEXT PRIMARY KEY,
  client_id TEXT NOT NULL REFERENCES clients(id) ON DELETE CASCADE,
  coach_id TEXT NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  start_at INTEGER NOT NULL,
  target_at INTEGER,
  call_details TEXT NOT NULL,
  status TEXT NOT NULL CHECK(status IN ('pending','confirmed','moving','cancelling','cancelled','failed')),
  calendar_id TEXT NOT NULL,
  revision INTEGER NOT NULL DEFAULT 1,
  sync_at INTEGER NOT NULL DEFAULT 0,
  sync_lease INTEGER NOT NULL DEFAULT 0,
  reminder_at INTEGER NOT NULL DEFAULT 0,
  reminder_started_at INTEGER NOT NULL DEFAULT 0,
  reminder_status TEXT NOT NULL DEFAULT 'pending' CHECK(reminder_status IN ('pending','sending','queued','whatsapp','email','failed','skipped')),
  reminder_provider_id TEXT,
  reminder_lease INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX appointments_client_idx ON appointments(client_id,start_at);
CREATE INDEX appointments_coach_idx ON appointments(coach_id,start_at);
CREATE INDEX appointments_sync_idx ON appointments(status,sync_at);
CREATE INDEX appointments_reminders_idx ON appointments(status,reminder_status,reminder_at);
CREATE TABLE appointment_slots (
  coach_id TEXT NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  start_at INTEGER NOT NULL,
  appointment_id TEXT NOT NULL REFERENCES appointments(id) ON DELETE CASCADE,
  PRIMARY KEY(coach_id,start_at)
);
CREATE INDEX appointment_slots_appointment_idx ON appointment_slots(appointment_id);
CREATE TRIGGER appointment_hold_on_insert AFTER INSERT ON appointments WHEN NEW.status='pending' BEGIN
  INSERT INTO appointment_slots(coach_id,start_at,appointment_id) VALUES(NEW.coach_id,NEW.start_at,NEW.id);
END;
CREATE TRIGGER appointment_hold_on_move AFTER UPDATE OF status ON appointments
WHEN OLD.status='confirmed' AND NEW.status='moving' BEGIN
  INSERT INTO appointment_slots(coach_id,start_at,appointment_id) VALUES(NEW.coach_id,NEW.target_at,NEW.id);
END;
CREATE TRIGGER appointment_release AFTER UPDATE OF status ON appointments
WHEN NEW.status IN ('confirmed','cancelled','failed') BEGIN
  DELETE FROM appointment_slots WHERE appointment_id=NEW.id AND (NEW.status<>'confirmed' OR start_at<>NEW.start_at);
END;
CREATE TABLE whatsapp_reminder_usage (month TEXT PRIMARY KEY, used INTEGER NOT NULL CHECK(used BETWEEN 1 AND 50));
CREATE TABLE email_reminder_usage (day TEXT PRIMARY KEY, used INTEGER NOT NULL CHECK(used BETWEEN 1 AND 80));
