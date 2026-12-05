-- Migration 001: Stabilize daily_reports, tasks uniqueness, and atomic session transitions

-- 1. Safely remove duplicate daily_reports for the same (technicien_id, work_date) keeping the oldest
DELETE FROM daily_reports a
USING daily_reports b
WHERE a.id > b.id
  AND a.technicien_id = b.technicien_id
  AND a.work_date = b.work_date;

-- 2. Add unique constraint on (technicien_id, work_date)
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'daily_reports_technicien_work_date_key'
  ) THEN
    ALTER TABLE daily_reports
      ADD CONSTRAINT daily_reports_technicien_work_date_key UNIQUE (technicien_id, work_date);
  END IF;
END $$;

-- 3. Add unique constraint on tasks.task_code
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'tasks_task_code_key'
  ) THEN
    ALTER TABLE tasks
      ADD CONSTRAINT tasks_task_code_key UNIQUE (task_code);
  END IF;
END $$;

-- 3b. Safely deduplicate non-NULL idempotency_key values (preserve all task rows) and add UNIQUE constraint
UPDATE tasks a
SET idempotency_key = NULL
FROM tasks b
WHERE a.id > b.id
  AND a.idempotency_key IS NOT NULL
  AND a.idempotency_key = b.idempotency_key;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'tasks_idempotency_key_key'
  ) THEN
    ALTER TABLE tasks
      ADD CONSTRAINT tasks_idempotency_key_key UNIQUE (idempotency_key);
  END IF;
END $$;

-- 4. Atomic RPC for task session transitions (START, PAUSE, RESUME, FINISH)
CREATE OR REPLACE FUNCTION handle_task_session(
  p_task_id UUID,
  p_action TEXT,
  p_now TIMESTAMPTZ DEFAULT now()
)
RETURNS JSONB
LANGUAGE plpgsql
AS $$
DECLARE
  v_task RECORD;
  v_other_task RECORD;
  v_unsubmitted_count INTEGER;
BEGIN
  IF p_action NOT IN ('START', 'PAUSE', 'RESUME', 'FINISH') THEN
    RETURN jsonb_build_object('ok', false, 'status', 400, 'error', 'Action de session invalide.');
  END IF;

  SELECT * INTO v_task FROM tasks WHERE id = p_task_id FOR UPDATE;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', false, 'status', 404, 'error', 'Tâche introuvable.');
  END IF;

  IF v_task.status IN ('VALIDATED', 'REJECTED') THEN
    RETURN jsonb_build_object('ok', false, 'status', 409, 'error', 'Cette tâche est déjà clôturée.');
  END IF;

  IF p_action IN ('START', 'RESUME') THEN
    IF p_action = 'START' AND v_task.status NOT IN ('ASSIGNED', 'CORRECTION_REQUESTED') THEN
      RETURN jsonb_build_object('ok', false, 'status', 409, 'error', 'Impossible de démarrer une tâche en état ' || v_task.status || '.');
    END IF;

    IF p_action = 'RESUME' AND v_task.status <> 'PAUSED' THEN
      RETURN jsonb_build_object('ok', false, 'status', 409, 'error', 'La tâche doit être en pause pour reprendre.');
    END IF;

    SELECT id, task_code INTO v_other_task
    FROM tasks
    WHERE assigned_to = v_task.assigned_to
      AND status = 'IN_PROGRESS'
      AND id <> v_task.id
    LIMIT 1;

    IF FOUND THEN
      RETURN jsonb_build_object(
        'ok', false,
        'status', 409,
        'error', 'Vous avez déjà la tâche ' || v_other_task.task_code || ' en cours. Mettez-la en pause ou terminez-la d''abord.'
      );
    END IF;

    UPDATE work_sessions
    SET ended_at = p_now
    WHERE task_id = v_task.id AND ended_at IS NULL;

    INSERT INTO work_sessions (task_id, session_type, started_at)
    VALUES (v_task.id, 'WORK', p_now);

    UPDATE tasks
    SET status = 'IN_PROGRESS', updated_at = p_now
    WHERE id = v_task.id;

    RETURN jsonb_build_object('ok', true, 'task_code', v_task.task_code, 'new_status', 'IN_PROGRESS');
  END IF;

  IF p_action = 'PAUSE' THEN
    IF v_task.status <> 'IN_PROGRESS' THEN
      RETURN jsonb_build_object('ok', false, 'status', 409, 'error', 'Seule une tâche en cours peut être mise en pause.');
    END IF;

    UPDATE work_sessions
    SET ended_at = p_now
    WHERE task_id = v_task.id AND ended_at IS NULL;

    INSERT INTO work_sessions (task_id, session_type, started_at)
    VALUES (v_task.id, 'PAUSE', p_now);

    UPDATE tasks
    SET status = 'PAUSED', updated_at = p_now
    WHERE id = v_task.id;

    RETURN jsonb_build_object('ok', true, 'task_code', v_task.task_code, 'new_status', 'PAUSED');
  END IF;

  -- p_action = 'FINISH'
  IF v_task.status NOT IN ('IN_PROGRESS', 'PAUSED') THEN
    RETURN jsonb_build_object('ok', false, 'status', 409, 'error', 'La tâche doit être démarrée pour être soumise.');
  END IF;

  UPDATE work_sessions
  SET ended_at = p_now
  WHERE task_id = v_task.id AND ended_at IS NULL;

  UPDATE tasks
  SET status = 'SUBMITTED', updated_at = p_now
  WHERE id = v_task.id;

  -- Only move daily_report to PENDING_REVIEW if ALL tasks in the report are SUBMITTED, VALIDATED, or REJECTED
  SELECT COUNT(*) INTO v_unsubmitted_count
  FROM tasks
  WHERE daily_report_id = v_task.daily_report_id
    AND status NOT IN ('SUBMITTED', 'VALIDATED', 'REJECTED');

  IF v_unsubmitted_count = 0 THEN
    UPDATE daily_reports
    SET status = 'PENDING_REVIEW'
    WHERE id = v_task.daily_report_id
      AND status IN ('OPEN', 'CORRECTION_REQUESTED');
  END IF;

  RETURN jsonb_build_object('ok', true, 'task_code', v_task.task_code, 'new_status', 'SUBMITTED');
END;
$$;
