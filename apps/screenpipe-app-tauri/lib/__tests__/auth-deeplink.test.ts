// screenpipe — AI that knows everything you've seen, said, or heard
// https://screenpipe.com

import { describe, expect, it, vi } from "vitest";
import {
  apiKeyFromAuthDeepLink,
  isSameAccount,
  reviewDeepLinkSignIn,
  type AccountIdentity,
} from "../auth-deeplink";

describe("apiKeyFromAuthDeepLink", () => {
  it("extracts api_key from supported auth routes", () => {
    expect(
      apiKeyFromAuthDeepLink(new URL("screenpipe://auth?api_key=token-123")),
    ).toBe("token-123");
    expect(
      apiKeyFromAuthDeepLink(new URL("screenpipe-enterprise://auth?api_key=token-ent")),
    ).toBe("token-ent");
    expect(
      apiKeyFromAuthDeepLink(new URL("screenpipe://login?api_key=token-legacy")),
    ).toBe("token-legacy");
    expect(
      apiKeyFromAuthDeepLink(
        new URL("screenpipe://subscription-success?api_key=token-sub"),
      ),
    ).toBe("token-sub");
    expect(
      apiKeyFromAuthDeepLink(new URL("screenpipe:///auth?api_key=token-triple-slash")),
    ).toBe("token-triple-slash");
    expect(
      apiKeyFromAuthDeepLink(new URL("SCREENPIPE://AUTH?api_key=token-upper")),
    ).toBe("token-upper");
    expect(
      apiKeyFromAuthDeepLink(new URL("screenpipe://Auth?api_key=token-mixed")),
    ).toBe("token-mixed");
    expect(
      apiKeyFromAuthDeepLink(new URL("screenpipe://auth/?api_key=token-slash")),
    ).toBe("token-slash");
    expect(
      apiKeyFromAuthDeepLink(new URL("screenpipe://auth?api_key=%20token-padded%20")),
    ).toBe("token-padded");
  });

  it("rejects non-auth deep links carrying api_key parameter", () => {
    expect(
      apiKeyFromAuthDeepLink(new URL("screenpipe://timeline?api_key=token-evil")),
    ).toBeNull();
    expect(
      apiKeyFromAuthDeepLink(
        new URL("screenpipe://view?path=/etc/passwd&api_key=token-evil"),
      ),
    ).toBeNull();
    expect(
      apiKeyFromAuthDeepLink(new URL("screenpipe://chat?api_key=token-evil")),
    ).toBeNull();
    expect(
      apiKeyFromAuthDeepLink(new URL("screenpipe://frame/123?api_key=token-evil")),
    ).toBeNull();
    expect(
      apiKeyFromAuthDeepLink(
        new URL("screenpipe://auth/google-calendar?api_key=token-cal"),
      ),
    ).toBeNull();
  });

  it("rejects non-screenpipe schemes or URLs with userinfo/port", () => {
    expect(
      apiKeyFromAuthDeepLink(new URL("https://screenpipe.com/auth?api_key=token-web")),
    ).toBeNull();
    expect(
      apiKeyFromAuthDeepLink(new URL("screenpipe://user:pass@auth?api_key=token-cred")),
    ).toBeNull();
  });
});

describe("isSameAccount", () => {
  it("matches identical IDs regardless of email", () => {
    expect(
      isSameAccount({ id: "user-1", email: "a@x.com" }, { id: "user-1", email: "b@y.com" }),
    ).toBe(true);
  });

  it("matches case-insensitive email when either ID is absent", () => {
    expect(
      isSameAccount({ id: null, email: "User@Example.com" }, { id: "user-2", email: "user@example.com" }),
    ).toBe(true);
  });

  it("returns false when neither ID nor email matches", () => {
    expect(
      isSameAccount({ id: "user-1", email: "a@x.com" }, { id: "user-2", email: "b@x.com" }),
    ).toBe(false);
  });
});

describe("reviewDeepLinkSignIn", () => {
  it("signs in immediately when no user is currently logged in", async () => {
    const review = await reviewDeepLinkSignIn({
      token: "new-token",
      currentUser: null,
      canPrompt: true,
    });
    expect(review).toEqual({ action: "sign-in" });
  });

  it("signs in immediately when token matches the currently logged in user", async () => {
    const review = await reviewDeepLinkSignIn({
      token: "same-token",
      currentUser: { token: "same-token", id: "user-1", email: "user@example.com" },
      canPrompt: true,
    });
    expect(review).toEqual({ action: "sign-in" });
  });

  it("signs in immediately when token belongs to the same account", async () => {
    const lookup = vi.fn(async (): Promise<AccountIdentity> => ({
      id: "user-1",
      email: "user@example.com",
    }));

    const review = await reviewDeepLinkSignIn({
      token: "refreshed-token",
      currentUser: { token: "old-token", id: "user-1", email: "user@example.com" },
      canPrompt: true,
      lookupAccount: lookup,
    });

    expect(review).toEqual({ action: "sign-in" });
  });

  it("requests confirmation when token belongs to a different account in primary window", async () => {
    const lookup = vi.fn(async (): Promise<AccountIdentity> => ({
      id: "user-2",
      email: "other@example.com",
    }));

    const review = await reviewDeepLinkSignIn({
      token: "diff-token",
      currentUser: { token: "curr-token", id: "user-1", email: "curr@example.com" },
      canPrompt: true,
      lookupAccount: lookup,
    });

    expect(review).toEqual({
      action: "confirm-switch",
      token: "diff-token",
      current: { id: "user-1", email: "curr@example.com" },
      incoming: { id: "user-2", email: "other@example.com" },
    });
  });

  it("leaves confirmation to primary window when called from secondary window", async () => {
    const review = await reviewDeepLinkSignIn({
      token: "diff-token",
      currentUser: { token: "curr-token", id: "user-1", email: "curr@example.com" },
      canPrompt: false,
    });

    expect(review).toEqual({ action: "leave-to-primary-window" });
  });

  it("rejects token when account lookup fails or is unverified", async () => {
    const lookupFail = vi.fn(async (): Promise<AccountIdentity | null> => null);

    const review = await reviewDeepLinkSignIn({
      token: "invalid-token",
      currentUser: { token: "curr-token", id: "user-1" },
      canPrompt: true,
      lookupAccount: lookupFail,
    });

    expect(review.action).toBe("unverified");
  });
});
