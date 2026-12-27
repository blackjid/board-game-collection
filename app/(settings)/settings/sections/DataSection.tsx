"use client";

import { useEffect, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { toast } from "sonner";
import { AlertTriangle, Database, Download, FileSpreadsheet } from "lucide-react";

import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { downloadFile, exportUrl } from "@/lib/download";
import { toastError } from "@/lib/toast-error";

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
    <div className="space-y-6 pb-20 lg:pb-0">
      <div>
        <h2 className="text-xl sm:text-2xl font-bold text-foreground">Data</h2>
        <p className="text-muted-foreground text-sm mt-1">Export and back up your data</p>
      </div>

      <Card className="gap-0">
        <CardHeader className="border-b border-border">
          <div className="flex items-center gap-2">
            <FileSpreadsheet className="size-4 text-muted-foreground" />
            <CardTitle className="text-lg">Export</CardTitle>
          </div>
          <CardDescription>
            CSV opens in a spreadsheet; JSON is for other programs
          </CardDescription>
        </CardHeader>
        <CardContent className="pt-6 space-y-4">
          {EXPORTS.map(({ id, label, detail }) => (
            <div key={id} className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div>
                <p className="font-medium text-foreground">{label}</p>
                <p className="text-sm text-muted-foreground">{detail}</p>
              </div>
              <div className="flex gap-2 shrink-0">
                {(["csv", "json"] as const).map((format) => (
                  <Button
                    key={format}
                    variant="outline"
                    size="sm"
                    disabled={exporting !== null}
                    onClick={() => download(id, format)}
                    aria-label={`Download ${label.toLowerCase()} as ${format.toUpperCase()}`}
                  >
                    <Download className="size-4" />
                    {format.toUpperCase()}
                  </Button>
                ))}
              </div>
            </div>
          ))}
        </CardContent>
      </Card>

      <Card className="gap-0">
        <CardHeader className="border-b border-border">
          <div className="flex items-center gap-2">
            <Database className="size-4 text-muted-foreground" />
            <CardTitle className="text-lg">Database backup</CardTitle>
          </div>
          <CardDescription>A full copy of the SQLite database</CardDescription>
        </CardHeader>
        <CardContent className="pt-6 space-y-4">
          <p className="flex items-start gap-2 text-sm text-warning">
            <AlertTriangle className="size-4 shrink-0 mt-0.5" />
            <span>
              Keep this file private: it holds password hashes, email addresses,
              share links, saved locations and your notes. Login sessions are
              removed from the copy, so everyone signs in again after a restore.
            </span>
          </p>
          <p className="text-sm text-muted-foreground">
            To restore: stop the app and rename <code>games.db</code> in the data
            directory to <code>games.db.old</code> (keep it until the restore
            works). Put this file there as <code>games.db</code> with the same
            owner (<code>chown --reference=games.db.old games.db</code>), delete
            any <code>games.db-wal</code>, <code>games.db-shm</code> and{" "}
            <code>games.db-journal</code>, then start the same app version or a
            newer one.
          </p>
          {/* A form, not fetch: the browser streams the file to disk */}
          <form
            method="post"
            action="/api/export/backup"
            onSubmit={() => {
              // A second click would cancel the download being prepared
              setStarting(true);
              setTimeout(() => setStarting(false), 5000);
            }}
          >
            <Button type="submit" disabled={starting}>
              <Download className="size-4" />
              {starting ? "Preparing…" : "Download backup"}
            </Button>
          </form>
        </CardContent>
      </Card>
    </div>
  );
}
