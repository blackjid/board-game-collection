"use client";

import { ExternalLink } from "lucide-react";

import { SettingGroup, SettingsPage } from "../SettingsPage";

function ExternalValue({ href, children }: { href: string; children: React.ReactNode }) {
  return (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      className="inline-flex min-h-10 items-center gap-1.5 rounded-md text-sm underline-offset-4 hover:underline md:min-h-0"
    >
      {children}
      <ExternalLink className="size-3.5 text-muted-foreground" aria-hidden />
    </a>
  );
}

export function AboutSection() {
  // Get version and commit SHA from environment variables (baked in at build time)
  const appVersion = process.env.NEXT_PUBLIC_APP_VERSION || "dev";
  const commitSha = process.env.NEXT_PUBLIC_APP_COMMIT_SHA || "";

  // Format commit SHA: truncate to 7 characters if present
  const formattedCommitSha = commitSha.length >= 7 ? commitSha.substring(0, 7) : commitSha;

  // Repository URL - can be configured via environment variable
  const repoUrl = process.env.NEXT_PUBLIC_REPO_URL || "https://github.com/blackjid/board-game-collection";

  return (
    <SettingsPage title="About" description="Application information and version details">
      <SettingGroup title="Version" control={<span className="font-mono text-sm">{appVersion}</span>} />
      {formattedCommitSha && (
        <SettingGroup
          title="Commit"
          control={
            <ExternalValue href={`${repoUrl}/commit/${commitSha}`}>
              <span className="font-mono">{formattedCommitSha}</span>
            </ExternalValue>
          }
        />
      )}
      <SettingGroup title="Repository" control={<ExternalValue href={repoUrl}>GitHub</ExternalValue>} />
    </SettingsPage>
  );
}
