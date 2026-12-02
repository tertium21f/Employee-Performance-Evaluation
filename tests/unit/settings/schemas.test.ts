import { describe, expect, it } from 'vitest';
import { validateGradingScale, DEFAULT_GRADING_ITEMS } from '@/modules/grading';
import { DEFAULT_ROLES, PERMISSIONS } from '@/modules/rbac/permissions';
import { SETTINGS_DEFAULTS, SETTINGS_SCHEMAS, type SettingKey } from '@/modules/settings/schemas';

describe('settings schemas', () => {
  it('every default parses with its own schema', () => {
    for (const key of Object.keys(SETTINGS_SCHEMAS) as SettingKey[]) {
      expect(SETTINGS_SCHEMAS[key].safeParse(SETTINGS_DEFAULTS[key]).success, key).toBe(true);
    }
  });

  it('defaults match the spec', () => {
    expect(SETTINGS_DEFAULTS['locale.timezone']).toBe('Asia/Bangkok');
    expect(SETTINGS_DEFAULTS['scoring.decimalPrecision']).toBe(2);
    expect(SETTINGS_DEFAULTS['workflow.allowSelfApproval']).toBe(false);
    expect(SETTINGS_DEFAULTS['evaluation.scoreVisibleToEvaluator']).toBe(true);
    expect(SETTINGS_DEFAULTS['scoring.defaultRatingScale'].map((o) => o.score)).toEqual([
      '20',
      '50',
      '80',
      '90',
      '100',
    ]);
  });

  it('rejects decimal precision above 4', () => {
    expect(SETTINGS_SCHEMAS['scoring.decimalPrecision'].safeParse(5).success).toBe(false);
  });

  it('rejects password minimum length below 10', () => {
    expect(SETTINGS_SCHEMAS['auth.passwordMinLength'].safeParse(8).success).toBe(false);
  });

  it('rejects a session longer than 24 hours', () => {
    expect(SETTINGS_SCHEMAS['auth.sessionHours'].safeParse(25).success).toBe(false);
  });
});

describe('permission catalog', () => {
  it('has no duplicate codes', () => {
    const codes = PERMISSIONS.map((p) => p.code);
    expect(new Set(codes).size).toBe(codes.length);
  });

  it('codes follow module.action', () => {
    for (const p of PERMISSIONS) expect(p.code).toBe(`${p.module}.${p.action}`);
  });

  it('every role permission exists in the catalog', () => {
    const codes = new Set(PERMISSIONS.map((p) => p.code));
    for (const role of DEFAULT_ROLES) {
      for (const code of role.permissions)
        expect(codes.has(code), `${role.code}:${code}`).toBe(true);
    }
  });

  it('includes the workflow permissions used by TRANSITIONS', () => {
    const codes = PERMISSIONS.map((p) => p.code);
    for (const c of [
      'evaluation.edit',
      'evaluation.submit',
      'evaluation.approve',
      'evaluation.reopen',
      'assignment.manage',
    ]) {
      expect(codes).toContain(c);
    }
  });

  it('supervisor cannot approve and approver cannot submit', () => {
    const sup = DEFAULT_ROLES.find((r) => r.code === 'SUPERVISOR')!;
    const app = DEFAULT_ROLES.find((r) => r.code === 'APPROVER')!;
    expect(sup.permissions).not.toContain('evaluation.approve');
    expect(app.permissions).not.toContain('evaluation.submit');
  });

  it('default grading scale is valid', () => {
    expect(validateGradingScale(DEFAULT_GRADING_ITEMS)).toEqual([]);
  });
});
