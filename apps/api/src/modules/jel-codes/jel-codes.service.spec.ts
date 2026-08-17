import { JelCodesService } from "./jel-codes.service";

describe("JelCodesService", () => {
  const findMany = jest.fn();
  const service = new JelCodesService({ jelCode: { findMany } } as never);

  beforeEach(() => findMany.mockReset());

  it.each([
    [{ q: "C38" }, "C38"],
    [{ q: "classification" }, "classification"],
  ])("searches code or label for %o", async (query, expected) => {
    findMany.mockResolvedValue([]);
    await service.list(query);

    expect(findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          OR: [
            { code: { contains: expected, mode: "insensitive" } },
            { label: { contains: expected, mode: "insensitive" } },
          ],
        }),
      }),
    );
  });

  it("filters by level and normalized parent code and orders by code", async () => {
    findMany.mockResolvedValue([]);
    await service.list({ level: 3, parentCode: " c3 " });

    expect(findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({ level: 3, parentCode: "C3" }),
        orderBy: { code: "asc" },
      }),
    );
  });
});
