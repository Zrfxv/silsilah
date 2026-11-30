import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: () => undefined, push: () => undefined }) }));

import { AddRelationForm } from "@/components/chart/AddRelationForm";

const anchor: any = { id: "a1", name: "Budi", gender: "L" };
const render = (canSetEmail?: boolean) =>
  renderToStaticMarkup(createElement(AddRelationForm, { anchor, kind: "child", back: () => undefined, close: () => undefined, canSetEmail }));

describe("AddRelationForm email input", () => {
  it("is shown when canSetEmail is true", () => {
    const html = render(true);
    expect(html).toContain('type="email"');
    expect(html).toContain("Pemilik akan menerima email untuk mengatur kata sandi");
  });
  it("is hidden by default and when canSetEmail is false", () => {
    expect(render()).not.toContain('type="email"');
    expect(render(false)).not.toContain('type="email"');
  });
});
