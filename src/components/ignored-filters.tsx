/** Tells the user which URL parameters were ignored because their values were not valid. */
export function IgnoredFilters({ keys }: { keys: string[] }) {
  if (keys.length === 0) return null;
  return (
    <p
      className="rounded-md bg-muted px-3 py-2 text-sm text-muted-foreground"
      role="status"
      data-testid="ignored-filters"
    >
      ละเว้นตัวกรองที่ไม่ถูกต้อง: {keys.join(', ')}
    </p>
  );
}
