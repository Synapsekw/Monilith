import { beforeEach, describe, expect, it, vi } from "vitest";

const {
  getUser,
  updateUser,
  updateUserById,
  refreshSession,
  signUp,
  signInWithPassword,
  resetPasswordForEmail,
  checkRateLimit,
  redirect,
  serverEnv,
  headerMap,
  authSignOut,
  cookieDelete,
  readAccountApproval,
  oauthTokensDeleteEq,
} = vi.hoisted(() => ({
  oauthTokensDeleteEq: vi.fn().mockResolvedValue({ error: null }),
  readAccountApproval: vi.fn(),
  authSignOut: vi.fn(),
  cookieDelete: vi.fn(),
  getUser: vi.fn(),
  updateUser: vi.fn(),
  updateUserById: vi.fn(),
  refreshSession: vi.fn(),
  signUp: vi.fn(),
  signInWithPassword: vi.fn(),
  resetPasswordForEmail: vi.fn(),
  checkRateLimit: vi.fn(),
  // Real next/navigation redirect() throws to halt execution — mirror that.
  redirect: vi.fn((url: string) => {
    throw new Error(`REDIRECT:${url}`);
  }),
  serverEnv: { value: {} as Record<string, unknown> },
  headerMap: new Map<string, string>(),
}));

vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({
    auth: {
      getUser,
      updateUser,
      refreshSession,
      signUp,
      signInWithPassword,
      resetPasswordForEmail,
      signOut: authSignOut,
    },
  }),
}));
vi.mock("@/lib/supabase/service", () => ({
  createServiceClient: () => ({
    auth: { admin: { updateUserById } },
    from: (table: string) => ({
      delete: () => ({
        eq: (col: string, val: string) => oauthTokensDeleteEq(table, col, val),
      }),
    }),
  }),
}));
vi.mock("@/lib/env.server", () => ({
  getServerEnv: () => serverEnv.value,
}));
vi.mock("@/lib/rate-limit/auth-rate-limit", () => ({
  checkRateLimit: (...a: unknown[]) => checkRateLimit(...a),
  throttleResult: () => ({
    error: "Too many attempts. Please try again in about 1 minute.",
  }),
}));
vi.mock("@/lib/auth/approval", () => ({
  PENDING_APPROVAL_PATH: "/pending-approval",
  readAccountApproval: (...a: unknown[]) => readAccountApproval(...a),
}));
vi.mock("next/navigation", () => ({
  redirect: (url: string) => redirect(url),
}));
vi.mock("next/headers", () => ({
  headers: async () => headerMap,
  cookies: async () => ({ delete: cookieDelete }),
}));

import {
  changeOwnPassword,
  requestPasswordReset,
  signIn as signInAction,
  signOut as signOutAction,
  signOutEverywhere,
  signUp as signUpAction,
} from "./actions";

beforeEach(() => {
  getUser.mockReset().mockResolvedValue({
    data: { user: { id: "u1", app_metadata: { y: 2 } } },
  });
  updateUser.mockReset().mockResolvedValue({ error: null });
  updateUserById.mockReset().mockResolvedValue({ error: null });
  refreshSession.mockReset().mockResolvedValue({ error: null });
  signUp
    .mockReset()
    .mockResolvedValue({ data: { session: null }, error: null });
  signInWithPassword
    .mockReset()
    .mockResolvedValue({ data: { session: null }, error: null });
  resetPasswordForEmail.mockReset().mockResolvedValue({ error: null });
  checkRateLimit.mockReset().mockResolvedValue({ allowed: true });
  redirect.mockClear();
  authSignOut.mockReset().mockResolvedValue({ error: null });
  oauthTokensDeleteEq.mockReset().mockResolvedValue({ error: null });
  cookieDelete.mockReset();
  readAccountApproval.mockReset().mockResolvedValue("approved");
  serverEnv.value = {};
  headerMap.clear();
});

