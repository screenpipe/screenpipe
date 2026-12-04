// screenpipe — AI that knows everything you've seen, said, or heard
// https://screenpipe.com

import { tauriFetchWithDeadline } from "@/lib/http/tauri-fetch";
import { screenpipeWebUrl } from "@/lib/web-url";

/**
 * The deep-link routes that sign an account in:
 *
 *   screenpipe://auth?api_key=…                  website login callback
 *   screenpipe://login?api_key=…                 legacy login callback
 *   screenpipe://subscription-success?api_key=…  purchase return
 *
 * The enterprise build serves the same routes under `screenpipe-enterprise://`
 * and still accepts the consumer callback. No other deep link is a sign-in,
 * whatever its query carries.
 */
const SIGN_IN_ROUTES = new Set(["auth", "login", "subscription-success"]);

const ACCOUNT_LOOKUP_TIMEOUT_MS = 10_000;

/**
 * The sign-in token of a deep link, or null when the link is not a sign-in.
 *
 * A route arrives in two shapes, `screenpipe://auth` and `screenpipe:///auth`.
 * A route with a sub-path (`screenpipe://auth/google-calendar`) is a
 * different callback and never signs anybody in.
 */
export function apiKeyFromAuthDeepLink(url: URL): string | null {
  const protocol = url.protocol.toLowerCase();
  const isScreenpipeScheme =
    protocol === "screenpipe:" || protocol === "screenpipe-enterprise:";
  if (!isScreenpipeScheme || url.username || url.password || url.port) {
    return null;
  }

  const routeParts = url.host
    ? [url.host, ...url.pathname.split("/")]
    : url.pathname.split("/");
  const [route, ...subPath] = routeParts.filter(Boolean);
  if (!route || subPath.length > 0 || !SIGN_IN_ROUTES.has(route.toLowerCase())) {
    return null;
  }

  const apiKey = url.searchParams.get("api_key")?.trim();
  return apiKey || null;
}

/** What identifies an account: enough to name it and to compare two. */
export interface AccountIdentity {
  id?: string | null;
  email?: string | null;
}

function text(value: string | null | undefined): string | null {
  return value?.trim() || null;
}

/** The email, which is what a person recognises, else the user id. */
export function accountLabel(account: AccountIdentity): string | null {
  return text(account.email) ?? text(account.id);
}

/**
 * True when both sides are the same account: the same user id, or the same
 * email when either side has no id. With nothing to compare the answer is
 * false, so the caller asks rather than assumes.
 */
export function isSameAccount(a: AccountIdentity, b: AccountIdentity): boolean {
  const idA = text(a.id);
  const idB = text(b.id);
  if (idA && idB) return idA === idB;

  const emailA = text(a.email)?.toLowerCase();
  const emailB = text(b.email)?.toLowerCase();
  return !!emailA && emailA === emailB;
}

/**
 * Which account a sign-in token belongs to, without signing it in.
 *
 * This is the `/api/user` request `loadUser` makes minus everything that
 * changes state: no `device_id` or `claim_device` (device tracking and
 * eviction) and no Stripe `verify`. It also goes through the native HTTP
 * client rather than `window.fetch`, so a rejected token cannot trip the
 * global 401 interceptor and sign out the account that is signed in now.
 *
 * Resolves null when the server accepts the request but names no account.
 */
export async function lookupAccount(
  token: string,
): Promise<AccountIdentity | null> {
  const response = await tauriFetchWithDeadline(
    screenpipeWebUrl("/api/user", "https://screenpipe.com"),
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ token, prefer_workspace: true }),
    },
    { timeoutMs: ACCOUNT_LOOKUP_TIMEOUT_MS },
  );

  if (!response.ok) {
    throw new Error(
      `failed to verify token: ${response.status} ${response.statusText}`,
    );
  }

  const data = await response.json();
  const user = data?.user;
  if (data?.success === false || !user || typeof user !== "object") return null;

  const identity = { id: text(user.id), email: text(user.email) };
  // A confirmation has to name the account it offers.
  return accountLabel(identity) ? identity : null;
}

export interface SignedInAccount extends AccountIdentity {
  token?: string | null;
}

export type SignInReview =
  | { action: "sign-in" }
  | {
      action: "confirm-switch";
      token: string;
      current: AccountIdentity;
      incoming: AccountIdentity;
    }
  | { action: "leave-to-primary-window" }
  | { action: "unverified"; reason: string };

/** An account switch waiting on the user's answer. */
export type AccountSwitchRequest = Extract<
  SignInReview,
  { action: "confirm-switch" }
>;

/**
 * Decide what a token arriving through a sign-in deep link should do.
 *
 * Nobody signed in is the ordinary website login callback, and the token
 * already signed in is a refresh: both sign in without asking. Any other
 * token is looked up first, because `loadUser` would otherwise hand a second
 * account's token to the app while the first one stays signed in. The same
 * account signs in; a different one needs an explicit confirmation, and a
 * token the server will not name changes nothing.
 */
export async function reviewDeepLinkSignIn(input: {
  token: string;
  /** The account signed in right now, if any. */
  currentUser: SignedInAccount | null | undefined;
  /** Whether this window may ask the user. Only the primary window may. */
  canPrompt: boolean;
  lookupAccount?: typeof lookupAccount;
}): Promise<SignInReview> {
  const current = input.currentUser;
  if (!current?.token || current.token === input.token) {
    return { action: "sign-in" };
  }
  if (!input.canPrompt) return { action: "leave-to-primary-window" };

  let incoming: AccountIdentity | null;
  try {
    incoming = await (input.lookupAccount ?? lookupAccount)(input.token);
  } catch (error) {
    return {
      action: "unverified",
      reason: error instanceof Error ? error.message : String(error),
    };
  }
  if (!incoming) {
    return {
      action: "unverified",
      reason: "account session was rejected by the server",
    };
  }
  if (isSameAccount(current, incoming)) return { action: "sign-in" };

  return {
    action: "confirm-switch",
    token: input.token,
    current: { id: current.id ?? null, email: current.email ?? null },
    incoming,
  };
}
