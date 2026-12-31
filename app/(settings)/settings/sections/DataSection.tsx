"use client";

import { useEffect, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { toast } from "sonner";
import { AlertTriangle, ChevronDown, Download } from "lucide-react";

import { Button } from "@/components/ui/button";
import { downloadFile, exportUrl } from "@/lib/download";
import { toastError } from "@/lib/toast-error";
import { SettingGroup, SettingsPage } from "../SettingsPage";

const EXPORTS = [
  { id: "plays" as const, label: "Plays", detail: "Every logged play, with players, winners and notes" },
  { id: "collection" as const, label: "Collection", detail: "Every game in any list or previously owned, with your notes" },
];

const BACKUP_ERRORS: Record<string, string> = {
  busy: "A backup is already being downloaded. Try again when it finishes.",
  failed: "Check the server logs and its free disk space, then try again.",
};

export function DataSection() {
  const router = useRouter();
  const failure = useSearchParams().get("backup");
  const [exporting, setExporting] = useState<string | null>(null);
  const [starting, setStarting] = useState(false);

  // The backup form comes back here when it could not start a download
  useEffect(() => {
    if (!failure) return;
    toast.error("Could not download the backup", {
      id: "backup-failed",
      description: BACKUP_ERRORS[failure] ?? BACKUP_ERRORS.failed,
    });
    router.replace("/settings?section=data");
  }, [failure, router]);

  const download = async (id: "plays" | "collection", format: "csv" | "json") => {
    setExporting(`${id}.${format}`);
    try {
      await downloadFile(exportUrl(id, format));
    } catch (error) {
      toastError(error, "Export failed");
    } finally {
      setExporting(null);
    }
  };

  return (
    <SettingsPage
      title="Data"
      description="Export and back up your data. CSV opens in a spreadsheet; JSON is for other programs."
    >
      {EXPORTS.map(({ id, label, detail }) => (
        <SettingGroup
          key={id}
          title={`Export ${label.toLowerCase()}`}
          help={detail}
          control={(["csv", "json"] as const).map((format) => (
            <Button
              key={format}
              variant="outline"
              className="max-md:h-10"
              disabled={exporting !== null}
              onClick={() => download(id, format)}
              aria-label={`Download ${label.toLowerCase()} as ${format.toUpperCase()}`}
            >
              <Download className="size-4" />
              {format.toUpperCase()}
            </Button>
          ))}
        />
      ))}

      <SettingGroup
        title="Database backup"
        help="A full copy of the SQLite database"
        control={
          // A form, not fetch: the browser streams the file to disk
          <form
            method="post"
            action="/api/export/backup"
            onSubmit={() => {
              // A second click would cancel the download being prepared
              setStarting(true);
              setTimeout(() => setStarting(false), 5000);
            }}
          >
            <Button type="submit" variant="outline" className="max-md:h-10" disabled={starting}>
              <Download className="size-4" />
              {starting ? "Preparing…" : "Download backup"}
            </Button>
          </form>
        }
      >
        <p className="flex items-start gap-2 text-sm text-warning">
          <AlertTriangle className="size-4 shrink-0 mt-0.5" />
          <span>
            Keep this file private: it holds password hashes, email addresses,
            share links, saved locations and your notes. Login sessions and
            chats are removed from the copy, so everyone signs in again after a restore.
            PDF files are not in it either.
          </span>
        </p>
        <details className="group text-sm text-muted-foreground">
          <summary className="inline-flex cursor-pointer list-none items-center gap-1.5 rounded-md font-medium text-foreground max-md:min-h-10 [&::-webkit-details-marker]:hidden">
            How to restore it
            <ChevronDown className="size-4 text-muted-foreground transition-transform group-open:rotate-180" aria-hidden />
          </summary>
          <p className="mt-2 break-words">
          Stop the app and rename <code>games.db</code> in the data
          directory to <code>games.db.old</code> (keep it until the restore
          works). Put this file there as <code>games.db</code> with the same
          owner (<code>chown --reference=games.db.old games.db</code>), delete
          any <code>games.db-wal</code>, <code>games.db-shm</code> and{" "}
          <code>games.db-journal</code>, then start the same app version or a
          newer one.
          </p>
        </details>
      </SettingGroup>
    </SettingsPage>
  );
}