const fd = (password: string, confirmPassword: string = password) => {
  const f = new FormData();
  f.set("password", password);
  f.set("confirmPassword", confirmPassword);
  return f;
};

const signupFd = () => {
  const f = new FormData();
  f.set("email", "new@example.com");
  f.set("password", "longenough1");
  f.set("orgName", "Acme");
  return f;
};

describe("changeOwnPassword", () => {
  it("refreshes claims after clearing the temporary-password flag to avoid a redirect loop", async () => {
    getUser.mockResolvedValue({
      data: {
        user: { id: "u1", app_metadata: { must_change_password: true } },
      },
    });
    await expect(changeOwnPassword({}, fd("new password"))).rejects.toThrow(
      "REDIRECT:/",
    );
    expect(refreshSession).toHaveBeenCalledTimes(1);
    expect(updateUserById.mock.invocationCallOrder[0]).toBeLessThan(
      refreshSession.mock.invocationCallOrder[0],
    );
  });
  it("reports a failed flag clear even though the password has changed", async () => {
    getUser.mockResolvedValue({
      data: {
        user: { id: "u1", app_metadata: { must_change_password: true } },
      },
    });
    updateUserById.mockResolvedValue({
      error: { message: "internal details" },
    });
    const result = await changeOwnPassword({}, fd("new password"));
    expect(result.error).toMatch(/password was changed/i);
    expect(oauthTokensDeleteEq).toHaveBeenCalled();
    expect(redirect).not.toHaveBeenCalled();
  });
  it("returns the user to login if the session cannot be refreshed after password change", async () => {
    getUser.mockResolvedValue({
      data: {
        user: { id: "u1", app_metadata: { must_change_password: true } },
      },
    });
    refreshSession.mockResolvedValue({ error: { message: "failed" } });
    await expect(changeOwnPassword({}, fd("new password"))).rejects.toThrow(
      "REDIRECT:/login",
    );
    expect(authSignOut).toHaveBeenCalledWith({ scope: "local" });
  });
  it("rejects a too-short password", async () => {
    const r = await changeOwnPassword({}, fd("short"));
    expect(r.error).toBeTruthy();
    expect(updateUser).not.toHaveBeenCalled();
  });
  it("rejects when the confirmation does not match", async () => {
    const r = await changeOwnPassword({}, fd("longenough1", "different123"));
    expect(r.error).toBeTruthy();
    expect(updateUser).not.toHaveBeenCalled();
  });
  it("updates the password, clears the flag, and redirects home", async () => {
    await expect(changeOwnPassword({}, fd("longenough1"))).rejects.toThrow(
      "REDIRECT:/",
    );
    expect(updateUser).toHaveBeenCalledWith({ password: "longenough1" });
    expect(updateUserById).toHaveBeenCalledWith("u1", {
      app_metadata: { y: 2, must_change_password: false },
    });
  });
  it("sends an account that is not approved yet (an invitee) to the waiting screen", async () => {
    readAccountApproval.mockResolvedValue("pending");
    await expect(changeOwnPassword({}, fd("longenough1"))).rejects.toThrow(
      "REDIRECT:/pending-approval",
    );
    expect(readAccountApproval).toHaveBeenCalledWith("u1");
    expect(updateUser).toHaveBeenCalledWith({ password: "longenough1" });
  });
  it("still goes home when the approval read fails (the gate there decides)", async () => {
    readAccountApproval.mockRejectedValue(new Error("db down"));
    await expect(changeOwnPassword({}, fd("longenough1"))).rejects.toThrow(
      "REDIRECT:/",
    );
  });
});

