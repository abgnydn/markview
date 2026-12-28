import { describe, it, expect, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter } from "react-router-dom";

vi.mock("@/lib/analytics", () => ({ useMarketingBeacon: () => {} }));
vi.mock("@/hooks/use-page-title", () => ({ usePageTitle: () => {} }));
vi.mock("@/components/ui/brand-icons", () => ({ Github: () => null }));

import DocsPage from "@/routes/Docs";

describe("Docs getting-started page", () => {
  it("renders key onboarding and privacy-boundary content", () => {
    const html = renderToStaticMarkup(
      <MemoryRouter>
        <DocsPage />
      </MemoryRouter>,
    );

    expect(html).toContain("Getting started with MarkView");
    expect(html).toContain("Open editor");
    expect(html).toContain("GitHub import");
    expect(html).toContain("Mermaid");
    expect(html).toContain("KaTeX");
    expect(html).toContain("local-first");
    expect(html).toContain("public share links");
    expect(html).toContain("No accounts");
    expect(html).toContain("cookie-free aggregate Cloudflare analytics");
    expect(html).toContain("Start from a template");
    expect(html).toContain("Meeting notes");
    expect(html).toContain("RFC");
    expect(html).toContain("open issues");
    expect(html).toContain("good first issue");
  });
});
