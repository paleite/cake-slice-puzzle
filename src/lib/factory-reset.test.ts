import { afterEach, describe, expect, it, vi } from "vitest";

import { requestFactoryReset } from "./factory-reset";

function browser(confirmed: boolean) {
  const confirm = vi.fn(() => confirmed);
  const alert = vi.fn();
  const replace = vi.fn();
  vi.stubGlobal("window", { confirm, alert, location: { replace } });
  return { confirm, alert, replace };
}

afterEach(() => vi.unstubAllGlobals());

describe("factory reset confirmation", () => {
  it("warns about progress and high scores and never resets or navigates on cancellation", () => {
    const { confirm, alert, replace } = browser(false);
    const reset = vi.fn(() => true);
    expect(requestFactoryReset(reset)).toBe(false);
    expect(confirm).toHaveBeenCalledWith(expect.stringContaining("All current game progress, high scores and saved settings"));
    expect(reset).not.toHaveBeenCalled();
    expect(replace).not.toHaveBeenCalled();
    expect(alert).not.toHaveBeenCalled();
  });

  it("resets only on confirmation and replaces the current URL with the default base", () => {
    const { alert, replace } = browser(true);
    const reset = vi.fn(() => true);
    expect(requestFactoryReset(reset)).toBe(true);
    expect(reset).toHaveBeenCalledTimes(1);
    expect(replace).toHaveBeenCalledExactlyOnceWith(import.meta.env.BASE_URL);
    expect(alert).not.toHaveBeenCalled();
  });

  it("reports failed deletion and stays on the current page", () => {
    const { alert, replace } = browser(true);
    const reset = vi.fn(() => false);
    expect(requestFactoryReset(reset)).toBe(false);
    expect(reset).toHaveBeenCalledTimes(1);
    expect(alert).toHaveBeenCalledWith(expect.stringContaining("could not delete all saved data"));
    expect(replace).not.toHaveBeenCalled();
  });
});
