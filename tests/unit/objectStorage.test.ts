import path from "node:path";

import { describe, expect, it } from "vitest";

import { resolveStoragePath } from "../../server/objectStorage";

describe("resolveStoragePath", () => {
  it("uses the Railway volume mount when one is attached", () => {
    expect(
      resolveStoragePath(
        {
          RAILWAY_SERVICE_ID: "service-id",
          RAILWAY_VOLUME_MOUNT_PATH: "/app/uploads",
        },
        "/app",
      ),
    ).toBe(path.resolve("/app/uploads"));
  });

  it("allows an explicit upload directory outside Railway", () => {
    expect(
      resolveStoragePath({ UPLOADS_DIR: "D:/custodial-uploads" }, "D:/app"),
    ).toBe(path.resolve("D:/custodial-uploads"));
  });

  it("uses the local uploads directory for development", () => {
    expect(resolveStoragePath({}, "D:/app")).toBe(path.resolve("D:/app/uploads"));
  });

  it("fails closed on Railway when no persistent volume is attached", () => {
    expect(() =>
      resolveStoragePath({ RAILWAY_SERVICE_ID: "service-id" }, "/app"),
    ).toThrow(/persistent upload storage/i);
  });
});
