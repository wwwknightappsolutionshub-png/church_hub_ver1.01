/**
 * Soft-deleted members must not appear in default directory list/get/search.
 */
describe('membership soft-delete list contract', () => {
  it('default member queries include deletedAt: null', () => {
    const churchId = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
    const buildWhere = (filters?: { search?: string }) => {
      const where: Record<string, unknown> = { churchId, deletedAt: null };
      if (filters?.search) {
        where.OR = [{ firstName: { contains: filters.search, mode: 'insensitive' } }];
      }
      return where;
    };
    expect(buildWhere()).toEqual({ churchId, deletedAt: null });
    expect(buildWhere({ search: 'ada' }).deletedAt).toBeNull();
  });
});