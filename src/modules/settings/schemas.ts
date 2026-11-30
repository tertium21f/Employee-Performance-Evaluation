import { z } from 'zod';

const ratingOption = z.object({
  level: z.number().int().min(0),
  description: z.string().min(1),
  score: z.string().regex(/^\d+(\.\d+)?$/),
});

export const SETTINGS_SCHEMAS = {
  'company.name': z.string().min(1).max(200),
  'company.logoPath': z.string().nullable(),
  'locale.timezone': z.string().min(1),
  'locale.dateFormat': z.string().min(1),
  'scoring.decimalPrecision': z.number().int().min(0).max(4),
  'scoring.defaultRatingScale': z.array(ratingOption).min(2),
  'scoring.defaultGradingScaleCode': z.string().min(1),
  'evaluation.scoreVisibleToEvaluator': z.boolean(),
  'evaluation.requireSummaryFields': z.object({
    strengths: z.boolean(),
    improvements: z.boolean(),
    developmentPlan: z.boolean(),
  }),
  'workflow.allowSelfApproval': z.boolean(),
  'auth.sessionHours': z.number().int().min(1).max(24),
  'auth.passwordMinLength': z.number().int().min(10).max(128),
} as const;

export type SettingKey = keyof typeof SETTINGS_SCHEMAS;
export type SettingValue<K extends SettingKey> = z.infer<(typeof SETTINGS_SCHEMAS)[K]>;

/** Spec §4.14 defaults: Thai, Asia/Bangkok, 2 decimal places; Spec §4.4 rating mapping. */
export const SETTINGS_DEFAULTS: { [K in SettingKey]: SettingValue<K> } = {
  'company.name': 'บริษัทของคุณ',
  'company.logoPath': null,
  'locale.timezone': 'Asia/Bangkok',
  'locale.dateFormat': 'dd/MM/yyyy',
  'scoring.decimalPrecision': 2,
  'scoring.defaultRatingScale': [
    { level: 1, description: 'ต้องปรับปรุงอย่างมาก', score: '20' },
    { level: 2, description: 'ต่ำกว่ามาตรฐาน', score: '50' },
    { level: 3, description: 'เป็นไปตามมาตรฐาน', score: '80' },
    { level: 4, description: 'สูงกว่ามาตรฐาน', score: '90' },
    { level: 5, description: 'ดีเยี่ยม', score: '100' },
  ],
  'scoring.defaultGradingScaleCode': 'DEFAULT',
  'evaluation.scoreVisibleToEvaluator': true,
  'evaluation.requireSummaryFields': { strengths: true, improvements: true, developmentPlan: true },
  'workflow.allowSelfApproval': false,
  'auth.sessionHours': 8,
  'auth.passwordMinLength': 10,
};
