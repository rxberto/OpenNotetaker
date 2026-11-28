import { describe, expect, it } from "vitest";
import { taskGroup } from "./task-groups";

const now = new Date("2026-11-28T10:00:00Z");
const tz = "Europe/Madrid";

describe("taskGroup", () => {
  it("sorts open tasks by urgency in the user's time zone", () => {
    expect(taskGroup({ status: "open", dueDate: "2026-11-27" }, now, tz)).toBe("overdue");
    expect(taskGroup({ status: "open", dueDate: "2026-11-28" }, now, tz)).toBe("today");
    expect(taskGroup({ status: "open", dueDate: "2026-12-05" }, now, tz)).toBe("week");
    expect(taskGroup({ status: "open", dueDate: "2026-12-06" }, now, tz)).toBe("later");
    expect(taskGroup({ status: "open", dueDate: null }, now, tz)).toBe("noDate");
  });

  it("puts done tasks apart whatever their date", () => {
    expect(taskGroup({ status: "done", dueDate: "2026-11-01" }, now, tz)).toBe("done");
  });

  it("uses the local day, not UTC (23:30 in Madrid is already the next day)", () => {
    const lateUtc = new Date("2026-11-28T23:30:00Z"); // 00:30 on the 29th in Madrid
    expect(taskGroup({ status: "open", dueDate: "2026-11-29" }, lateUtc, tz)).toBe("today");
  });
});
