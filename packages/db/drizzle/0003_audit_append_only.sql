-- Audit log is append-only: rows can be inserted but never changed or removed, even by the app.
CREATE OR REPLACE FUNCTION audit_log_append_only() RETURNS trigger AS $$
BEGIN
  -- Only allowed change: pseudonymising an entry when its user is deleted (GDPR erasure,
  -- ON DELETE SET NULL). Everything else about the row must stay identical.
  IF TG_OP = 'UPDATE' AND OLD.user_id IS NOT NULL AND NEW.user_id IS NULL
     AND NEW.id = OLD.id AND NEW.action = OLD.action
     AND NEW.target IS NOT DISTINCT FROM OLD.target AND NEW.created_at = OLD.created_at THEN
    RETURN NEW;
  END IF;
  RAISE EXCEPTION 'audit_log is append-only';
END;
$$ LANGUAGE plpgsql;
--> statement-breakpoint
CREATE TRIGGER audit_log_no_update_delete
  BEFORE UPDATE OR DELETE ON "audit_log"
  FOR EACH ROW EXECUTE FUNCTION audit_log_append_only();
--> statement-breakpoint
-- TRUNCATE bypasses row triggers, so block it explicitly too.
CREATE TRIGGER audit_log_no_truncate
  BEFORE TRUNCATE ON "audit_log"
  FOR EACH STATEMENT EXECUTE FUNCTION audit_log_append_only();
