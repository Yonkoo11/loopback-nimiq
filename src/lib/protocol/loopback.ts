export const LUNAS_PER_NIM = 100_000;

export type LoopbackMemo =
  | { version: "LB1"; kind: "D"; depositId: string }
  | { version: "LB1"; kind: "R"; depositId: string };

const ID_PATTERN = /^[A-Z0-9]{4,20}$/;

export function encodeMemo(memo: LoopbackMemo): string {
  if (!ID_PATTERN.test(memo.depositId))
    throw new Error("Invalid Loopback deposit ID");
  return `${memo.version}:${memo.kind}:${memo.depositId}`;
}

export function parseMemo(value: string): LoopbackMemo | null {
  const match = /^(LB1):(D|R):([A-Z0-9]{4,20})$/.exec(value);
  if (!match) return null;
  return { version: "LB1", kind: match[2] as "D" | "R", depositId: match[3] };
}

export function nimToLunas(nim: number): number {
  if (!Number.isFinite(nim) || nim <= 0)
    throw new Error("NIM amount must be positive");
  return Math.round(nim * LUNAS_PER_NIM);
}