// A connected MCP app holds its own long-lived credential and can re-mint its
// Supabase session, so a new password alone would not lock it out.
describe("changeOwnPassword — connected apps", () => {
  it("allows a forced user to reach Settings for recovery if app disconnection fails", async () => {
    getUser.mockResolvedValue({
      data: {
        user: { id: "u1", app_metadata: { must_change_password: true } },
      },
    });
    oauthTokensDeleteEq.mockResolvedValue({ error: { message: "timeout" } });
    const result = await changeOwnPassword({}, fd("new password"));
    expect(result.error).toMatch(/connected apps/i);
    expect(refreshSession).toHaveBeenCalledTimes(1);
  });

  it("disconnects the user's connected apps once the password is changed", async () => {
    await expect(changeOwnPassword({}, fd("longenough1"))).rejects.toThrow(
      "REDIRECT:/",
    );
    expect(oauthTokensDeleteEq).toHaveBeenCalledWith(
      "oauth_tokens",
      "user_id",
      "u1",
    );
    expect(updateUser.mock.invocationCallOrder[0]).toBeLessThan(
      oauthTokensDeleteEq.mock.invocationCallOrder[0],
    );
  });

  it("leaves connected apps alone when the password was not changed", async () => {
    updateUser.mockResolvedValue({ error: { message: "same password" } });
    const r = await changeOwnPassword({}, fd("longenough1"));
    expect(r.error).toBe("same password");
    expect(oauthTokensDeleteEq).not.toHaveBeenCalled();

    await changeOwnPassword({}, fd("short"));
    expect(oauthTokensDeleteEq).not.toHaveBeenCalled();
  });

  it("says so, instead of reporting success, when the apps could not be disconnected", async () => {
    oauthTokensDeleteEq.mockResolvedValue({ error: { message: "timeout" } });

    const r = await changeOwnPassword({}, fd("longenough1"));

    expect(r.error).toMatch(/password was changed/i);
    expect(r.error).toMatch(/connected apps/i);
    expect(r.error).not.toContain("timeout");
    expect(redirect).not.toHaveBeenCalled();
    // The forced-change flag is still cleared: the password IS changed, and the
    // user must be able to reach Settings to finish the job.
    expect(updateUserById).toHaveBeenCalledWith("u1", {
      app_metadata: { y: 2, must_change_password: false },
    });
  });
});

describe("signUp — email enumeration hardening", () => {
  it("records an email limit without exposing provider details or account existence", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    signUp.mockResolvedValue({
      data: { session: null },
      error: {
        code: "over_email_send_rate_limit",
        message: "new@example.com",
        status: 429,
      },
    });
    try {
      expect(await signUpAction({}, signupFd())).toEqual({
        success: "check-email",
      });
      expect(warn).toHaveBeenCalledWith("[signUp] auth request failed", {
        code: "over_email_send_rate_limit",
        status: 429,
      });
    } finally {
      warn.mockRestore();
    }
  });
  it("does NOT confirm existence on 'User already registered'", async () => {
    signUp.mockResolvedValue({
      data: { session: null },
      error: {
        code: "user_already_exists",
        message: "User already registered",
      },
    });
    const res = await signUpAction({}, signupFd());
    // Indistinguishable from a fresh signup — no error revealing the account.
    expect(res).toEqual({ success: "check-email" });
    expect(res.error).toBeUndefined();
  });

  it("still surfaces an actionable weak-password error", async () => {
    signUp.mockResolvedValue({
      data: { session: null },
      error: { code: "weak_password", message: "Password is too weak" },
    });
    const res = await signUpAction({}, signupFd());
    expect(res).toEqual({ error: "Password is too weak" });
  });

  it("returns check-email on a clean signup awaiting confirmation", async () => {
    const res = await signUpAction({}, signupFd());
    expect(res).toEqual({ success: "check-email" });
  });
});

const resetFd = (email: string) => {
  const f = new FormData();
  f.set("email", email);
  return f;
};

