import { requirePageUser } from '@/modules/auth/session';
import { can } from '@/modules/rbac/policy';
import { loadEditorData } from '../editor-data';
import { QuestionEditor } from '../question-editor';

export default async function NewQuestionPage() {
  const ctx = await requirePageUser('question.create');
  return (
    <div className="grid gap-4">
      <h1 className="text-2xl font-semibold tracking-tight">เพิ่มคำถาม</h1>
      <QuestionEditor
        question={null}
        {...await loadEditorData()}
        canEdit={can(ctx, 'question.edit')}
        canCreate
        canDelete={false}
      />
    </div>
  );
}
