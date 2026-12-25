import { afterEach, describe, expect, it, vi } from "vitest";
import { printBadge } from "../../src/index";

const info = { icon: "*", name: "Example", version: "1.2.3", description: "An example.", repo: "example-card" };

describe("console badge", () => {
  afterEach(() => vi.restoreAllMocks());

  const printed = (feedback?: "issues" | "discussions"): string[] => {
    const lines: string[] = [];
    vi.spyOn(console, "groupCollapsed").mockImplementation((text) => void lines.push(text));
    vi.spyOn(console, "log").mockImplementation((text) => void lines.push(text));
    vi.spyOn(console, "groupEnd").mockImplementation(() => undefined);
    printBadge({ ...info, feedback });
    return lines;
  };

  it("prints the name, the version, the description and the links", () => {
    const text = printed().join("\n");
    for (const part of ["Example", "v1.2.3", "An example.", "https://github.com/GizmoGoody/example-card/issues"])
      expect(text).toContain(part);
  });

  it("links to Discussions for a card that takes feedback there", () => {
    const text = printed("discussions").join("\n");
    expect(text).toContain("/discussions");
    expect(text).not.toContain("/issues");
  });
});
