import { beforeEach, expect, it, vi } from "vitest";

const render = vi.fn();
const createRoot = vi.fn(() => ({ render }));

vi.mock("react-dom/client", () => ({ default: { createRoot }, createRoot }));
vi.mock("./App", () => ({ default: () => null }));

beforeEach(() => {
  vi.resetModules();
  createRoot.mockClear();
  render.mockClear();
});

it("mounts the application into the root element", async () => {
  const root = {};
  Object.assign(globalThis, {
    document: { getElementById: vi.fn(() => root) },
  });
  await import("./main");
  expect(createRoot).toHaveBeenCalledWith(root);
  expect(render).toHaveBeenCalledOnce();
});
