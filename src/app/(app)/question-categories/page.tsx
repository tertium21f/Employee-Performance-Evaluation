import { prisma } from '@/lib/db';
import { requirePageUser } from '@/modules/auth/session';
import { listCategories } from '@/modules/questions/categories';
import { can } from '@/modules/rbac/policy';
import { CategoriesTable } from './categories-table';

export default async function QuestionCategoriesPage() {
  const ctx = await requirePageUser('question_category.view');
  // categories are few; the whole list is shown so it can be reordered as one
  const { items } = await listCategories(prisma, { pageSize: 100 });
  return (
    <div className="grid gap-4">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Question Categories</h1>
        <p className="text-sm text-muted-foreground">หมวดหมู่ของคำถาม และลำดับการแสดงผลในแบบประเมิน</p>
      </div>
      <CategoriesTable
        items={items}
        canCreate={can(ctx, 'question_category.create')}
        canEdit={can(ctx, 'question_category.edit')}
        canDelete={can(ctx, 'question_category.delete')}
      />
    </div>
  );
}
