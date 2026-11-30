import { describe, expect, it } from "vitest";
import { shouldRaiseNotification } from "./notify";

describe("visible notification", () => {
  it("raises only for a formal alert while the page is visible and permission is granted", () => {
    expect(shouldRaiseNotification({ permission: "granted", visible: true, formal: true })).toBe(true);
    expect(shouldRaiseNotification({ permission: "granted", visible: false, formal: true })).toBe(false);
    expect(shouldRaiseNotification({ permission: "denied", visible: true, formal: true })).toBe(false);
    expect(shouldRaiseNotification({ permission: "default", visible: true, formal: true })).toBe(false);
    expect(shouldRaiseNotification({ permission: "unsupported", visible: true, formal: true })).toBe(false);
    expect(shouldRaiseNotification({ permission: "granted", visible: true, formal: false })).toBe(false);
  });
});
