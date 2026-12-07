CREATE TABLE payment_receipt_state (
  file_id TEXT PRIMARY KEY REFERENCES files(id) ON DELETE CASCADE,
  state TEXT NOT NULL CHECK(state IN ('approved', 'removing'))
);

INSERT INTO payment_receipt_state(file_id, state)
SELECT f.id, 'approved' FROM files f JOIN payments p ON p.id=f.payment_id
WHERE f.kind='receipt' AND p.status='paid';

CREATE TRIGGER payment_approval_during_receipt_removal
BEFORE UPDATE OF status ON payments
WHEN NEW.status='paid' AND EXISTS (
  SELECT 1 FROM files f JOIN payment_receipt_state s ON s.file_id=f.id
  WHERE f.payment_id=NEW.id AND s.state='removing'
)
BEGIN
  SELECT RAISE(ABORT, 'Receipt removal in progress');
END;

CREATE TRIGGER retain_approved_receipts
AFTER UPDATE OF status ON payments WHEN NEW.status='paid'
BEGIN
  INSERT OR IGNORE INTO payment_receipt_state(file_id, state)
  SELECT id, 'approved' FROM files WHERE payment_id=NEW.id AND kind='receipt';
END;

CREATE TRIGGER retain_imported_receipts
AFTER INSERT ON files
WHEN NEW.kind='receipt' AND EXISTS(SELECT 1 FROM payments WHERE id=NEW.payment_id AND status='paid')
BEGIN
  INSERT INTO payment_receipt_state(file_id, state) VALUES(NEW.id, 'approved');
END;

CREATE TABLE payment_corrections (
  id TEXT PRIMARY KEY,
  payment_id TEXT NOT NULL REFERENCES payments(id) ON DELETE CASCADE,
  previous_status TEXT NOT NULL,
  status TEXT NOT NULL,
  previous_response TEXT NOT NULL,
  previous_paid_at TEXT,
  reason TEXT NOT NULL CHECK(length(reason) BETWEEN 1 AND 5000),
  created_by TEXT REFERENCES profiles(id) ON DELETE SET NULL,
  created_at TEXT NOT NULL
);
CREATE INDEX payment_corrections_payment_idx ON payment_corrections(payment_id, created_at);