describe("requestPasswordReset", () => {
  it("rejects an invalid email without calling Supabase", async () => {
    const res = await requestPasswordReset({}, resetFd("not-an-email"));
    expect(res.error).toBeTruthy();
    expect(resetPasswordForEmail).not.toHaveBeenCalled();
  });

  it("sends the reset email with a redirectTo landing on change-password", async () => {
    serverEnv.value = { APP_BASE_URL: "https://app.example.com" };
    const res = await requestPasswordReset({}, resetFd("user@example.com"));
    expect(res).toEqual({ success: "reset-email-sent" });
    expect(resetPasswordForEmail).toHaveBeenCalledWith("user@example.com", {
      redirectTo:
        "https://app.example.com/auth/callback?next=%2Fchange-password%3Frecovery%3D1",
    });
  });

  it("prefers APP_BASE_URL over poisoned request headers", async () => {
    serverEnv.value = { APP_BASE_URL: "https://app.example.com" };
    headerMap.set("origin", "https://evil.example");
    headerMap.set("host", "evil.example");
    await requestPasswordReset({}, resetFd("user@example.com"));
    expect(resetPasswordForEmail).toHaveBeenCalledWith(
      "user@example.com",
      expect.objectContaining({
        redirectTo:
          "https://app.example.com/auth/callback?next=%2Fchange-password%3Frecovery%3D1",
      }),
    );
  });

  it("falls back to request headers when APP_BASE_URL is unset", async () => {
    serverEnv.value = {};
    headerMap.set("origin", "http://localhost:3000");
    await requestPasswordReset({}, resetFd("user@example.com"));
    expect(resetPasswordForEmail).toHaveBeenCalledWith(
      "user@example.com",
      expect.objectContaining({
        redirectTo:
          "http://localhost:3000/auth/callback?next=%2Fchange-password%3Frecovery%3D1",
      }),
    );
  });

  it("does NOT reveal whether the account exists on a Supabase error (anti-enumeration)", async () => {
    resetPasswordForEmail.mockResolvedValue({
      error: { code: "user_not_found", message: "User not found" },
    });
    const res = await requestPasswordReset({}, resetFd("nobody@example.com"));
    // Indistinguishable from the account-exists outcome.
    expect(res).toEqual({ success: "reset-email-sent" });
    expect(res.error).toBeUndefined();
  });

  it("does NOT reveal rate-limit errors either", async () => {
    resetPasswordForEmail.mockResolvedValue({
      error: {
        code: "over_email_send_rate_limit",
        message: "Email rate limit exceeded",
      },
    });
    const res = await requestPasswordReset({}, resetFd("user@example.com"));
    expect(res).toEqual({ success: "reset-email-sent" });
  });
});

describe("signUp — emailRedirectTo host trust", () => {
  it("prefers APP_BASE_URL over request headers (ignores a poisoned Origin)", async () => {
    serverEnv.value = { APP_BASE_URL: "https://app.example.com" };
    headerMap.set("origin", "https://evil.example");
    headerMap.set("host", "evil.example");
    await signUpAction({}, signupFd());
    expect(signUp).toHaveBeenCalledWith(
      expect.objectContaining({
        options: expect.objectContaining({
          emailRedirectTo: "https://app.example.com/auth/callback",
        }),
      }),
    );
  });

  it("falls back to request headers when APP_BASE_URL is unset", async () => {
    serverEnv.value = {};
    headerMap.set("origin", "http://localhost:3000");
    await signUpAction({}, signupFd());
    expect(signUp).toHaveBeenCalledWith(
      expect.objectContaining({
        options: expect.objectContaining({
          emailRedirectTo: "http://localhost:3000/auth/callback",
        }),
      }),
    );
  });
});

const loginFd = (email = "u@example.com", password = "pw") => {
  const f = new FormData();
  f.set("email", email);
  f.set("password", password);
  return f;
};

