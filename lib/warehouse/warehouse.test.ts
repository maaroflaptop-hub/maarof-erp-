import { describe, expect, it } from "vitest";
import { allocateFefo, daysToExpiry, expiryStatus, fefoBatches, isLowStock } from "./logic";
import { createWarehouseSeed } from "./seed";

const today = new Date("2026-06-21T00:00:00Z");

describe("warehouse demo rules", () => {
  it("classifies expiry boundaries", () => {
    expect(expiryStatus({ expiryDate: "2026-06-21" }, today)).toBe("expired");
    expect(expiryStatus({ expiryDate: "2026-07-21" }, today)).toBe("critical");
    expect(expiryStatus({ expiryDate: "2026-09-19" }, today)).toBe("near_expiry");
    expect(expiryStatus({ expiryDate: "2026-12-18" }, today)).toBe("watch");
    expect(expiryStatus({ expiryDate: "2026-12-19" }, today)).toBe("normal");
    expect(daysToExpiry("2026-06-20", today)).toBe(-1);
  });

  it("picks approved, unexpired batches using FEFO", () => {
    const state = createWarehouseSeed(today);
    expect(fefoBatches(state, "item-ldl", today).map((batch) => batch.id)).toEqual(["bat-ldl-30", "bat-ldl-90", "bat-ldl-365"]);
    expect(allocateFefo(state, "item-ldl", 8, today)).toEqual([
      { batchId: "bat-ldl-30", quantity: 6, requiresApproval: true },
      { batchId: "bat-ldl-90", quantity: 2, requiresApproval: false },
    ]);
    expect(() => allocateFefo(state, "item-clean", 31, today)).toThrow("Insufficient approved, unexpired stock");
  });

  it("calculates low stock from dispatchable availability", () => {
    const state = createWarehouseSeed(today);
    expect(isLowStock(state, state.items.find((item) => item.id === "item-device")!, today)).toBe(true);
    expect(isLowStock(state, state.items.find((item) => item.id === "item-clean")!, today)).toBe(false);
  });
});

