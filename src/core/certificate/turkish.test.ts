import { describe, expect, it } from "vitest";

import { turkishDativeSuffix } from "./turkish";

describe("turkishDativeSuffix", () => {
  it.each([
    ["Ayşegül Şükriye Çağlayanoğlu", "’na"],
    ["Ali Karaosmanoğlu", "’na"],
    ["Ali Yüce", "’ye"],
    ["Deniz Güler", "’e"],
    ["Burak Kaya", "’ya"],
    ["Emre Doğan", "’a"],
    ["Elif Işık", "’a"],
    ["Ahmet ÖZTÜRK", "’e"],
    ["Can Ünlü", "’ye"],
    ["Deniz Aydın", "’a"],
  ])("%s -> %s", (name, suffix) => {
    expect(turkishDativeSuffix(name)).toBe(suffix);
  });

  it("returns empty for empty input", () => {
    expect(turkishDativeSuffix("   ")).toBe("");
  });
});
