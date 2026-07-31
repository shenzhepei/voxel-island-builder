export type WeatherKind = "clear" | "rain" | "snow";

export type EnvironmentOverride = {
  weather: "auto" | WeatherKind;
  windStrength: number | null;
};

export type EnvironmentFrame = {
  weather: WeatherKind;
  weatherBlend: number;
  precipitation: number;
  rainIntensity: number;
  snowIntensity: number;
  wetness: number;
  snowpack: number;
  wind: {
    direction: [number, number];
    strength: number;
    gust: number;
  };
};

export const defaultEnvironmentOverride: EnvironmentOverride = {
  weather: "auto",
  windStrength: null,
};

type WeatherSegment = {
  start: number;
  duration: number;
  transition: number;
  weather: WeatherKind;
};

const clamp01 = (value: number) => Math.max(0, Math.min(1, value));
const smoothstep = (value: number) => {
  const resolved = clamp01(value);
  return resolved * resolved * (3 - 2 * resolved);
};

function hashString(value: string) {
  let hash = 2166136261;
  for (let index = 0; index < value.length; index += 1) {
    hash ^= value.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

function seededUnit(seed: number, index: number, channel: number) {
  let value = seed ^ Math.imul(index + 1, 2246822519);
  value ^= Math.imul(channel + 17, 3266489917);
  value = Math.imul(value ^ (value >>> 15), 2246822519);
  value ^= value >>> 13;
  value = Math.imul(value, 3266489917);
  return ((value ^ (value >>> 16)) >>> 0) / 4294967295;
}

function getWeather(seed: number, index: number): WeatherKind {
  if (index === 0) return "clear";
  const value = seededUnit(seed, index, 0);
  if (value < 0.5) return "clear";
  if (value < 0.8) return "rain";
  return "snow";
}

function getSegments(elapsedSeconds: number, seed: number) {
  const targetTime = Math.max(0, elapsedSeconds);
  const segments: WeatherSegment[] = [];
  let start = 0;
  let index = 0;

  while (segments.length === 0 || start <= targetTime) {
    const duration = 45 + seededUnit(seed, index, 1) * 75;
    segments.push({
      start,
      duration,
      transition: 10 + seededUnit(seed, index, 2) * 10,
      weather: getWeather(seed, index),
    });
    start += duration;
    index += 1;
  }

  return segments;
}

function getWeatherWeight(weather: WeatherKind, target: WeatherKind) {
  return weather === target ? 1 : 0;
}

function getSnowpack(
  segments: readonly WeatherSegment[],
  currentIndex: number,
  elapsedSeconds: number,
) {
  let snowpack = 0;

  for (let index = 0; index <= currentIndex; index += 1) {
    const segment = segments[index];
    const activeDuration =
      index === currentIndex
        ? Math.max(0, elapsedSeconds - segment.start)
        : segment.duration;

    if (segment.weather === "snow") {
      snowpack += activeDuration / 75;
    } else if (segment.weather === "rain") {
      snowpack -= activeDuration / 60;
    } else {
      snowpack -= activeDuration / 120;
    }
    snowpack = clamp01(snowpack);
  }

  return snowpack;
}

export function sampleEnvironment(
  elapsedSeconds: number,
  worldSeed: string,
  override: EnvironmentOverride = defaultEnvironmentOverride,
): EnvironmentFrame {
  const safeElapsed = Math.max(0, elapsedSeconds);
  const seed = hashString(`${worldSeed}:environment-v1`);
  const segments = getSegments(safeElapsed, seed);
  const currentIndex = segments.length - 1;
  const current = segments[currentIndex];
  const previous = segments[Math.max(0, currentIndex - 1)];
  const blend =
    currentIndex === 0
      ? 1
      : smoothstep((safeElapsed - current.start) / current.transition);
  const rainIntensity =
    getWeatherWeight(previous.weather, "rain") * (1 - blend) +
    getWeatherWeight(current.weather, "rain") * blend;
  const snowIntensity =
    getWeatherWeight(previous.weather, "snow") * (1 - blend) +
    getWeatherWeight(current.weather, "snow") * blend;
  const automaticSnowpack = getSnowpack(
    segments,
    currentIndex,
    safeElapsed,
  );
  const weather =
    override.weather === "auto" ? current.weather : override.weather;
  const resolvedRain =
    override.weather === "auto" ? rainIntensity : weather === "rain" ? 1 : 0;
  const resolvedSnow =
    override.weather === "auto" ? snowIntensity : weather === "snow" ? 1 : 0;
  const precipitation = clamp01(resolvedRain + resolvedSnow * 0.82);
  const slowWind =
    0.5 +
    0.5 *
      Math.sin(safeElapsed * 0.071 + seededUnit(seed, 0, 4) * Math.PI * 2);
  const calmWindow = smoothstep(Math.max(0, slowWind - 0.28) / 0.72);
  const gust = clamp01(
    0.5 +
      Math.sin(safeElapsed * 0.43 + seededUnit(seed, 0, 5) * 8) * 0.34 +
      Math.sin(safeElapsed * 0.91 + seededUnit(seed, 0, 6) * 9) * 0.16,
  );
  const automaticWind = clamp01(
    0.015 + calmWindow * 0.48 + precipitation * 0.22 + gust * 0.13,
  );
  const strength = clamp01(override.windStrength ?? automaticWind);
  const directionAngle =
    seededUnit(seed, 0, 7) * Math.PI * 2 +
    Math.sin(safeElapsed * 0.018 + seededUnit(seed, 0, 8) * 5) * 0.48;

  return {
    weather,
    weatherBlend: override.weather === "auto" ? blend : 1,
    precipitation,
    rainIntensity: resolvedRain,
    snowIntensity: resolvedSnow,
    wetness: clamp01(resolvedRain + resolvedSnow * 0.28),
    snowpack:
      override.weather === "snow"
        ? 1
        : override.weather === "clear" || override.weather === "rain"
          ? 0
          : automaticSnowpack,
    wind: {
      direction: [Math.cos(directionAngle), Math.sin(directionAngle)],
      strength,
      gust,
    },
  };
}

export function getWindAt(
  position: Pick<{ x: number; z: number }, "x" | "z">,
  frame: EnvironmentFrame,
) {
  const [directionX, directionZ] = frame.wind.direction;
  const alongWind = position.x * directionX + position.z * directionZ;
  const acrossWind = position.x * -directionZ + position.z * directionX;
  const movingFront =
    0.5 +
    Math.sin(
      alongWind * 0.16 +
        acrossWind * 0.035 -
        frame.wind.gust * Math.PI * 3.5,
    ) *
      0.36 +
    Math.sin(alongWind * 0.051 - acrossWind * 0.083) * 0.14;
  const localGust = clamp01(movingFront);

  return {
    direction: frame.wind.direction,
    gust: localGust,
    strength: clamp01(
      frame.wind.strength * (0.28 + localGust * 0.72),
    ),
  };
}
