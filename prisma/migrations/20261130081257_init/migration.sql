-- CreateEnum
CREATE TYPE "DataScope" AS ENUM ('ALL', 'DEPARTMENTS', 'ASSIGNED');

-- CreateEnum
CREATE TYPE "EmploymentStatus" AS ENUM ('ACTIVE', 'INACTIVE', 'RESIGNED');

-- CreateEnum
CREATE TYPE "QuestionType" AS ENUM ('RATING', 'NUMERIC', 'YES_NO', 'SINGLE_CHOICE', 'TEXT');

-- CreateEnum
CREATE TYPE "UnansweredPolicy" AS ENUM ('EXCLUDE', 'ZERO');

-- CreateEnum
CREATE TYPE "TemplateStatus" AS ENUM ('DRAFT', 'PUBLISHED', 'ARCHIVED');

-- CreateEnum
CREATE TYPE "PeriodStatus" AS ENUM ('DRAFT', 'OPEN', 'CLOSED', 'ARCHIVED');

-- CreateEnum
CREATE TYPE "EvaluatorType" AS ENUM ('PRIMARY', 'ADDITIONAL', 'SELF', 'PEER');

-- CreateEnum
CREATE TYPE "EvaluationStatus" AS ENUM ('PENDING', 'IN_PROGRESS', 'SUBMITTED', 'UNDER_REVIEW', 'RETURNED', 'APPROVED', 'CANCELLED');

-- CreateEnum
CREATE TYPE "RevisionTrigger" AS ENUM ('SUBMIT', 'RETURN', 'REOPEN');

-- CreateEnum
CREATE TYPE "ReviewAction" AS ENUM ('APPROVE', 'RETURN', 'REOPEN');

-- CreateEnum
CREATE TYPE "ImportStatus" AS ENUM ('PREVIEW', 'CONFIRMED', 'EXPIRED');

-- CreateTable
CREATE TABLE "users" (
    "id" UUID NOT NULL,
    "username" TEXT NOT NULL,
    "display_name" TEXT NOT NULL,
    "email" TEXT,
    "password_hash" TEXT NOT NULL,
    "employee_id" UUID,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "data_scope" "DataScope" NOT NULL DEFAULT 'ASSIGNED',
    "session_version" INTEGER NOT NULL DEFAULT 1,
    "failed_login_count" INTEGER NOT NULL DEFAULT 0,
    "locked_until" TIMESTAMPTZ(3),
    "last_login_at" TIMESTAMPTZ(3),
    "password_changed_at" TIMESTAMPTZ(3),
    "must_change_password" BOOLEAN NOT NULL DEFAULT false,
    "version" INTEGER NOT NULL DEFAULT 1,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,
    "created_by" UUID,
    "updated_by" UUID,

    CONSTRAINT "users_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "roles" (
    "id" UUID NOT NULL,
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT,
    "is_system" BOOLEAN NOT NULL DEFAULT false,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "roles_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "permissions" (
    "id" UUID NOT NULL,
    "code" TEXT NOT NULL,
    "module" TEXT NOT NULL,
    "action" TEXT NOT NULL,
    "description" TEXT NOT NULL,

    CONSTRAINT "permissions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "user_roles" (
    "user_id" UUID NOT NULL,
    "role_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "user_roles_pkey" PRIMARY KEY ("user_id","role_id")
);

-- CreateTable
CREATE TABLE "role_permissions" (
    "role_id" UUID NOT NULL,
    "permission_id" UUID NOT NULL,

    CONSTRAINT "role_permissions_pkey" PRIMARY KEY ("role_id","permission_id")
);

-- CreateTable
CREATE TABLE "user_department_scopes" (
    "user_id" UUID NOT NULL,
    "department_id" UUID NOT NULL,

    CONSTRAINT "user_department_scopes_pkey" PRIMARY KEY ("user_id","department_id")
);

