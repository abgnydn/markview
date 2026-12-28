import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import welcomeDoc from "@/showcase/01-welcome.md?raw";
import { FEATURES } from "@/components/landing/landing-editor";

const here = path.dirname(fileURLToPath(import.meta.url));
const landingSource = readFileSync(path.join(here, "../components/landing/landing-editor.tsx"), "utf8");
const landingFlat = landingSource.replace(/\s+/g, " ");

// Absolute claims that were true only for local-only usage, and contradicted
// the harmonized Privacy Policy (site analytics, signaling worker, share R2).
const BANNED_ABSOLUTES = [
  /never sends a byte/i,
  /zero server/i,
  /no trail/i,
  /no cloud storage/i,
  /no accounts, no telemetry/i,
];

describe("first-run copy matches local-first and explicit network boundaries", () => {
  it("welcome tour names optional network features instead of absolutes", () => {
    for (const re of BANNED_ABSOLUTES) expect(welcomeDoc).not.toMatch(re);
    expect(welcomeDoc).toContain("documents stay in your browser by default");
    expect(welcomeDoc).toContain("optional feature");
    expect(welcomeDoc).toContain("GitHub import");
    expect(welcomeDoc).toContain("live collaboration");
    expect(welcomeDoc).toContain("public share links");
    expect(welcomeDoc).toContain("on-device AI model downloads");
    expect(welcomeDoc).toContain("Cloudflare analytics");
    expect(welcomeDoc).toContain("Privacy Policy");
    expect(welcomeDoc).toContain("signaling worker");
  });

  it("landing copy avoids absolutes across hero and feature cards", () => {
    for (const re of BANNED_ABSOLUTES) expect(landingSource).not.toMatch(re);
    expect(landingFlat).toContain("The website uses cookie-free aggregate analytics");
    expect(landingFlat).toContain("Optional features use the network only when you choose");
    expect(landingFlat).toContain("on-device AI model downloads");

    const collab = FEATURES.find((f) => f.label === "Collab");
    expect(collab).toBeTruthy();
    expect(collab!.body).toContain("WebRTC");
    expect(collab!.body).toContain("peer-to-peer");
    expect(collab!.body).toContain("signaling worker");
    expect(collab!.body).toContain("No account");

    const privacy = FEATURES.find((f) => f.label === "Privacy");
    expect(privacy).toBeTruthy();
    expect(privacy!.body).toContain("Optional features use the network only when you choose");
    expect(privacy!.body).toContain("on-device AI model downloads");
    expect(privacy!.body).toContain("Cloudflare analytics");
  });
});
