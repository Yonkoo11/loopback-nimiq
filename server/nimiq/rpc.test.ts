// @vitest-environment node
import { describe, expect, it } from "vitest";
import { decodeRpcData } from "./rpc";

describe("Nimiq RPC normalization", () => {
  it("decodes hexadecimal recipient data", () =>
    expect(decodeRpcData(Buffer.from("LB1:D:7K4M").toString("hex"))).toBe(
      "LB1:D:7K4M",
    ));
  it("preserves plain recipient data", () =>
    expect(decodeRpcData("LB1:R:7K4M")).toBe("LB1:R:7K4M"));
});
