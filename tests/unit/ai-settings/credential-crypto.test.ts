import { afterEach, describe, expect, it } from "vitest";

import { decryptCredential, encryptCredential, maskCredential } from "@/src/modules/ai-settings/credential-crypto";

const originalKey = process.env.AI_CREDENTIALS_ENCRYPTION_KEY;

afterEach(() => {
  if (originalKey === undefined) delete process.env.AI_CREDENTIALS_ENCRYPTION_KEY;
  else process.env.AI_CREDENTIALS_ENCRYPTION_KEY = originalKey;
});

describe("AI credential security", () => {
  it("round-trips a credential without storing plaintext", () => {
    process.env.AI_CREDENTIALS_ENCRYPTION_KEY = "m3-test-key-with-at-least-32-characters";
    const encrypted = encryptCredential("sk-secret-1234");

    expect(encrypted).not.toContain("sk-secret-1234");
    expect(decryptCredential(encrypted)).toBe("sk-secret-1234");
  });

  it("only exposes the credential suffix", () => {
    expect(maskCredential("sk-secret-1234")).toBe("••••1234");
  });

  it("refuses to encrypt without a deployment key", () => {
    delete process.env.AI_CREDENTIALS_ENCRYPTION_KEY;
    expect(() => encryptCredential("sk-secret-1234")).toThrow("AI_CREDENTIALS_ENCRYPTION_KEY");
  });
});