describe("rate limiting — throttle short-circuits before Supabase", () => {
  it("signIn returns the throttle error and never calls Supabase", async () => {
    checkRateLimit.mockResolvedValue({ allowed: false, retryAfterSeconds: 90 });
    const res = await signInAction({}, loginFd());
    expect(res.error).toMatch(/too many attempts/i);
    expect(signInWithPassword).not.toHaveBeenCalled();
  });

  it("signUp returns the throttle error and never calls Supabase", async () => {
    checkRateLimit.mockResolvedValue({ allowed: false, retryAfterSeconds: 90 });
    const res = await signUpAction({}, signupFd());
    expect(res.error).toMatch(/too many attempts/i);
    expect(signUp).not.toHaveBeenCalled();
  });

  it("requestPasswordReset throttle error is identical for existent & nonexistent emails (anti-enumeration)", async () => {
    checkRateLimit.mockResolvedValue({ allowed: false, retryAfterSeconds: 90 });
    const a = await requestPasswordReset({}, resetFd("real@example.com"));
    const b = await requestPasswordReset({}, resetFd("nobody@example.com"));
    expect(a).toEqual(b);
    expect(a.error).toMatch(/too many attempts/i);
    expect(resetPasswordForEmail).not.toHaveBeenCalled();
  });

  it("changeOwnPassword returns the throttle error and never updates", async () => {
    checkRateLimit.mockResolvedValue({ allowed: false, retryAfterSeconds: 90 });
    const res = await changeOwnPassword({}, fd("longenough1"));
    expect(res.error).toMatch(/too many attempts/i);
    expect(updateUser).not.toHaveBeenCalled();
  });
});

describe("rate limiting — allowed path preserves existing contracts", () => {
  it("signUp still returns check-email when allowed (duplicate == fresh)", async () => {
    signUp.mockResolvedValue({
      data: { session: null },
      error: {
        code: "user_already_exists",
        message: "User already registered",
      },
    });
    const res = await signUpAction({}, signupFd());
    expect(res).toEqual({ success: "check-email" });
  });

  it("requestPasswordReset still returns reset-email-sent when allowed", async () => {
    const res = await requestPasswordReset({}, resetFd("user@example.com"));
    expect(res).toEqual({ success: "reset-email-sent" });
  });
});

const LF = "\n";

const loginFdWithNext = (next: string) => {
  const f = loginFd();
  f.set("next", next);
  return f;
};

describe("signIn — next handling", () => {
  it("redirects to a safe next", async () => {
    await expect(
      signInAction({}, loginFdWithNext("/boards/b1")),
    ).rejects.toThrow("REDIRECT:/boards/b1");
  });

  it("resumes an OAuth authorize request with its query string", async () => {
    const target = "/api/oauth/authorize?client_id=a&state=b";
    await expect(signInAction({}, loginFdWithNext(target))).rejects.toThrow(
      `REDIRECT:${target}`,
    );
  });

  it("redirects to / when there is no next (unchanged contract)", async () => {
    await expect(signInAction({}, loginFd())).rejects.toThrow("REDIRECT:/");
  });

  it.each([
    ["absolute URL", "https://evil.com"],
    ["protocol-relative", "//evil.com"],
    ["backslash trick", "/\\evil.com"],
    ["control character", "/" + LF + "/evil.com"],
    ["login loop", "/login"],
  ])("refuses a forged next (%s) and falls back to /", async (_label, next) => {
    // The field is client-controlled — the page-level sanitize cannot protect
    // this call path.
    await expect(signInAction({}, loginFdWithNext(next))).rejects.toThrow(
      "REDIRECT:/",
    );
  });

  it("does not redirect at all when the credentials are wrong", async () => {
    signInWithPassword.mockResolvedValue({
      data: { session: null },
      error: { message: "Invalid login credentials" },
    });

    const res = await signInAction({}, loginFdWithNext("/boards/b1"));

    expect(res.error).toBe("Invalid login credentials");
    expect(redirect).not.toHaveBeenCalled();
  });
});

