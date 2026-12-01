'use client';

import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import type { DraftSummary } from '@/modules/evaluations/form-state';

const FIELDS = [
  ['strengths', 'จุดแข็งของพนักงาน'],
  ['improvements', 'จุดที่ควรปรับปรุง'],
  ['developmentPlan', 'แนวทางพัฒนาพนักงาน'],
  ['additionalComments', 'ความคิดเห็นเพิ่มเติม'],
] as const;

export function SummaryBlock({
  value,
  required,
  errors,
  disabled,
  onChange,
  scores,
}: {
  value: DraftSummary;
  required: { strengths: boolean; improvements: boolean; developmentPlan: boolean };
  errors: Record<string, string[]>;
  disabled: boolean;
  onChange: (v: DraftSummary) => void;
  scores?: React.ReactNode;
}) {
  return (
    <Card data-section="summary" id="section-summary">
      <CardHeader>
        <CardTitle>สรุปผลการประเมิน</CardTitle>
      </CardHeader>
      <CardContent className="grid gap-4">
        {FIELDS.map(([k, label]) => {
          const req = k !== 'additionalComments' && required[k];
          return (
            <div key={k} className="grid scroll-mt-48 gap-2" id={`summary-${k}`}>
              <Label htmlFor={`sum-${k}`}>
                {label}
                {req ? (
                  <span className="text-destructive"> *</span>
                ) : (
                  <span className="font-normal text-muted-foreground"> (ไม่บังคับ)</span>
                )}
              </Label>
              <Textarea
                id={`sum-${k}`}
                rows={3}
                value={value[k]}
                disabled={disabled}
                aria-invalid={!!errors[k]}
                onChange={(e) => onChange({ ...value, [k]: e.target.value })}
              />
              {errors[k]?.[0] && <p className="text-sm text-destructive">{errors[k][0]}</p>}
            </div>
          );
        })}
        {scores}
      </CardContent>
    </Card>
  );
}
