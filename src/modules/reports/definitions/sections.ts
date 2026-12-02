import { fmtScore, scoreStats, scoredFacts } from '../aggregate';
import type { ReportDefinition } from '../registry';
import type { FactSection } from '../types';

export const sectionsReport: ReportDefinition = {
  type: 'sections',
  build: ({ facts, filters, precision }) => {
    const groups = new Map<
      string,
      { template: string; versionNo: number; section: FactSection; values: string[] }
    >();
    for (const f of scoredFacts(facts, filters.approvedOnly)) {
      for (const s of f.sections) {
        const key = `${f.templateVersionId}:${s.sectionId}`;
        const g =
          groups.get(key) ??
          groups
            .set(key, {
              template: f.templateName,
              versionNo: f.templateVersionNo,
              section: s,
              values: [],
            })
            .get(key)!;
        if (s.rawScore !== null) g.values.push(s.rawScore);
      }
    }
    const ordered = [...groups.entries()].sort(
      ([, a], [, b]) =>
        a.template.localeCompare(b.template, 'th') ||
        a.versionNo - b.versionNo ||
        a.section.sortOrder - b.section.sortOrder,
    );
    return {
      columns: [
        { key: 'template', header: 'แบบประเมิน', type: 'text' },
        { key: 'section', header: 'Section', type: 'text' },
        { key: 'weight', header: 'น้ำหนัก (%)', type: 'number' },
        { key: 'count', header: 'จำนวน', type: 'number' },
        { key: 'average', header: 'เฉลี่ย', type: 'score' },
        { key: 'min', header: 'ต่ำสุด', type: 'score' },
        { key: 'max', header: 'สูงสุด', type: 'score' },
      ],
      rows: ordered.map(([id, g]) => {
        const s = scoreStats(g.values, precision);
        return {
          id,
          template: `${g.template} v${g.versionNo}`,
          section: g.section.title,
          weight: fmtScore(g.section.weight, precision),
          count: s.count,
          average: s.average,
          min: s.min,
          max: s.max,
        };
      }),
    };
  },
};
