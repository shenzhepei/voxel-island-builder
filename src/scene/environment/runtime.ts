import {
  defaultEnvironmentOverride,
  sampleEnvironment,
  type EnvironmentFrame,
  type EnvironmentOverride,
} from "../../game/environment";

type OverrideListener = () => void;

function moveToward(current: number, target: number, maxDelta: number) {
  if (Math.abs(target - current) <= maxDelta) return target;
  return current + Math.sign(target - current) * maxDelta;
}

export class EnvironmentRuntime {
  private frame: EnvironmentFrame = sampleEnvironment(0, "default");
  private override: EnvironmentOverride = { ...defaultEnvironmentOverride };
  private listeners = new Set<OverrideListener>();
  private lastElapsedSeconds: number | null = null;

  update(elapsedSeconds: number, worldSeed: string) {
    const sampled = sampleEnvironment(elapsedSeconds, worldSeed, this.override);
    const previousElapsed = this.lastElapsedSeconds;
    this.lastElapsedSeconds = elapsedSeconds;

    if (previousElapsed === null) {
      this.frame = { ...sampled, snowpack: this.frame.snowpack };
      return this.frame;
    }

    if (elapsedSeconds < previousElapsed) {
      this.frame = sampled;
      return this.frame;
    }

    const deltaSeconds = elapsedSeconds - previousElapsed;
    const isAccumulating = sampled.snowpack > this.frame.snowpack;
    const ratePerSecond = isAccumulating
      ? 1 / 75
      : sampled.rainIntensity > 0.01
        ? 1 / 60
        : 1 / 120;
    this.frame = {
      ...sampled,
      snowpack: moveToward(
        this.frame.snowpack,
        sampled.snowpack,
        deltaSeconds * ratePerSecond,
      ),
    };
    return this.frame;
  }

  getFrame() {
    return this.frame;
  }

  getOverride = () => this.override;

  setOverride(next: EnvironmentOverride) {
    this.override = {
      weather: next.weather,
      windStrength:
        next.windStrength == null
          ? null
          : Math.max(0, Math.min(1, next.windStrength)),
    };
    this.listeners.forEach((listener) => listener());
  }

  subscribeOverride = (listener: OverrideListener) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };
}

export const environmentRuntime = new EnvironmentRuntime();
