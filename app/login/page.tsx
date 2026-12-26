"use client";

import { useState, useEffect, useMemo, Suspense } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import Link from "next/link";
import { MIN_PASSWORD_LENGTH } from "@/lib/password-policy";
import { getSafeRedirect } from "@/lib/safe-redirect";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

function LoginContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const redirect = useMemo(
    () => getSafeRedirect(searchParams.get("redirect")),
    [searchParams]
  );

  const [isFirstUser, setIsFirstUser] = useState<boolean | null>(null);
  const [mode, setMode] = useState<"login" | "register">("login");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [name, setName] = useState("");
  const [setupTokenRequired, setSetupTokenRequired] = useState(false);
  const [setupToken, setSetupToken] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  // Check if this is the first user (show registration)
  useEffect(() => {
    async function checkAuthStatus() {
      try {
        const res = await fetch("/api/auth/me");
        const data = await res.json();

        // If already logged in, redirect
        if (data.user) {
          router.push(redirect);
          return;
        }

        // Set mode based on whether this is the first user
        if (data.isFirstUser) {
          setIsFirstUser(true);
          setSetupTokenRequired(Boolean(data.setupTokenRequired));
          setMode("register");
        } else {
          setIsFirstUser(false);
          setMode("login");
        }
      } catch {
        // If we can't check, assume there are users
        setIsFirstUser(false);
      }
    }
    checkAuthStatus();
  }, [redirect, router]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    setLoading(true);

    try {
      const endpoint = mode === "register" ? "/api/auth/register" : "/api/auth/login";
      const body = mode === "register"
        ? { email, password, name, setupToken }
        : { email, password };

      const res = await fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });

      const data = await res.json();

      if (!res.ok) {
        setError(data.error || "An error occurred");
        return;
      }

      // Redirect on success
      router.push(redirect);
    } catch {
      setError("An error occurred. Please try again.");
    } finally {
      setLoading(false);
    }
  };

  if (isFirstUser === null) {
    return (
      <div className="min-h-screen bg-background flex items-center justify-center">
        <div className="animate-pulse text-muted-foreground">Loading...</div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-background flex items-center justify-center px-4">
      <div className="w-full max-w-md">
        {/* Logo / Brand */}
        <div className="text-center mb-8">
          <Link href="/" className="inline-block">
            <h1 className="text-3xl font-bold text-foreground tracking-tight">
              Board Game Collection
            </h1>
          </Link>
          <p className="mt-2 text-muted-foreground text-sm">
            {isFirstUser
              ? "Create your admin account to get started"
              : "Sign in to access the admin panel"}
          </p>
        </div>

        {/* Card */}
        <div className="bg-card rounded-2xl p-8 shadow-xl border border-border">
          <form onSubmit={handleSubmit} className="space-y-5">
            {/* Name field (registration only) */}
            {mode === "register" && (
              <div>
                <Label
                  htmlFor="name" className="mb-1.5">
                  Name (optional)
                </Label>
                <Input
                  id="name"
                  type="text"
                  autoComplete="name"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  className="h-12 px-4"
                  placeholder="Your name"
                />
              </div>
            )}

            {/* Email */}
            <div>
              <Label
                htmlFor="email" className="mb-1.5">
                Email
              </Label>
              <Input
                id="email"
                type="email"
                autoComplete="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                required
                className="h-12 px-4"
                placeholder="you@example.com"
              />
            </div>

            {/* Password */}
            <div>
              <Label
                htmlFor="password" className="mb-1.5">
                Password
              </Label>
              <Input
                id="password"
                type="password"
                autoComplete={mode === "register" ? "new-password" : "current-password"}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                required
                minLength={mode === "register" ? MIN_PASSWORD_LENGTH : undefined}
                className="h-12 px-4"
                placeholder="••••••••"
              />
            </div>

            {/* Setup token (first admin in production) */}
            {mode === "register" && setupTokenRequired && (
              <div>
                <Label
                  htmlFor="setupToken" className="mb-1.5">
                  Setup token
                </Label>
                <Input
                  id="setupToken"
                  type="text"
                  value={setupToken}
                  onChange={(e) => setSetupToken(e.target.value)}
                  required
                  autoComplete="off"
                  className="h-12 px-4"
                  placeholder="From the server log"
                />
              </div>
            )}

            {/* Error message */}
            {error && (
              <div role="alert" className="p-3 bg-destructive/10 border border-destructive/30 rounded-lg text-destructive text-sm">
                {error}
              </div>
            )}

            {/* Submit button */}
            <Button
              type="submit"
              disabled={loading}
              className="w-full h-12 text-base font-semibold"
            >
              {loading ? (
                <>
                  <svg
                    aria-hidden="true"
                    className="w-5 h-5 animate-spin"
                    fill="none"
                    viewBox="0 0 24 24"
                  >
                    <circle
                      className="opacity-25"
                      cx="12"
                      cy="12"
                      r="10"
                      stroke="currentColor"
                      strokeWidth="4"
                    />
                    <path
                      className="opacity-75"
                      fill="currentColor"
                      d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"
                    />
                  </svg>
                  {mode === "register" ? "Creating account..." : "Signing in..."}
                </>
              ) : mode === "register" ? (
                "Create Admin Account"
              ) : (
                "Sign In"
              )}
            </Button>
          </form>

          {/* Toggle mode (only if not first user) */}
          {!isFirstUser && (
            <div className="mt-6 text-center text-sm text-muted-foreground">
              {mode === "login" ? (
                <>
                  First time?{" "}
                  <button
                    onClick={() => {
                      setMode("register");
                      setError("");
                    }}
                    className="text-primary underline-offset-4 hover:underline font-medium"
                  >
                    Contact an admin
                  </button>{" "}
                  to create your account
                </>
              ) : (
                <>
                  Already have an account?{" "}
                  <button
                    onClick={() => {
                      setMode("login");
                      setError("");
                    }}
                    className="text-primary underline-offset-4 hover:underline font-medium"
                  >
                    Sign in
                  </button>
                </>
              )}
            </div>
          )}
        </div>

        {/* Back to collection link */}
        <div className="mt-6 text-center">
          <Link
            href="/"
            className="text-muted-foreground hover:text-foreground text-sm transition-colors"
          >
            ← Back to collection
          </Link>
        </div>
      </div>
    </div>
  );
}

export default function LoginPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen bg-background flex items-center justify-center">
          <div className="animate-pulse text-muted-foreground">Loading...</div>
        </div>
      }
    >
      <LoginContent />
    </Suspense>
  );
}
