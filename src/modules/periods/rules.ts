export interface RuleLike {
  id: string;
  departmentId: string | null;
  positionId: string | null;
  templateVersionId: string;
}

/**
 * Template for one employee (D-49): a rule naming the position (and, if set, the department) wins,
 * then a department-only rule, then a rule that names neither (applies to everyone).
 */
export function resolveTemplateRule<R extends RuleLike>(
  rules: R[],
  employee: { departmentId: string; positionId: string },
): R | null {
  const exact = rules.find(
    (r) => r.positionId === employee.positionId && r.departmentId === employee.departmentId,
  );
  if (exact) return exact;
  const byPosition = rules.find(
    (r) => r.positionId === employee.positionId && r.departmentId === null,
  );
  if (byPosition) return byPosition;
  const byDepartment = rules.find(
    (r) => r.positionId === null && r.departmentId === employee.departmentId,
  );
  if (byDepartment) return byDepartment;
  return rules.find((r) => r.positionId === null && r.departmentId === null) ?? null;
}

/** Indexes of rules that repeat an earlier (department, position) pair. */
export function duplicateRuleKeys(
  rules: Pick<RuleLike, 'departmentId' | 'positionId'>[],
): number[] {
  const seen = new Set<string>();
  const dup: number[] = [];
  rules.forEach((r, i) => {
    const key = `${r.departmentId ?? '*'}|${r.positionId ?? '*'}`;
    if (seen.has(key)) dup.push(i);
    seen.add(key);
  });
  return dup;
}
