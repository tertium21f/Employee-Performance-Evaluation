-- Template content rows may never move to another parent: the immutability check only saw the
-- NEW parent on UPDATE, so a question/option could be moved out of a published version.

CREATE OR REPLACE FUNCTION template_content_immutable() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  v_version uuid;
  v_status "TemplateStatus";
BEGIN
  -- Nested IFs: PL/pgSQL does not short-circuit AND, and NEW only has the current table's columns.
  IF TG_OP = 'UPDATE' THEN
    IF TG_TABLE_NAME = 'template_sections' THEN
      IF NEW.template_version_id IS DISTINCT FROM OLD.template_version_id THEN
        RAISE EXCEPTION 'template section cannot move between versions';
      END IF;
    ELSIF TG_TABLE_NAME = 'template_questions' THEN
      IF NEW.section_id IS DISTINCT FROM OLD.section_id THEN
        RAISE EXCEPTION 'template question cannot move between sections';
      END IF;
    ELSIF NEW.template_question_id IS DISTINCT FROM OLD.template_question_id THEN
      RAISE EXCEPTION 'template question option cannot move between questions';
    END IF;
  END IF;

  IF TG_TABLE_NAME = 'template_sections' THEN
    v_version := COALESCE(NEW.template_version_id, OLD.template_version_id);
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
