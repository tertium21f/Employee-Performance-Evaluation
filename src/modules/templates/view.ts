import { publishIssues, type PublishIssue } from './publish';
import type { VersionDetail } from './versions';

/** API shape of a version: publish issues are only meaningful while it is a draft. */
export function withIssues(v: VersionDetail): VersionDetail & { issues: PublishIssue[] } {
  return { ...v, issues: v.status === 'DRAFT' ? publishIssues(v) : [] };
}