describe("signIn / signUp — account approval", () => {
  it("sends a temporary password straight to the change form before resolving approval or next", async () => {
    signInWithPassword.mockResolvedValue({
      data: {
        user: { id: "u1", app_metadata: { must_change_password: true } },
      },
      error: null,
    });
    await expect(signInAction({}, loginFdWithNext("/"))).rejects.toThrow(
      "REDIRECT:/change-password",
    );
    expect(readAccountApproval).not.toHaveBeenCalled();
  });

  const signedIn = () =>
    signInWithPassword.mockResolvedValue({
      data: { user: { id: "u1" }, session: { access_token: "t" } },
      error: null,
    });

  it.each(["pending", "rejected"] as const)(
    "signIn sends a %s account straight to the waiting screen",
    async (status) => {
      signedIn();
      readAccountApproval.mockResolvedValue(status);
      await expect(
        signInAction({}, loginFdWithNext("/boards/b1")),
      ).rejects.toThrow("REDIRECT:/pending-approval");
      expect(readAccountApproval).toHaveBeenCalledWith("u1");
    },
  );

  it("signIn keeps the normal next for an approved account", async () => {
    signedIn();
    await expect(
      signInAction({}, loginFdWithNext("/boards/b1")),
    ).rejects.toThrow("REDIRECT:/boards/b1");
  });

  it("signIn is not blocked by a failed status read", async () => {
    signedIn();
    readAccountApproval.mockRejectedValue(new Error("db down"));
    await expect(
      signInAction({}, loginFdWithNext("/boards/b1")),
    ).rejects.toThrow("REDIRECT:/boards/b1");
  });

  it("signIn does not read the status when the credentials are wrong", async () => {
    signInWithPassword.mockResolvedValue({
      data: { user: null, session: null },
      error: { message: "Invalid login credentials" },
    });
    await signInAction({}, loginFdWithNext("/boards/b1"));
    expect(readAccountApproval).not.toHaveBeenCalled();
  });

  it("signUp with an immediate session sends a pending account to the waiting screen", async () => {
    signUp.mockResolvedValue({
      data: { user: { id: "u2" }, session: { access_token: "t" } },
      error: null,
    });
    readAccountApproval.mockResolvedValue("pending");
    const f = signupFd();
    f.set("next", "/boards/b1");
    await expect(signUpAction({}, f)).rejects.toThrow(
      "REDIRECT:/pending-approval",
    );
    expect(readAccountApproval).toHaveBeenCalledWith("u2");
  });

  it("signUp with an immediate session is not blocked by a failed read", async () => {
    signUp.mockResolvedValue({
      data: { user: { id: "u2" }, session: { access_token: "t" } },
      error: null,
    });
    readAccountApproval.mockRejectedValue(new Error("db down"));
    const f = signupFd();
    f.set("next", "/boards/b1");
    await expect(signUpAction({}, f)).rejects.toThrow("REDIRECT:/boards/b1");
  });
});

describe("signUp — next handling", () => {
  const signupFdWithNext = (next: string) => {
    const f = signupFd();
    f.set("next", next);
    return f;
  };

  it("threads a safe next into emailRedirectTo", async () => {
    serverEnv.value = { APP_BASE_URL: "https://app.example.com" };

    await signUpAction({}, signupFdWithNext("/boards/b1"));

    expect(signUp).toHaveBeenCalledWith(
      expect.objectContaining({
        options: expect.objectContaining({
          emailRedirectTo:
            "https://app.example.com/auth/callback?next=%2Fboards%2Fb1",
        }),
      }),
    );
  });

  it("omits next from emailRedirectTo when it is unsafe", async () => {
    serverEnv.value = { APP_BASE_URL: "https://app.example.com" };

    await signUpAction({}, signupFdWithNext("https://evil.com"));

    expect(signUp).toHaveBeenCalledWith(
      expect.objectContaining({
        options: expect.objectContaining({
          emailRedirectTo: "https://app.example.com/auth/callback",
        }),
      }),
    );
  });

  it("honours next when Supabase returns an immediate session", async () => {
    signUp.mockResolvedValue({
      data: { session: { access_token: "t" } },
      error: null,
    });

    await expect(
      signUpAction({}, signupFdWithNext("/boards/b1")),
    ).rejects.toThrow("REDIRECT:/boards/b1");
  });
});

