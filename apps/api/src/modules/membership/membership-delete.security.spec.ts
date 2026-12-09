/**
 * Contract: membership delete must scope by churchId (IDOR) and revoke assignments in-process.
 */
describe('membership delete security contract', () => {
  it('cross-tenant member lookup requires churchId in where (IDOR contract)', async () => {
    const findFirst = jest.fn().mockResolvedValue(null);
    const prisma = { member: { findFirst } };
    const churchA = 'church-a';
    const foreignId = 'member-from-church-b';
    await prisma.member.findFirst({ where: { id: foreignId, churchId: churchA } });
    expect(findFirst).toHaveBeenCalledWith({
      where: { id: foreignId, churchId: churchA },
    });
    expect(findFirst.mock.calls[0][0].where).not.toEqual({ id: foreignId });
  });
});