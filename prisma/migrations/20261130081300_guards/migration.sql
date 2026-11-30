-- Integrity guards that Prisma schema cannot express. See docs/database-design.md §Guards.

-- Search
CREATE EXTENSION IF NOT EXISTS pg_trgm;
CREATE INDEX employees_full_name_trgm_idx ON employees USING gin ((first_name || ' ' || last_name) gin_trgm_ops);
CREATE INDEX employees_code_trgm_idx ON employees USING gin (employee_code gin_trgm_ops);

-- One active primary supervisor per employee; nobody supervises themselves
CREATE UNIQUE INDEX employee_supervisors_one_active_primary
  ON employee_supervisors (employee_id) WHERE is_primary AND effective_to IS NULL;
ALTER TABLE employee_supervisors
  ADD CONSTRAINT employee_supervisors_not_self CHECK (employee_id <> supervisor_employee_id);

-- v1: one primary evaluator per employee per period (relax this index for multiple evaluators)
CREATE UNIQUE INDEX evaluation_assignments_one_primary
  ON evaluation_assignments (period_id, employee_id)
  WHERE evaluator_type = 'PRIMARY' AND NOT is_cancelled;

-- At most one draft version per template
CREATE UNIQUE INDEX template_versions_one_draft
  ON template_versions (template_id) WHERE status = 'DRAFT';

-- Value sanity
ALTER TABLE template_sections ADD CONSTRAINT template_sections_weight_range CHECK (weight >= 0 AND weight <= 100);
ALTER TABLE template_questions ADD CONSTRAINT template_questions_weight_range CHECK (weight >= 0 AND weight <= 100);
ALTER TABLE grading_scale_items ADD CONSTRAINT grading_scale_items_min_range CHECK (min_score >= 0 AND min_score <= 100);
ALTER TABLE evaluations ADD CONSTRAINT evaluations_final_score_range CHECK (final_score IS NULL OR (final_score >= 0 AND final_score <= 100));

-- Audit log is append-only
CREATE FUNCTION audit_logs_append_only() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'audit_logs is append-only';
END;
$$;
CREATE TRIGGER audit_logs_append_only
  BEFORE UPDATE OR DELETE ON audit_logs
  FOR EACH ROW EXECUTE FUNCTION audit_logs_append_only();
CREATE TRIGGER audit_logs_no_truncate
  BEFORE TRUNCATE ON audit_logs
  FOR EACH STATEMENT EXECUTE FUNCTION audit_logs_append_only();

-- Published / archived template versions are immutable
CREATE FUNCTION template_version_status_of(p_version_id uuid) RETURNS "TemplateStatus"
LANGUAGE sql STABLE AS $$
  SELECT status FROM template_versions WHERE id = p_version_id
$$;

CREATE FUNCTION template_content_immutable() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  v_version uuid;
  v_status "TemplateStatus";
BEGIN
  IF TG_TABLE_NAME = 'template_sections' THEN
    v_version := COALESCE(NEW.template_version_id, OLD.template_version_id);
    IF TG_OP = 'UPDATE' AND NEW.template_version_id IS DISTINCT FROM OLD.template_version_id THEN
      RAISE EXCEPTION 'template section cannot move between versions';
    END IF;
  ELSIF TG_TABLE_NAME = 'template_questions' THEN
    SELECT s.template_version_id INTO v_version FROM template_sections s
      WHERE s.id = COALESCE(NEW.section_id, OLD.section_id);
  ELSE
    SELECT s.template_version_id INTO v_version FROM template_questions q
      JOIN template_sections s ON s.id = q.section_id
      WHERE q.id = COALESCE(NEW.template_question_id, OLD.template_question_id);
  END IF;

  v_status := template_version_status_of(v_version);
  -- v_status IS NULL happens while a whole draft version is being cascade-deleted
  IF v_status IS NOT NULL AND v_status <> 'DRAFT' THEN
    RAISE EXCEPTION 'template version % is % and cannot be modified', v_version, v_status;
  END IF;
  RETURN COALESCE(NEW, OLD);
END;
$$;

CREATE TRIGGER template_sections_immutable
  BEFORE INSERT OR UPDATE OR DELETE ON template_sections
  FOR EACH ROW EXECUTE FUNCTION template_content_immutable();
CREATE TRIGGER template_questions_immutable
  BEFORE INSERT OR UPDATE OR DELETE ON template_questions
  FOR EACH ROW EXECUTE FUNCTION template_content_immutable();
CREATE TRIGGER template_question_options_immutable
  BEFORE INSERT OR UPDATE OR DELETE ON template_question_options
  FOR EACH ROW EXECUTE FUNCTION template_content_immutable();

CREATE FUNCTION template_versions_immutable() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    IF OLD.status <> 'DRAFT' THEN
      RAISE EXCEPTION 'template version % is % and cannot be deleted', OLD.id, OLD.status;
    END IF;
    RETURN OLD;
  END IF;

  IF OLD.status = 'DRAFT' THEN
    RETURN NEW;
  END IF;

  IF NEW.status = 'DRAFT'
     OR (OLD.status = 'ARCHIVED' AND NEW.status <> 'ARCHIVED')
     OR NEW.template_id IS DISTINCT FROM OLD.template_id
     OR NEW.version_no IS DISTINCT FROM OLD.version_no
     OR NEW.name IS DISTINCT FROM OLD.name
     OR NEW.description IS DISTINCT FROM OLD.description
     OR NEW.evaluator_instructions IS DISTINCT FROM OLD.evaluator_instructions
     OR NEW.total_score IS DISTINCT FROM OLD.total_score
     OR NEW.published_at IS DISTINCT FROM OLD.published_at
     OR NEW.published_by IS DISTINCT FROM OLD.published_by THEN
    RAISE EXCEPTION 'template version % is % and cannot be modified', OLD.id, OLD.status;
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER template_versions_immutable
  BEFORE UPDATE OR DELETE ON template_versions
  FOR EACH ROW EXECUTE FUNCTION template_versions_immutable();
