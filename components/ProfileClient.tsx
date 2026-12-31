"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ChartNoAxesColumn } from "lucide-react";
import { toast } from "sonner";

import { ErrorNote } from "@/components/ErrorNote";
import { OfflineCopyCard } from "@/components/OfflineCopyCard";
import { PageHeader } from "@/components/PageHeader";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { apiFetch } from "@/lib/api-client";
import { useSyncedState } from "@/lib/hooks";
import { MIN_PASSWORD_LENGTH } from "@/lib/password-policy";
import { pageWidth } from "@/lib/page-width";
import { toastError } from "@/lib/toast-error";
import { roleLabel } from "@/lib/roles";
import { cn, displayInitial, displayNameOf } from "@/lib/utils";

interface ProfileClientProps {
  userId: string;
  name: string | null;
  email: string;
  role: string;
  otherSessions: number;
  /** The player they are in the plays */
  playerId?: string | null;
}

/** On a phone no boxes: groups with a line between them, as on the settings */
const FLAT =
  "max-md:space-y-0 max-md:**:data-[slot=card]:gap-4 max-md:**:data-[slot=card]:rounded-none max-md:**:data-[slot=card]:border-x-0 max-md:**:data-[slot=card]:border-b-0 max-md:**:data-[slot=card]:bg-transparent max-md:**:data-[slot=card]:shadow-none max-md:**:data-[slot=card-header]:px-0 max-md:**:data-[slot=card-content]:px-0";

export function ProfileClient({ userId, name, email, role, otherSessions, playerId }: ProfileClientProps) {
  return (
    <>
      <PageHeader title="Profile" width="narrow" phoneBack={{ href: "/", label: "Games" }} />
      <main className={cn(pageWidth("narrow"), "space-y-6 pt-2 pb-8", FLAT)}>
        <div className="flex items-center gap-3.5 max-md:pb-5">
          <Avatar className="size-13">
            <AvatarFallback className="bg-foreground/12 text-xl font-semibold">
              {displayInitial({ name, email })}
            </AvatarFallback>
          </Avatar>
          <div className="min-w-0 flex-1">
            <p className="truncate text-lg font-semibold">{displayNameOf({ name, email })}</p>
            <p className="truncate text-sm text-muted-foreground">{roleLabel(role)}</p>
          </div>
          {playerId && (
            <Button variant="outline" render={<Link href={`/players/${playerId}`} />}>
              <ChartNoAxesColumn className="size-4" />
              My statistics
            </Button>
          )}
        </div>
        <NameForm name={name} email={email} />
        <OfflineCopyCard userId={userId} />
        <PasswordForm email={email} />
        <OtherDevices count={otherSessions} />
      </main>
    </>
  );
}

/** Pending and error state of one form */
function useSubmit() {
  const [error, setError] = useState<unknown>(null);
  const [saving, setSaving] = useState(false);

  const submit = async (event: React.FormEvent, save: () => Promise<void>) => {
    event.preventDefault();
    setError(null);
    setSaving(true);
    try {
      await save();
    } catch (e) {
      setError(e);
    } finally {
      setSaving(false);
    }
  };

  return { error, setError, saving, submit };
}

function NameForm({ name: savedName, email }: { name: string | null; email: string }) {
  const router = useRouter();
  const [name, setName] = useSyncedState(savedName ?? "");
  const { error, saving, submit } = useSubmit();

  const save = async () => {
    const { user } = await apiFetch<{ user: { name: string | null } }>("/api/auth/profile", {
      method: "PATCH",
      body: { name },
    });
    setName(user.name ?? "");
    toast.success("Name saved");
    router.refresh(); // the user menu shows it too
  };

  return (
    <Card>
      <CardHeader>
        <CardTitle>
          <h2>Name and email</h2>
        </CardTitle>
      </CardHeader>
      <CardContent>
        <form onSubmit={(e) => submit(e, save)} className="space-y-4">
          <div>
            <Label htmlFor="profile-email" className="mb-1.5">
              Email
            </Label>
            <Input
              id="profile-email"
              type="email"
              value={email}
              readOnly
              aria-describedby="profile-email-help"
              className="text-muted-foreground"
            />
            <p id="profile-email-help" className="mt-1 text-xs text-muted-foreground">
              Your email cannot be changed here.
            </p>
          </div>
          <div>
            <Label htmlFor="profile-name" className="mb-1.5">
              Display name
            </Label>
            <Input
              id="profile-name"
              autoComplete="name"
              maxLength={100}
              value={name}
              onChange={(e) => setName(e.target.value)}
            />
          </div>
          <ErrorNote error={error} />
          <Button type="submit" disabled={saving || name.trim() === (savedName ?? "")}>
            {saving ? "Saving..." : "Save name"}
          </Button>
        </form>
      </CardContent>
    </Card>
  );
}

