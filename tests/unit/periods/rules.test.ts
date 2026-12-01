import { describe, expect, it } from 'vitest';
import { duplicateRuleKeys, resolveTemplateRule, type RuleLike } from '@/modules/periods/rules';

const rule = (id: string, departmentId: string | null, positionId: string | null): RuleLike => ({
  id,
  departmentId,
  positionId,
  templateVersionId: `tv-${id}`,
});
const rules = [
  rule('T0', null, null),
  rule('T1', 'WH', null),
  rule('T2', null, 'PICKER'),
  rule('T3', 'WH', 'CHECKER'),
];

describe('resolveTemplateRule', () => {
  it('position beats department beats the general rule', () => {
    expect(resolveTemplateRule(rules, { departmentId: 'WH', positionId: 'PICKER' })?.id).toBe('T2');
    expect(resolveTemplateRule(rules, { departmentId: 'WH', positionId: 'CHECKER' })?.id).toBe(
      'T3',
    );
    expect(resolveTemplateRule(rules, { departmentId: 'WH', positionId: 'DRIVER' })?.id).toBe('T1');
    expect(resolveTemplateRule(rules, { departmentId: 'DL', positionId: 'DRIVER' })?.id).toBe('T0');
  });

  it('a department+position rule needs both to match', () => {
    expect(resolveTemplateRule(rules, { departmentId: 'DL', positionId: 'CHECKER' })?.id).toBe(
      'T0',
    );
  });

  it('returns null when nothing matches and there is no general rule', () => {
    expect(
      resolveTemplateRule(rules.slice(1), { departmentId: 'DL', positionId: 'DRIVER' }),
    ).toBeNull();
  });
});

describe('duplicateRuleKeys', () => {
  it('flags repeated department/position pairs', () => {
    expect(duplicateRuleKeys([rule('a', 'WH', null), rule('b', 'WH', null)])).toEqual([1]);
    expect(duplicateRuleKeys([rule('a', 'WH', null), rule('b', 'WH', 'PICKER')])).toEqual([]);
  });
});
