import { UsersService } from "./users.service";

describe("UsersService", () => {
  it("selects only safe user administration fields", async () => {
    const findMany = jest.fn().mockResolvedValue([]);
    const count = jest.fn().mockResolvedValue(0);
    const service = new UsersService({
      $transaction: jest.fn(async (operations) =>
        Promise.all(operations as Promise<unknown>[]),
      ),
      user: { findMany, count },
    } as never);

    await service.list({ page: 1, pageSize: 20 });

    expect(findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        select: expect.objectContaining({
          id: true,
          email: true,
          fullName: true,
          roles: expect.any(Object),
        }),
      }),
    );
    expect(findMany.mock.calls[0][0].select).not.toHaveProperty("passwordHash");
    expect(findMany.mock.calls[0][0].select).not.toHaveProperty("sessions");
  });
});
