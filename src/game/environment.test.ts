import { describe, expect, it } from "vitest";
import {
  getWindAt,
  sampleEnvironment,
  type EnvironmentOverride,
} from "./environment";

const automatic: EnvironmentOverride = {
  weather: "auto",
  windStrength: null,
};

describe("environment", () => {
  it("produces deterministic weather for a seed and time", () => {
    expect(sampleEnvironment(217.35, "world-a", automatic)).toEqual(
      sampleEnvironment(217.35, "world-a", automatic),
    );
    expect(sampleEnvironment(217.35, "world-a", automatic)).not.toEqual(
      sampleEnvironment(217.35, "world-b", automatic),
    );
  });

  it("starts clear and keeps values in normalized ranges", () => {
    expect(sampleEnvironment(0, "world-a", automatic).weather).toBe("clear");

    for (let seconds = 0; seconds < 900; seconds += 7) {
      const frame = sampleEnvironment(seconds, "world-a", automatic);
      expect(frame.weatherBlend).toBeGreaterThanOrEqual(0);
      expect(frame.weatherBlend).toBeLessThanOrEqual(1);
      expect(frame.precipitation).toBeGreaterThanOrEqual(0);
      expect(frame.precipitation).toBeLessThanOrEqual(1);
      expect(frame.snowpack).toBeGreaterThanOrEqual(0);
      expect(frame.snowpack).toBeLessThanOrEqual(1);
      expect(frame.wind.strength).toBeGreaterThanOrEqual(0);
      expect(frame.wind.strength).toBeLessThanOrEqual(1);
    }
  });

  it("applies explicit weather and wind overrides", () => {
    const frame = sampleEnvironment(12, "world-a", {
      weather: "snow",
      windStrength: 0.8,
    });
    expect(frame.weather).toBe("snow");
    expect(frame.snowIntensity).toBe(1);
    expect(frame.rainIntensity).toBe(0);
    expect(frame.snowpack).toBe(1);
    expect(frame.wind.strength).toBeCloseTo(0.8);
  });

  it("changes smoothly across nearby timestamps", () => {
    const left = sampleEnvironment(168.4, "world-a", automatic);
    const right = sampleEnvironment(168.41, "world-a", automatic);
    expect(Math.abs(left.precipitation - right.precipitation)).toBeLessThan(0.02);
    expect(Math.abs(left.wind.strength - right.wind.strength)).toBeLessThan(0.02);
    expect(Math.abs(left.wind.direction[0] - right.wind.direction[0])).toBeLessThan(0.01);
  });

  it("gradually melts accumulated snow during clear weather", () => {
    const timeline = Array.from({ length: 3600 }, (_, seconds) =>
      sampleEnvironment(seconds, "world-a", automatic),
    );
    const clearWithSnow = timeline.findIndex(
      (frame, seconds) =>
        frame.weather === "clear" &&
        frame.snowpack > 0.05 &&
        timeline[seconds + 5]?.weather === "clear",
    );

    expect(clearWithSnow).toBeGreaterThanOrEqual(0);
    expect(timeline[clearWithSnow + 5].snowpack).toBeLessThan(
      timeline[clearWithSnow].snowpack,
    );
  });

  it("keeps the spatial gust field continuous", () => {
    const frame = sampleEnvironment(240, "world-a", automatic);
    const left = getWindAt({ x: 30, z: 12 }, frame);
    const right = getWindAt({ x: 30.1, z: 12 }, frame);
    expect(Math.abs(left.strength - right.strength)).toBeLessThan(0.03);
    expect(left.direction).toEqual(frame.wind.direction);
  });
});
