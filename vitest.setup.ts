import "@testing-library/jest-dom/vitest";
import { webcrypto } from "node:crypto";

// Polyfill Web Crypto for jsdom if needed
if (!globalThis.crypto) {
  globalThis.crypto = webcrypto as typeof globalThis.crypto;
}
