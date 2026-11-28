-- Audit archive-job status changes from privileged Edge Function updates.
-- The trigger runs as its owner, so service_role does not need direct INSERT
-- privileges on audit_log.

CREATE OR REPLACE FUNCTION private.log_customer_archive_job_changes()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
BEGIN
  IF NEW.status IS DISTINCT FROM OLD.status
     OR NEW.last_error IS DISTINCT FROM OLD.last_error
     OR NEW.completed_at IS DISTINCT FROM OLD.completed_at THEN
    INSERT INTO public.audit_log(
      table_name, record_id, action, old_data, new_data, changed_by
    )
    VALUES (
      'customer_archive_jobs',
      NEW.id::text,
      CASE
        WHEN NEW.status IS DISTINCT FROM OLD.status
          THEN 'CUSTOMER_ARCHIVE_JOB_STATUS_UPDATE'
        ELSE 'CUSTOMER_ARCHIVE_JOB_UPDATE'
      END,
      jsonb_build_object(
        'status', OLD.status,
        'last_error', OLD.last_error,
        'completed_at', OLD.completed_at
      ),
      jsonb_build_object(
        'status', NEW.status,
        'last_error', NEW.last_error,
        'completed_at', NEW.completed_at
      ),
      auth.uid()
    );
  END IF;
  RETURN NEW;
END;
$function$;

REVOKE ALL ON FUNCTION private.log_customer_archive_job_changes()
  FROM PUBLIC, anon, authenticated, service_role;

DROP TRIGGER IF EXISTS customer_archive_jobs_audit_update
  ON public.customer_archive_jobs;

CREATE TRIGGER customer_archive_jobs_audit_update
AFTER UPDATE ON public.customer_archive_jobs
FOR EACH ROW
EXECUTE FUNCTION private.log_customer_archive_job_changes();
