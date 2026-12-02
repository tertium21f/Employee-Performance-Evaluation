// Test fixture for the route matrix: a record route that forgot its permission and answers 404 from
// its own scope check — the matrix must still flag it (final review I1). Not part of the app.
import { AppError } from '@/lib/errors';
import { withAuth } from '@/lib/route';

export const GET = withAuth<{ id: string }>({}, async () => {
  throw new AppError('NOT_FOUND');
});