describe("sign out — forgets the last-visited board", () => {
  // The proxy sends an authenticated `/` straight to the board this cookie
  // names. Left behind, it would aim the next person to sign in on this
  // browser at a board they may not be able to read.
  it("signOut clears the last-board cookie before redirecting to /login", async () => {
    await expect(signOutAction()).rejects.toThrow("REDIRECT:/login");
    expect(cookieDelete).toHaveBeenCalledWith("pulse_last_board");
  });

  // supabase-js defaults signOut() to scope "global", which revokes EVERY
  // session of the user — including the ones bridging their MCP connectors.
  it("signOut ends only this browser's session", async () => {
    await expect(signOutAction()).rejects.toThrow("REDIRECT:/login");
    expect(authSignOut).toHaveBeenCalledWith({ scope: "local" });
    expect(oauthTokensDeleteEq).not.toHaveBeenCalled();
  });

  it("signOutEverywhere also disconnects the user's MCP apps", async () => {
    getUser.mockResolvedValueOnce({ data: { user: { id: "user-9" } } });
    await expect(signOutEverywhere()).rejects.toThrow("REDIRECT:/login");
    expect(oauthTokensDeleteEq).toHaveBeenCalledWith(
      "oauth_tokens",
      "user_id",
      "user-9",
    );
    expect(authSignOut).toHaveBeenCalledWith({ scope: "global" });
  });

  it("signOutEverywhere clears it too", async () => {
    await expect(signOutEverywhere()).rejects.toThrow("REDIRECT:/login");
    expect(authSignOut).toHaveBeenCalledWith({ scope: "global" });
    expect(cookieDelete).toHaveBeenCalledWith("pulse_last_board");
  });
});

describe("signOutEverywhere — fails closed", () => {
  // THE DEFECT: a failed connector delete was only logged, the action carried
  // on to the redirect, and the connectors then re-minted their own sessions —
  // the user believed everything was signed out when their apps were not.
  it("reports failure and signs nothing out when the apps could not be disconnected", async () => {
    oauthTokensDeleteEq.mockResolvedValue({ error: { message: "timeout" } });

    const res = await signOutEverywhere();

    expect(res).toEqual({ ok: false, error: expect.any(String) });
    if (res.ok) throw new Error("unreachable");
    expect(res.error).toMatch(/connected apps/i);
    expect(res.error).toMatch(/try again/i);
    expect(res.error).not.toContain("timeout");
    expect(authSignOut).not.toHaveBeenCalled();
    expect(redirect).not.toHaveBeenCalled();
    expect(cookieDelete).not.toHaveBeenCalled();
  });

  it("disconnects the apps before it revokes the sessions", async () => {
    await expect(signOutEverywhere()).rejects.toThrow("REDIRECT:/login");
    expect(oauthTokensDeleteEq.mock.invocationCallOrder[0]).toBeLessThan(
      authSignOut.mock.invocationCallOrder[0],
    );
  });

  it("reports failure when revoking the sessions fails", async () => {
    authSignOut.mockResolvedValue({ error: { message: "upstream 503" } });

    const res = await signOutEverywhere();

    expect(res.ok).toBe(false);
    if (res.ok) throw new Error("unreachable");
    expect(res.error).toMatch(/other devices/i);
    expect(redirect).not.toHaveBeenCalled();
  });

  it("just goes to sign-in when there is no session to end", async () => {
    getUser.mockResolvedValueOnce({ data: { user: null } });
    await expect(signOutEverywhere()).rejects.toThrow("REDIRECT:/login");
    expect(oauthTokensDeleteEq).not.toHaveBeenCalled();
  });
});