-- CreateTable
CREATE TABLE "login_attempts" (
    "id" BIGSERIAL NOT NULL,
    "key" TEXT NOT NULL,
    "success" BOOLEAN NOT NULL,
    "attempted_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "login_attempts_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "departments" (
    "id" UUID NOT NULL,
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "sort_order" INTEGER NOT NULL DEFAULT 0,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "default_approver_user_id" UUID,
    "version" INTEGER NOT NULL DEFAULT 1,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,
    "created_by" UUID,
    "updated_by" UUID,

    CONSTRAINT "departments_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "positions" (
    "id" UUID NOT NULL,
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "department_id" UUID,
    "sort_order" INTEGER NOT NULL DEFAULT 0,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "version" INTEGER NOT NULL DEFAULT 1,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,
    "created_by" UUID,
    "updated_by" UUID,

    CONSTRAINT "positions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "employees" (
    "id" UUID NOT NULL,
    "employee_code" TEXT NOT NULL,
    "first_name" TEXT NOT NULL,
    "last_name" TEXT NOT NULL,
    "nickname" TEXT,
    "department_id" UUID NOT NULL,
    "position_id" UUID NOT NULL,
    "start_date" DATE NOT NULL,
    "end_date" DATE,
    "status" "EmploymentStatus" NOT NULL DEFAULT 'ACTIVE',
    "profile_image_path" TEXT,
    "remarks" TEXT,
    "version" INTEGER NOT NULL DEFAULT 1,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,
    "created_by" UUID,
    "updated_by" UUID,

    CONSTRAINT "employees_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "employee_supervisors" (
    "id" UUID NOT NULL,
    "employee_id" UUID NOT NULL,
    "supervisor_employee_id" UUID NOT NULL,
    "is_primary" BOOLEAN NOT NULL DEFAULT false,
    "effective_from" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "effective_to" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "created_by" UUID,

    CONSTRAINT "employee_supervisors_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "import_batches" (
    "id" UUID NOT NULL,
    "type" TEXT NOT NULL,
    "status" "ImportStatus" NOT NULL DEFAULT 'PREVIEW',
    "file_name" TEXT NOT NULL,
    "rows" JSONB NOT NULL,
    "created_by" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "expires_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "import_batches_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "question_categories" (
    "id" UUID NOT NULL,
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "sort_order" INTEGER NOT NULL DEFAULT 0,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "version" INTEGER NOT NULL DEFAULT 1,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,
    "created_by" UUID,
    "updated_by" UUID,

    CONSTRAINT "question_categories_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "questions" (
    "id" UUID NOT NULL,
    "code" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "description" TEXT,
    "category_id" UUID NOT NULL,
    "type" "QuestionType" NOT NULL,
    "config" JSONB NOT NULL DEFAULT '{}',
    "is_required" BOOLEAN NOT NULL DEFAULT true,
    "unanswered_policy" "UnansweredPolicy" NOT NULL DEFAULT 'EXCLUDE',
    "allow_na" BOOLEAN NOT NULL DEFAULT false,
    "require_na_reason" BOOLEAN NOT NULL DEFAULT false,
    "require_comment" BOOLEAN NOT NULL DEFAULT false,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "revision" INTEGER NOT NULL DEFAULT 1,
    "version" INTEGER NOT NULL DEFAULT 1,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,
    "created_by" UUID,
    "updated_by" UUID,

    CONSTRAINT "questions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "question_options" (
    "id" UUID NOT NULL,
    "question_id" UUID NOT NULL,
    "sort_order" INTEGER NOT NULL,
    "value_label" TEXT NOT NULL,
    "description" TEXT,
    "score" DECIMAL(9,4) NOT NULL,

    CONSTRAINT "question_options_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "question_departments" (
    "question_id" UUID NOT NULL,
    "department_id" UUID NOT NULL,

    CONSTRAINT "question_departments_pkey" PRIMARY KEY ("question_id","department_id")
);

-- CreateTable
CREATE TABLE "question_positions" (
    "question_id" UUID NOT NULL,
    "position_id" UUID NOT NULL,

    CONSTRAINT "question_positions_pkey" PRIMARY KEY ("question_id","position_id")
);

-- CreateTable
CREATE TABLE "evaluation_templates" (
    "id" UUID NOT NULL,
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,
    "created_by" UUID,
    "updated_by" UUID,

    CONSTRAINT "evaluation_templates_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "template_departments" (
    "template_id" UUID NOT NULL,
    "department_id" UUID NOT NULL,

    CONSTRAINT "template_departments_pkey" PRIMARY KEY ("template_id","department_id")
);

-- CreateTable
CREATE TABLE "template_positions" (
    "template_id" UUID NOT NULL,
    "position_id" UUID NOT NULL,

    CONSTRAINT "template_positions_pkey" PRIMARY KEY ("template_id","position_id")
);

-- CreateTable
CREATE TABLE "template_versions" (
    "id" UUID NOT NULL,
    "template_id" UUID NOT NULL,
    "version_no" INTEGER NOT NULL,
    "status" "TemplateStatus" NOT NULL DEFAULT 'DRAFT',
    "name" TEXT NOT NULL,
    "description" TEXT,
    "evaluator_instructions" TEXT,
    "total_score" DECIMAL(9,4) NOT NULL DEFAULT 100,
    "published_at" TIMESTAMPTZ(3),
    "published_by" UUID,
    "version" INTEGER NOT NULL DEFAULT 1,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,
    "created_by" UUID,
    "updated_by" UUID,

    CONSTRAINT "template_versions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "template_sections" (
    "id" UUID NOT NULL,
    "template_version_id" UUID NOT NULL,
    "sort_order" INTEGER NOT NULL,
    "title" TEXT NOT NULL,
    "description" TEXT,
    "weight" DECIMAL(9,4) NOT NULL,

    CONSTRAINT "template_sections_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "template_questions" (
    "id" UUID NOT NULL,
    "section_id" UUID NOT NULL,
    "sort_order" INTEGER NOT NULL,
    "source_question_id" UUID,
    "source_question_revision" INTEGER,
    "code" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "description" TEXT,
    "guidance" TEXT,
    "category_name" TEXT,
    "type" "QuestionType" NOT NULL,
    "config" JSONB NOT NULL DEFAULT '{}',
    "weight" DECIMAL(9,4) NOT NULL,
    "is_required" BOOLEAN NOT NULL DEFAULT true,
    "unanswered_policy" "UnansweredPolicy" NOT NULL DEFAULT 'EXCLUDE',
    "allow_na" BOOLEAN NOT NULL DEFAULT false,
    "require_na_reason" BOOLEAN NOT NULL DEFAULT false,
    "require_comment" BOOLEAN NOT NULL DEFAULT false,

    CONSTRAINT "template_questions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "template_question_options" (
    "id" UUID NOT NULL,
    "template_question_id" UUID NOT NULL,
    "sort_order" INTEGER NOT NULL,
    "value_label" TEXT NOT NULL,
    "description" TEXT,
    "score" DECIMAL(9,4) NOT NULL,

    CONSTRAINT "template_question_options_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "grading_scales" (
    "id" UUID NOT NULL,
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "grading_scales_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "grading_scale_versions" (
    "id" UUID NOT NULL,
    "scale_id" UUID NOT NULL,
    "version_no" INTEGER NOT NULL,
    "note" TEXT,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "created_by" UUID,

    CONSTRAINT "grading_scale_versions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "grading_scale_items" (
    "id" UUID NOT NULL,
    "version_id" UUID NOT NULL,
    "sort_order" INTEGER NOT NULL,
    "code" TEXT NOT NULL,
    "label" TEXT NOT NULL,
    "min_score" DECIMAL(9,4) NOT NULL,
    "min_inclusive" BOOLEAN NOT NULL,

    CONSTRAINT "grading_scale_items_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "evaluation_periods" (
    "id" UUID NOT NULL,
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "year" INTEGER NOT NULL,
    "performance_start" DATE NOT NULL,
    "performance_end" DATE NOT NULL,
    "open_date" DATE NOT NULL,
    "due_date" DATE NOT NULL,
    "approval_due_date" DATE NOT NULL,
    "description" TEXT,
    "status" "PeriodStatus" NOT NULL DEFAULT 'DRAFT',
    "grading_scale_version_id" UUID,
    "score_visible_to_evaluator" BOOLEAN,
    "version" INTEGER NOT NULL DEFAULT 1,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,
    "created_by" UUID,
    "updated_by" UUID,

    CONSTRAINT "evaluation_periods_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "period_template_rules" (
    "id" UUID NOT NULL,
    "period_id" UUID NOT NULL,
    "department_id" UUID,
    "position_id" UUID,
    "template_version_id" UUID NOT NULL,
    "priority" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "period_template_rules_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "evaluation_assignments" (
    "id" UUID NOT NULL,
    "period_id" UUID NOT NULL,
    "employee_id" UUID NOT NULL,
    "evaluator_user_id" UUID NOT NULL,
    "evaluator_type" "EvaluatorType" NOT NULL DEFAULT 'PRIMARY',
    "template_version_id" UUID NOT NULL,
    "approver_user_id" UUID,
    "assigned_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "due_date" DATE NOT NULL,
    "is_cancelled" BOOLEAN NOT NULL DEFAULT false,
    "cancel_reason" TEXT,
    "version" INTEGER NOT NULL DEFAULT 1,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,
    "created_by" UUID,
    "updated_by" UUID,

    CONSTRAINT "evaluation_assignments_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "evaluations" (
    "id" UUID NOT NULL,
    "assignment_id" UUID NOT NULL,
    "status" "EvaluationStatus" NOT NULL DEFAULT 'PENDING',
    "version" INTEGER NOT NULL DEFAULT 1,
    "employee_code" TEXT NOT NULL,
    "employee_name" TEXT NOT NULL,
    "department_id" UUID NOT NULL,
    "department_name" TEXT NOT NULL,
    "position_id" UUID NOT NULL,
    "position_name" TEXT NOT NULL,
    "evaluator_name" TEXT NOT NULL,
    "approver_name" TEXT,
    "template_name" TEXT NOT NULL,
    "template_version_no" INTEGER NOT NULL,
    "strengths" TEXT,
    "improvements" TEXT,
    "development_plan" TEXT,
    "additional_comments" TEXT,
    "final_score_raw" DECIMAL(14,10),
    "final_score" DECIMAL(7,4),
    "grade_code" TEXT,
    "grade_label" TEXT,
    "grading_scale_version_id" UUID,
    "score_breakdown" JSONB,
    "calculated_at" TIMESTAMPTZ(3),
    "started_at" TIMESTAMPTZ(3),
    "last_saved_at" TIMESTAMPTZ(3),
    "submitted_at" TIMESTAMPTZ(3),
    "submit_count" INTEGER NOT NULL DEFAULT 0,
    "approved_by" UUID,
    "approved_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "evaluations_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "evaluation_answers" (
    "id" UUID NOT NULL,
    "evaluation_id" UUID NOT NULL,
    "template_question_id" UUID NOT NULL,
    "option_id" UUID,
    "numeric_value" DECIMAL(14,4),
    "boolean_value" BOOLEAN,
    "text_value" TEXT,
    "is_na" BOOLEAN NOT NULL DEFAULT false,
    "na_reason" TEXT,
    "comment" TEXT,
    "normalized_score" DECIMAL(9,4),
    "effective_weight" DECIMAL(9,4),
    "weighted_score" DECIMAL(9,4),
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "evaluation_answers_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "evaluation_section_scores" (
    "evaluation_id" UUID NOT NULL,
    "template_section_id" UUID NOT NULL,
    "raw_score" DECIMAL(9,4),
    "section_weight" DECIMAL(9,4) NOT NULL,
    "effective_weight" DECIMAL(9,4) NOT NULL,
    "weighted_score" DECIMAL(9,4) NOT NULL,

    CONSTRAINT "evaluation_section_scores_pkey" PRIMARY KEY ("evaluation_id","template_section_id")
);

-- CreateTable
CREATE TABLE "evaluation_revisions" (
    "id" UUID NOT NULL,
    "evaluation_id" UUID NOT NULL,
    "revision_no" INTEGER NOT NULL,
    "trigger" "RevisionTrigger" NOT NULL,
    "snapshot" JSONB NOT NULL,
    "created_by" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "evaluation_revisions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "evaluation_reviews" (
    "id" UUID NOT NULL,
    "evaluation_id" UUID NOT NULL,
    "action" "ReviewAction" NOT NULL,
    "reason" TEXT,
    "actor_user_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "evaluation_reviews_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "evaluation_status_history" (
    "id" UUID NOT NULL,
    "evaluation_id" UUID NOT NULL,
    "from_status" "EvaluationStatus",
    "to_status" "EvaluationStatus" NOT NULL,
    "actor_user_id" UUID NOT NULL,
    "reason" TEXT,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "evaluation_status_history_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "audit_logs" (
    "id" BIGSERIAL NOT NULL,
    "user_id" UUID,
    "action" TEXT NOT NULL,
    "module" TEXT NOT NULL,
    "record_id" TEXT,
    "previous_value" JSONB,
    "new_value" JSONB,
    "reason" TEXT,
    "ip" TEXT,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "audit_logs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "system_settings" (
    "key" TEXT NOT NULL,
    "value" JSONB NOT NULL,
    "version" INTEGER NOT NULL DEFAULT 1,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,
    "updated_by" UUID,

    CONSTRAINT "system_settings_pkey" PRIMARY KEY ("key")
);

-- CreateIndex
CREATE UNIQUE INDEX "users_username_key" ON "users"("username");

-- CreateIndex
CREATE UNIQUE INDEX "users_employee_id_key" ON "users"("employee_id");

-- CreateIndex
CREATE UNIQUE INDEX "roles_code_key" ON "roles"("code");

-- CreateIndex
CREATE UNIQUE INDEX "permissions_code_key" ON "permissions"("code");

-- CreateIndex
CREATE INDEX "permissions_module_idx" ON "permissions"("module");

-- CreateIndex
CREATE INDEX "user_roles_role_id_idx" ON "user_roles"("role_id");

-- CreateIndex
CREATE INDEX "role_permissions_permission_id_idx" ON "role_permissions"("permission_id");

-- CreateIndex
CREATE INDEX "user_department_scopes_department_id_idx" ON "user_department_scopes"("department_id");

-- CreateIndex
CREATE INDEX "login_attempts_key_attempted_at_idx" ON "login_attempts"("key", "attempted_at");

-- CreateIndex
CREATE UNIQUE INDEX "departments_code_key" ON "departments"("code");

-- CreateIndex
CREATE UNIQUE INDEX "positions_code_key" ON "positions"("code");

-- CreateIndex
CREATE INDEX "positions_department_id_idx" ON "positions"("department_id");

-- CreateIndex
CREATE UNIQUE INDEX "employees_employee_code_key" ON "employees"("employee_code");

-- CreateIndex
CREATE INDEX "employees_department_id_idx" ON "employees"("department_id");

-- CreateIndex
CREATE INDEX "employees_position_id_idx" ON "employees"("position_id");

-- CreateIndex
CREATE INDEX "employees_status_idx" ON "employees"("status");

-- CreateIndex
CREATE INDEX "employee_supervisors_employee_id_idx" ON "employee_supervisors"("employee_id");

-- CreateIndex
CREATE INDEX "employee_supervisors_supervisor_employee_id_idx" ON "employee_supervisors"("supervisor_employee_id");

-- CreateIndex
CREATE INDEX "import_batches_created_by_created_at_idx" ON "import_batches"("created_by", "created_at");

-- CreateIndex
CREATE UNIQUE INDEX "question_categories_code_key" ON "question_categories"("code");

-- CreateIndex
CREATE UNIQUE INDEX "questions_code_key" ON "questions"("code");

-- CreateIndex
CREATE INDEX "questions_category_id_idx" ON "questions"("category_id");

-- CreateIndex
CREATE INDEX "questions_type_idx" ON "questions"("type");

-- CreateIndex
CREATE INDEX "questions_is_active_idx" ON "questions"("is_active");

-- CreateIndex
CREATE UNIQUE INDEX "question_options_question_id_sort_order_key" ON "question_options"("question_id", "sort_order");

-- CreateIndex
CREATE INDEX "question_departments_department_id_idx" ON "question_departments"("department_id");

-- CreateIndex
CREATE INDEX "question_positions_position_id_idx" ON "question_positions"("position_id");

-- CreateIndex
CREATE UNIQUE INDEX "evaluation_templates_code_key" ON "evaluation_templates"("code");

-- CreateIndex
CREATE INDEX "template_departments_department_id_idx" ON "template_departments"("department_id");

-- CreateIndex
CREATE INDEX "template_positions_position_id_idx" ON "template_positions"("position_id");

-- CreateIndex
CREATE INDEX "template_versions_status_idx" ON "template_versions"("status");

-- CreateIndex
CREATE UNIQUE INDEX "template_versions_template_id_version_no_key" ON "template_versions"("template_id", "version_no");

-- CreateIndex
CREATE INDEX "template_sections_template_version_id_sort_order_idx" ON "template_sections"("template_version_id", "sort_order");

-- CreateIndex
CREATE INDEX "template_questions_section_id_sort_order_idx" ON "template_questions"("section_id", "sort_order");

-- CreateIndex
CREATE INDEX "template_questions_source_question_id_idx" ON "template_questions"("source_question_id");

-- CreateIndex
CREATE UNIQUE INDEX "template_question_options_template_question_id_sort_order_key" ON "template_question_options"("template_question_id", "sort_order");

-- CreateIndex
CREATE UNIQUE INDEX "grading_scales_code_key" ON "grading_scales"("code");

-- CreateIndex
CREATE UNIQUE INDEX "grading_scale_versions_scale_id_version_no_key" ON "grading_scale_versions"("scale_id", "version_no");

-- CreateIndex
CREATE UNIQUE INDEX "grading_scale_items_version_id_sort_order_key" ON "grading_scale_items"("version_id", "sort_order");

-- CreateIndex
CREATE UNIQUE INDEX "grading_scale_items_version_id_code_key" ON "grading_scale_items"("version_id", "code");

-- CreateIndex
CREATE UNIQUE INDEX "evaluation_periods_code_key" ON "evaluation_periods"("code");

-- CreateIndex
CREATE INDEX "evaluation_periods_year_idx" ON "evaluation_periods"("year");

-- CreateIndex
CREATE INDEX "evaluation_periods_status_idx" ON "evaluation_periods"("status");

-- CreateIndex
CREATE INDEX "period_template_rules_period_id_idx" ON "period_template_rules"("period_id");

-- CreateIndex
CREATE INDEX "evaluation_assignments_period_id_idx" ON "evaluation_assignments"("period_id");

-- CreateIndex
CREATE INDEX "evaluation_assignments_employee_id_idx" ON "evaluation_assignments"("employee_id");

-- CreateIndex
CREATE INDEX "evaluation_assignments_evaluator_user_id_idx" ON "evaluation_assignments"("evaluator_user_id");

-- CreateIndex
CREATE INDEX "evaluation_assignments_approver_user_id_idx" ON "evaluation_assignments"("approver_user_id");

-- CreateIndex
CREATE UNIQUE INDEX "evaluations_assignment_id_key" ON "evaluations"("assignment_id");

-- CreateIndex
CREATE INDEX "evaluations_status_idx" ON "evaluations"("status");

-- CreateIndex
CREATE INDEX "evaluations_department_id_idx" ON "evaluations"("department_id");

-- CreateIndex
CREATE INDEX "evaluations_position_id_idx" ON "evaluations"("position_id");

-- CreateIndex
CREATE INDEX "evaluation_answers_template_question_id_idx" ON "evaluation_answers"("template_question_id");

-- CreateIndex
CREATE UNIQUE INDEX "evaluation_answers_evaluation_id_template_question_id_key" ON "evaluation_answers"("evaluation_id", "template_question_id");

-- CreateIndex
CREATE INDEX "evaluation_section_scores_template_section_id_idx" ON "evaluation_section_scores"("template_section_id");

-- CreateIndex
CREATE UNIQUE INDEX "evaluation_revisions_evaluation_id_revision_no_key" ON "evaluation_revisions"("evaluation_id", "revision_no");

-- CreateIndex
CREATE INDEX "evaluation_reviews_evaluation_id_created_at_idx" ON "evaluation_reviews"("evaluation_id", "created_at");

-- CreateIndex
CREATE INDEX "evaluation_status_history_evaluation_id_created_at_idx" ON "evaluation_status_history"("evaluation_id", "created_at");

-- CreateIndex
CREATE INDEX "audit_logs_module_record_id_idx" ON "audit_logs"("module", "record_id");

-- CreateIndex
CREATE INDEX "audit_logs_user_id_created_at_idx" ON "audit_logs"("user_id", "created_at");

-- CreateIndex
CREATE INDEX "audit_logs_created_at_idx" ON "audit_logs"("created_at");

-- AddForeignKey
ALTER TABLE "users" ADD CONSTRAINT "users_employee_id_fkey" FOREIGN KEY ("employee_id") REFERENCES "employees"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "user_roles" ADD CONSTRAINT "user_roles_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "user_roles" ADD CONSTRAINT "user_roles_role_id_fkey" FOREIGN KEY ("role_id") REFERENCES "roles"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "role_permissions" ADD CONSTRAINT "role_permissions_role_id_fkey" FOREIGN KEY ("role_id") REFERENCES "roles"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "role_permissions" ADD CONSTRAINT "role_permissions_permission_id_fkey" FOREIGN KEY ("permission_id") REFERENCES "permissions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "user_department_scopes" ADD CONSTRAINT "user_department_scopes_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "user_department_scopes" ADD CONSTRAINT "user_department_scopes_department_id_fkey" FOREIGN KEY ("department_id") REFERENCES "departments"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "departments" ADD CONSTRAINT "departments_default_approver_user_id_fkey" FOREIGN KEY ("default_approver_user_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "positions" ADD CONSTRAINT "positions_department_id_fkey" FOREIGN KEY ("department_id") REFERENCES "departments"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "employees" ADD CONSTRAINT "employees_department_id_fkey" FOREIGN KEY ("department_id") REFERENCES "departments"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "employees" ADD CONSTRAINT "employees_position_id_fkey" FOREIGN KEY ("position_id") REFERENCES "positions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "employee_supervisors" ADD CONSTRAINT "employee_supervisors_employee_id_fkey" FOREIGN KEY ("employee_id") REFERENCES "employees"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "employee_supervisors" ADD CONSTRAINT "employee_supervisors_supervisor_employee_id_fkey" FOREIGN KEY ("supervisor_employee_id") REFERENCES "employees"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "questions" ADD CONSTRAINT "questions_category_id_fkey" FOREIGN KEY ("category_id") REFERENCES "question_categories"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "question_options" ADD CONSTRAINT "question_options_question_id_fkey" FOREIGN KEY ("question_id") REFERENCES "questions"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "question_departments" ADD CONSTRAINT "question_departments_question_id_fkey" FOREIGN KEY ("question_id") REFERENCES "questions"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "question_departments" ADD CONSTRAINT "question_departments_department_id_fkey" FOREIGN KEY ("department_id") REFERENCES "departments"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "question_positions" ADD CONSTRAINT "question_positions_question_id_fkey" FOREIGN KEY ("question_id") REFERENCES "questions"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "question_positions" ADD CONSTRAINT "question_positions_position_id_fkey" FOREIGN KEY ("position_id") REFERENCES "positions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "template_departments" ADD CONSTRAINT "template_departments_template_id_fkey" FOREIGN KEY ("template_id") REFERENCES "evaluation_templates"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "template_departments" ADD CONSTRAINT "template_departments_department_id_fkey" FOREIGN KEY ("department_id") REFERENCES "departments"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "template_positions" ADD CONSTRAINT "template_positions_template_id_fkey" FOREIGN KEY ("template_id") REFERENCES "evaluation_templates"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "template_positions" ADD CONSTRAINT "template_positions_position_id_fkey" FOREIGN KEY ("position_id") REFERENCES "positions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "template_versions" ADD CONSTRAINT "template_versions_template_id_fkey" FOREIGN KEY ("template_id") REFERENCES "evaluation_templates"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "template_sections" ADD CONSTRAINT "template_sections_template_version_id_fkey" FOREIGN KEY ("template_version_id") REFERENCES "template_versions"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "template_questions" ADD CONSTRAINT "template_questions_section_id_fkey" FOREIGN KEY ("section_id") REFERENCES "template_sections"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "template_questions" ADD CONSTRAINT "template_questions_source_question_id_fkey" FOREIGN KEY ("source_question_id") REFERENCES "questions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "template_question_options" ADD CONSTRAINT "template_question_options_template_question_id_fkey" FOREIGN KEY ("template_question_id") REFERENCES "template_questions"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "grading_scale_versions" ADD CONSTRAINT "grading_scale_versions_scale_id_fkey" FOREIGN KEY ("scale_id") REFERENCES "grading_scales"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "grading_scale_items" ADD CONSTRAINT "grading_scale_items_version_id_fkey" FOREIGN KEY ("version_id") REFERENCES "grading_scale_versions"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "evaluation_periods" ADD CONSTRAINT "evaluation_periods_grading_scale_version_id_fkey" FOREIGN KEY ("grading_scale_version_id") REFERENCES "grading_scale_versions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "period_template_rules" ADD CONSTRAINT "period_template_rules_period_id_fkey" FOREIGN KEY ("period_id") REFERENCES "evaluation_periods"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "period_template_rules" ADD CONSTRAINT "period_template_rules_department_id_fkey" FOREIGN KEY ("department_id") REFERENCES "departments"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "period_template_rules" ADD CONSTRAINT "period_template_rules_position_id_fkey" FOREIGN KEY ("position_id") REFERENCES "positions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "period_template_rules" ADD CONSTRAINT "period_template_rules_template_version_id_fkey" FOREIGN KEY ("template_version_id") REFERENCES "template_versions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "evaluation_assignments" ADD CONSTRAINT "evaluation_assignments_period_id_fkey" FOREIGN KEY ("period_id") REFERENCES "evaluation_periods"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "evaluation_assignments" ADD CONSTRAINT "evaluation_assignments_employee_id_fkey" FOREIGN KEY ("employee_id") REFERENCES "employees"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "evaluation_assignments" ADD CONSTRAINT "evaluation_assignments_evaluator_user_id_fkey" FOREIGN KEY ("evaluator_user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "evaluation_assignments" ADD CONSTRAINT "evaluation_assignments_approver_user_id_fkey" FOREIGN KEY ("approver_user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "evaluation_assignments" ADD CONSTRAINT "evaluation_assignments_template_version_id_fkey" FOREIGN KEY ("template_version_id") REFERENCES "template_versions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "evaluations" ADD CONSTRAINT "evaluations_assignment_id_fkey" FOREIGN KEY ("assignment_id") REFERENCES "evaluation_assignments"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "evaluations" ADD CONSTRAINT "evaluations_grading_scale_version_id_fkey" FOREIGN KEY ("grading_scale_version_id") REFERENCES "grading_scale_versions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "evaluations" ADD CONSTRAINT "evaluations_approved_by_fkey" FOREIGN KEY ("approved_by") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "evaluation_answers" ADD CONSTRAINT "evaluation_answers_evaluation_id_fkey" FOREIGN KEY ("evaluation_id") REFERENCES "evaluations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "evaluation_answers" ADD CONSTRAINT "evaluation_answers_template_question_id_fkey" FOREIGN KEY ("template_question_id") REFERENCES "template_questions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "evaluation_answers" ADD CONSTRAINT "evaluation_answers_option_id_fkey" FOREIGN KEY ("option_id") REFERENCES "template_question_options"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "evaluation_section_scores" ADD CONSTRAINT "evaluation_section_scores_evaluation_id_fkey" FOREIGN KEY ("evaluation_id") REFERENCES "evaluations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "evaluation_section_scores" ADD CONSTRAINT "evaluation_section_scores_template_section_id_fkey" FOREIGN KEY ("template_section_id") REFERENCES "template_sections"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "evaluation_revisions" ADD CONSTRAINT "evaluation_revisions_evaluation_id_fkey" FOREIGN KEY ("evaluation_id") REFERENCES "evaluations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "evaluation_revisions" ADD CONSTRAINT "evaluation_revisions_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "evaluation_reviews" ADD CONSTRAINT "evaluation_reviews_evaluation_id_fkey" FOREIGN KEY ("evaluation_id") REFERENCES "evaluations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "evaluation_reviews" ADD CONSTRAINT "evaluation_reviews_actor_user_id_fkey" FOREIGN KEY ("actor_user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "evaluation_status_history" ADD CONSTRAINT "evaluation_status_history_evaluation_id_fkey" FOREIGN KEY ("evaluation_id") REFERENCES "evaluations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "evaluation_status_history" ADD CONSTRAINT "evaluation_status_history_actor_user_id_fkey" FOREIGN KEY ("actor_user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "audit_logs" ADD CONSTRAINT "audit_logs_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
