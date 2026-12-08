import { describe, expect, test } from "bun:test";

import { aboutLine, newestGeneration, prettyName } from "./about";

describe("about", () => {
  test("reads PRETTY_NAME, quoted or not", () => {
    expect(prettyName('NAME=NixOS\nPRETTY_NAME="NixOS 26.11 (Zokor)"\nID=nixos\n')).toBe("NixOS 26.11 (Zokor)");
    expect(prettyName("PRETTY_NAME=Plain\n")).toBe("Plain");
    expect(prettyName("NAME=NixOS\n")).toBeUndefined();
  });

  test("the newest generation is the largest number, not the last name", () => {
    expect(newestGeneration(["system", "system-98-link", "system-173-link", "system-9-link"])).toBe(173);
    expect(newestGeneration(["per-user"])).toBeUndefined();
  });

  test("leaves out what is unknown", () => {
    expect(aboutLine({ os: "NixOS 26.11 (Zokor)", generation: 173, kernel: "7.2.0" })).toBe(
      "NixOS 26.11 (Zokor) · generation 173 · Linux 7.2.0",
    );
    expect(aboutLine({ kernel: "7.2.0" })).toBe("Linux 7.2.0");
  });
});
