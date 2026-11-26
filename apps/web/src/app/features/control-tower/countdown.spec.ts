import { formatMinutes, remainingShare, urgency } from "./countdown";

describe("countdown", () => {
  it("formats minutes", () => {
    expect(formatMinutes(45)).toBe("45 min");
    expect(formatMinutes(65)).toBe("1 h 05");
    expect(formatMinutes(-10)).toBe("10 min late");
  });
  it("clamps the bar and grades urgency", () => {
    expect(remainingShare(-5)).toBe(0);
    expect(remainingShare(10_000)).toBe(1);
    expect(urgency(30, true)).toBe("urgent");
    expect(urgency(300, false)).toBe("late");
    expect(urgency(120, true)).toBe("ok");
  });
});
