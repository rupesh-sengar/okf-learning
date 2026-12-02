import { afterEach, vi } from "vitest";
import { cleanup } from "@testing-library/react";

HTMLElement.prototype.scrollIntoView = () => {};
afterEach(() => {
  cleanup();
  sessionStorage.clear();
  vi.unstubAllGlobals();
});
