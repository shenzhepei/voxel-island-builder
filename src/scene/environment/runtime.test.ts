import { describe, expect, it } from "vitest";
import { EnvironmentRuntime } from "./runtime";

describe("environment runtime snowpack", () => {
  it("accumulates manual snow gradually instead of appearing at once", () => {
    const runtime = new EnvironmentRuntime();
    runtime.update(0, "world-a");
    runtime.setOverride({ weather: "snow", windStrength: null });

    const firstFrame = runtime.update(0.1, "world-a");
    const tenSeconds = runtime.update(10, "world-a");
    const fullSnow = runtime.update(75, "world-a");

    expect(firstFrame.weather).toBe("snow");
    expect(firstFrame.snowpack).toBeCloseTo(0.1 / 75);
    expect(tenSeconds.snowpack).toBeCloseTo(10 / 75);
    expect(fullSnow.snowpack).toBe(1);
  });

  it("melts more slowly in clear weather than in rain", () => {
    const clearRuntime = new EnvironmentRuntime();
    clearRuntime.update(0, "world-a");
    clearRuntime.setOverride({ weather: "snow", windStrength: null });
    clearRuntime.update(75, "world-a");
    clearRuntime.setOverride({ weather: "clear", windStrength: null });

    const rainRuntime = new EnvironmentRuntime();
    rainRuntime.update(0, "world-a");
    rainRuntime.setOverride({ weather: "snow", windStrength: null });
    rainRuntime.update(75, "world-a");
    rainRuntime.setOverride({ weather: "rain", windStrength: null });

    expect(clearRuntime.update(85, "world-a").snowpack).toBeCloseTo(11 / 12);
    expect(rainRuntime.update(85, "world-a").snowpack).toBeCloseTo(5 / 6);
  });
});
