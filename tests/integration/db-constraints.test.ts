import { afterAll, describe, expect, it } from 'vitest';
import { makeDraftTemplate, makeEmployee, makePeriod, makeUser, next, testDb } from './helpers';

const db = testDb();

afterAll(async () => {
  await db.$disconnect();
});

async function makeAssignment(isCancelled = false, employeeId?: string, periodId?: string) {
  const employee = employeeId ? { id: employeeId } : await makeEmployee(db);
  const period = periodId ? { id: periodId } : await makePeriod(db);
  const evaluator = await makeUser(db);
  const { version } = await makeDraftTemplate(db);
  return db.evaluationAssignment.create({
    data: {
      periodId: period.id,
      employeeId: employee.id,
      evaluatorUserId: evaluator.id,
      templateVersionId: version.id,
      dueDate: new Date('2026-12-15'),
      isCancelled,
    },
  });
}

describe('database integrity guards', () => {
  it('employee_code unique', async () => {
    const code = `WH-${next()}`;
    await makeEmployee(db, { code });
    await expect(makeEmployee(db, { code })).rejects.toMatchObject({ code: 'P2002' });
  });

  it('one active primary supervisor', async () => {
    const e = await makeEmployee(db);
    const s1 = await makeEmployee(db);
    const s2 = await makeEmployee(db);
    await db.employeeSupervisor.create({
      data: { employeeId: e.id, supervisorEmployeeId: s1.id, isPrimary: true },
    });
    await expect(
      db.employeeSupervisor.create({
        data: { employeeId: e.id, supervisorEmployeeId: s2.id, isPrimary: true },
      }),
    ).rejects.toThrow();
    // an ended primary relationship does not block a new one
    await db.employeeSupervisor.updateMany({
      where: { employeeId: e.id },
      data: { effectiveTo: new Date() },
    });
    await expect(
      db.employeeSupervisor.create({
        data: { employeeId: e.id, supervisorEmployeeId: s2.id, isPrimary: true },
      }),
    ).resolves.toBeTruthy();
  });

  it('supervisor cannot be self', async () => {
    const e = await makeEmployee(db);
    await expect(
      db.employeeSupervisor.create({ data: { employeeId: e.id, supervisorEmployeeId: e.id } }),
    ).rejects.toThrow(/employee_supervisors_not_self/);
  });

  it('no duplicate primary assignment', async () => {
    const first = await makeAssignment();
    await expect(makeAssignment(false, first.employeeId, first.periodId)).rejects.toThrow();
  });

  it('cancelled assignment does not block a new primary assignment', async () => {
    const first = await makeAssignment(true);
    await expect(makeAssignment(false, first.employeeId, first.periodId)).resolves.toBeTruthy();
  });

  it('audit log append only', async () => {
    const log = await db.auditLog.create({
      data: { action: 'TEST', module: 'test', recordId: '1' },
    });
    await expect(
      db.auditLog.update({ where: { id: log.id }, data: { action: 'HACK' } }),
    ).rejects.toThrow(/append-only/);
    await expect(db.auditLog.delete({ where: { id: log.id } })).rejects.toThrow(/append-only/);
    await expect(db.$executeRawUnsafe('TRUNCATE audit_logs')).rejects.toThrow(/append-only/);
  });

  it('draft template content is editable', async () => {
    const { question } = await makeDraftTemplate(db);
    await expect(
      db.templateQuestion.update({ where: { id: question.id }, data: { weight: 50 } }),
    ).resolves.toBeTruthy();
  });

  it('published template immutable', async () => {
    const { version, section, question } = await makeDraftTemplate(db);
    await db.templateVersion.update({
      where: { id: version.id },
      data: { status: 'PUBLISHED', publishedAt: new Date() },
    });
    await expect(
      db.templateQuestion.update({ where: { id: question.id }, data: { weight: 50 } }),
    ).rejects.toThrow(/cannot be modified/);
    await expect(
      db.templateQuestion.create({
        data: {
          sectionId: section.id,
          sortOrder: 2,
          code: 'Q2',
          title: 'x',
          type: 'TEXT',
          weight: 0,
        },
      }),
    ).rejects.toThrow(/cannot be modified/);
    await expect(db.templateSection.delete({ where: { id: section.id } })).rejects.toThrow(
      /cannot be modified/,
    );
    await expect(
      db.templateVersion.update({ where: { id: version.id }, data: { name: 'renamed' } }),
    ).rejects.toThrow(/cannot be modified/);
    await expect(
      db.templateVersion.update({ where: { id: version.id }, data: { status: 'DRAFT' } }),
    ).rejects.toThrow(/cannot be modified/);
    await expect(db.templateVersion.delete({ where: { id: version.id } })).rejects.toThrow(
      /cannot be deleted/,
    );
  });

  it('published template can be archived, archived cannot be republished', async () => {
    const { version } = await makeDraftTemplate(db);
    await db.templateVersion.update({ where: { id: version.id }, data: { status: 'PUBLISHED' } });
    await expect(
      db.templateVersion.update({ where: { id: version.id }, data: { status: 'ARCHIVED' } }),
    ).resolves.toMatchObject({ status: 'ARCHIVED' });
    await expect(
      db.templateVersion.update({ where: { id: version.id }, data: { status: 'PUBLISHED' } }),
    ).rejects.toThrow(/cannot be modified/);
  });

  it('draft template version can be deleted with its content', async () => {
    const { version } = await makeDraftTemplate(db);
    await expect(db.templateVersion.delete({ where: { id: version.id } })).resolves.toBeTruthy();
  });

  it('single draft per template', async () => {
    const { template } = await makeDraftTemplate(db);
    await expect(
      db.templateVersion.create({ data: { templateId: template.id, versionNo: 2, name: 'v2' } }),
    ).rejects.toThrow();
  });

  it('restrict delete employee with evaluation', async () => {
    const a = await makeAssignment();
    await expect(db.employee.delete({ where: { id: a.employeeId } })).rejects.toMatchObject({
      code: 'P2003',
    });
  });

  it('weight range check', async () => {
    const { section } = await makeDraftTemplate(db);
    await expect(
      db.templateSection.update({ where: { id: section.id }, data: { weight: 101 } }),
    ).rejects.toThrow(/weight_range/);
  });

  it('a question cannot be moved out of a published version', async () => {
    const published = await makeDraftTemplate(db);
    const draft = await makeDraftTemplate(db);
    await db.templateVersion.update({
      where: { id: published.version.id },
      data: { status: 'PUBLISHED' },
    });
    await expect(
      db.templateQuestion.update({
        where: { id: published.question.id },
        data: { sectionId: draft.section.id },
      }),
    ).rejects.toThrow(/cannot move/);
  });

  it('an option cannot be moved out of a published version', async () => {
    const published = await makeDraftTemplate(db);
    const draft = await makeDraftTemplate(db);
    const option = await db.templateQuestionOption.create({
      data: { templateQuestionId: published.question.id, sortOrder: 1, valueLabel: '1', score: 20 },
    });
    await db.templateVersion.update({
      where: { id: published.version.id },
      data: { status: 'PUBLISHED' },
    });
    await expect(
      db.templateQuestionOption.update({
        where: { id: option.id },
        data: { templateQuestionId: draft.question.id },
      }),
    ).rejects.toThrow(/cannot move/);
  });
});
