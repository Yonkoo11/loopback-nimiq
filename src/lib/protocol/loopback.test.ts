import { describe, expect, it } from "vitest";
import { encodeMemo, nimToLunas, parseMemo } from "./loopback";

describe("Loopback LB1 protocol", () => {
  it("round-trips deposit and refund memos", () => {
    expect(
      parseMemo(encodeMemo({ version: "LB1", kind: "D", depositId: "7K4M" })),
    ).toEqual({ version: "LB1", kind: "D", depositId: "7K4M" });
    expect(
      parseMemo(encodeMemo({ version: "LB1", kind: "R", depositId: "7K4M" })),
    ).toEqual({ version: "LB1", kind: "R", depositId: "7K4M" });
  });

  it("rejects malformed or ambiguous memos", () => {
    expect(parseMemo("LB1:D:lower")).toBeNull();
    expect(parseMemo("LB2:D:7K4M")).toBeNull();
    expect(parseMemo("LB1:R:7K4M:EXTRA")).toBeNull();
    expect(() =>
      encodeMemo({ version: "LB1", kind: "D", depositId: "../BAD" }),
    ).toThrow();
  });

  it("converts NIM into integer Lunas", () => {
    expect(nimToLunas(8)).toBe(800_000);
    expect(nimToLunas(0.001)).toBe(100);
    expect(() => nimToLunas(0)).toThrow();
  });
});
