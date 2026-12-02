-- CreateTable
CREATE TABLE "period_participants" (
    "period_id" UUID NOT NULL,
    "employee_id" UUID NOT NULL,
    "added_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "added_by" UUID,

    CONSTRAINT "period_participants_pkey" PRIMARY KEY ("period_id","employee_id")
);

-- CreateIndex
CREATE INDEX "period_participants_employee_id_idx" ON "period_participants"("employee_id");

-- AddForeignKey
ALTER TABLE "period_participants" ADD CONSTRAINT "period_participants_period_id_fkey" FOREIGN KEY ("period_id") REFERENCES "evaluation_periods"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "period_participants" ADD CONSTRAINT "period_participants_employee_id_fkey" FOREIGN KEY ("employee_id") REFERENCES "employees"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

