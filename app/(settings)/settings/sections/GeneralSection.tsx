"use client";

import { useState, useEffect, useCallback } from "react";
import { Save } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { ErrorNote } from "@/components/ErrorNote";
import { apiFetch } from "@/lib/api-client";

interface Settings {
  collectionName: string | null;
}

export function GeneralSection() {
  const [settings, setSettings] = useState<Settings>({ collectionName: null });
  const [collectionNameInput, setCollectionNameInput] = useState("");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [loadError, setLoadError] = useState<unknown>(null);
  const [saveError, setSaveError] = useState<unknown>(null);

  const fetchSettings = useCallback(async () => {
    try {
      const data = await apiFetch<Settings>("/api/settings");
      setSettings(data);
      setCollectionNameInput(data.collectionName || "");
      setLoadError(null);
    } catch (error) {
      setLoadError(error);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchSettings();
  }, [fetchSettings]);

  const saveSettings = async () => {
    setSaving(true);
    setSaveError(null);
    try {
      const saved = await apiFetch<Settings>("/api/settings", {
        method: "PATCH",
        body: { collectionName: collectionNameInput || null },
      });
      setSettings(saved);
      // An empty name comes back as the default one
      setCollectionNameInput(saved.collectionName || "");
    } catch (error) {
      setSaveError(error);
    } finally {
      setSaving(false);
    }
  };

  const hasChanges = collectionNameInput !== (settings.collectionName || "");

  if (loading) {
    return (
      <div className="flex items-center justify-center py-12">
        <div className="text-muted-foreground">Loading settings...</div>
      </div>
    );
  }

  if (loadError) {
    return (
      <ErrorNote
        error={loadError}
        fallback="Failed to load settings"
        onRetry={() => {
          setLoading(true);
          fetchSettings();
        }}
      />
    );
  }

  return (
    <div className="space-y-6 pb-20 lg:pb-0">
      <div>
        <h2 className="text-xl sm:text-2xl font-bold text-foreground">General</h2>
        <p className="text-muted-foreground text-sm mt-1">
          Configure your collection display settings
        </p>
      </div>

      {/* Collection Name Card */}
      <Card className="gap-0">
        <CardHeader className="border-b border-border">
          <CardTitle className="text-lg">Collection Name</CardTitle>
          <CardDescription>
            Override the default collection name displayed on the site. Leave empty to use the default (your BGG username).
          </CardDescription>
        </CardHeader>
        <CardContent className="pt-6">
          <div className="flex flex-col sm:flex-row gap-3 max-w-xl">
            <div className="flex-1 space-y-2">
              <Label htmlFor="collection-name" className="sr-only">
                Collection Name
              </Label>
              <Input
                id="collection-name"
                maxLength={100}
                type="text"
                value={collectionNameInput}
                onChange={(e) => setCollectionNameInput(e.target.value)}
                placeholder="My Board Game Collection"
              />
            </div>
            <Button
              onClick={saveSettings}
              disabled={saving || !hasChanges}
            >
              <Save className="size-4" />
              {saving ? "Saving..." : "Save"}
            </Button>
          </div>
          <ErrorNote error={saveError} fallback="Failed to save settings" className="mt-3 max-w-xl" />
          {settings.collectionName && (
            <p className="text-xs text-muted-foreground mt-3">
              Currently using: <span className="text-foreground">{settings.collectionName}</span>
            </p>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
