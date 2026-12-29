import { afterEach, describe, expect, it, vi } from "vitest";

afterEach(() => { vi.restoreAllMocks(); });

describe("active playback clock", () => {
  it("excludes hidden time and resumes from the paused point", async () => {
    let now = 100;
    vi.spyOn(performance, "now").mockImplementation(() => now);
    vi.resetModules();
    const lifecycle = await import("./page-lifecycle");
    expect(lifecycle.activeNow()).toBe(100);

    lifecycle.setPageHidden(true);
    now = 400;
    expect(lifecycle.isPageSuspended()).toBe(true);
    expect(lifecycle.activeNow()).toBe(100);

    lifecycle.setPageHidden(false);
    now = 550;
    expect(lifecycle.isPageSuspended()).toBe(false);
    expect(lifecycle.activeNow()).toBe(250);
  });
});
