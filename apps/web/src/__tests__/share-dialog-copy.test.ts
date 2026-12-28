import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const here = path.dirname(fileURLToPath(import.meta.url));
const source = fs.readFileSync(path.join(here, "../components/collab/share-dialog.tsx"), "utf8");

describe("share dialog copy matches the signaling transport", () => {
  it("does not claim there is no server", () => {
    expect(source).not.toMatch(/No server/i);
    expect(source).toContain("WebRTC");
    expect(source).toContain("signaling worker");
    expect(source).toContain("documents");
    expect(source).toContain("end-to-end encrypted");
  });
});