const EMPTY = { current: "", next: "", confirm: "" };

const PASSWORD_FIELDS = [
  { key: "current", label: "Current password", autoComplete: "current-password" },
  { key: "next", label: "New password", autoComplete: "new-password" },
  { key: "confirm", label: "Confirm new password", autoComplete: "new-password" },
] as const;

function PasswordForm({ email }: { email: string }) {
  const router = useRouter();
  const [values, setValues] = useState(EMPTY);
  const { error, setError, saving, submit } = useSubmit();

  const save = async () => {
    if (values.next !== values.confirm) {
      setError("The new passwords do not match");
      return;
    }
    await apiFetch("/api/auth/profile/password", {
      method: "POST",
      body: { currentPassword: values.current, newPassword: values.next },
    });
    setValues(EMPTY);
    toast.success("Password changed", { description: "Your other devices were signed out." });
    router.refresh();
  };

  return (
    <Card>
      <CardHeader>
        <CardTitle>
          <h2>Password</h2>
        </CardTitle>
        <CardDescription>
          At least {MIN_PASSWORD_LENGTH} characters. Changing it signs out your other devices.
        </CardDescription>
      </CardHeader>
      <CardContent>
        <form onSubmit={(e) => submit(e, save)} className="space-y-4">
          {/* Tells password managers which account this is */}
          <input
            type="email"
            autoComplete="username"
            value={email}
            readOnly
            tabIndex={-1}
            aria-hidden="true"
            className="sr-only"
          />
          {PASSWORD_FIELDS.map(({ key, label, autoComplete }) => (
            <div key={key}>
              <Label htmlFor={`password-${key}`} className="mb-1.5">
                {label}
              </Label>
              <Input
                id={`password-${key}`}
                type="password"
                autoComplete={autoComplete}
                required
                minLength={key === "current" ? undefined : MIN_PASSWORD_LENGTH}
                value={values[key]}
                onChange={(e) => setValues({ ...values, [key]: e.target.value })}
              />
            </div>
          ))}
          <ErrorNote error={error} />
          <Button type="submit" disabled={saving}>
            {saving ? "Changing..." : "Change password"}
          </Button>
        </form>
      </CardContent>
    </Card>
  );
}

function OtherDevices({ count }: { count: number }) {
  const router = useRouter();
  const [signingOut, setSigningOut] = useState(false);

  const signOut = async (event: React.FormEvent) => {
    event.preventDefault();
    setSigningOut(true);
    try {
      await apiFetch("/api/auth/profile/sessions", { method: "DELETE" });
      toast.success("Other devices signed out");
      router.refresh();
    } catch (error) {
      toastError(error, "Could not sign out other devices");
    } finally {
      setSigningOut(false);
    }
  };

  return (
    <Card>
      <CardHeader>
        <CardTitle>
          <h2>Other devices</h2>
        </CardTitle>
        <CardDescription>
          {count === 0
            ? "You are not signed in anywhere else."
            : `${count} other active ${count === 1 ? "session" : "sessions"}.`}
        </CardDescription>
      </CardHeader>
      {count > 0 && (
        <CardContent>
          <form onSubmit={signOut}>
            <Button type="submit" variant="outline" disabled={signingOut}>
              {signingOut ? "Signing out..." : "Sign out other devices"}
            </Button>
          </form>
        </CardContent>
      )}
    </Card>
  );
}
