"use client";

import { useState, useEffect, useCallback } from "react";
import { useTheme } from "next-themes";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ErrorNote } from "@/components/ErrorNote";
import { ThemeChoice, themeHelp } from "@/components/ThemeChoice";
import { useBaseUrl } from "@/components/BaseUrlProvider";
import { apiFetch } from "@/lib/api-client";
import { onFormSubmit } from "@/lib/utils";
import { SettingGroup, SettingsPage } from "../SettingsPage";

interface Settings {
  collectionName: string | null;
}

function ThemeSetting() {
  const { theme } = useTheme();
  return (
    // On a phone it is in the "More" menu, one step before this one
    <div className="max-md:hidden">
      <SettingGroup title="Theme" help={themeHelp(theme)} control={<ThemeChoice />} />
    </div>
  );
}

/** The home page is public: its address is all there is to share */
function Sharing() {
  const baseUrl = useBaseUrl();
  const [copied, setCopied] = useState(false);
  const [failed, setFailed] = useState("");

  const copy = async () => {
    const url = baseUrl || window.location.origin;
    try {
      // Missing on plain http
      await navigator.clipboard.writeText(url);
      setFailed("");
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setFailed(`Couldn't copy. Copy the address by hand: ${url}`);
    }
  };

  return (
    <SettingGroup
      title="Who can see the collection"
      help="Anyone with the address can see the games. Plays and notes stay private."
      control={
        <Button variant="outline" className="max-md:h-10" onClick={copy}>
          {copied ? "Copied!" : "Copy link"}
        </Button>
      }
    >
      <ErrorNote error={failed} className="break-all" />
    </SettingGroup>
  );
}

export function GeneralSection() {
  const [settings, setSettings] = useState<Settings>({ collectionName: null });
  const [collectionNameInput, setCollectionNameInput] = useState("");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [loadError, setLoadError] = useState<unknown>(null);
  const [saveError, setSaveError] = useState<unknown>(null);

  const fetchSettings = useCallback(
    () =>
      apiFetch<Settings>("/api/settings")
        .then((data) => {
          setSettings(data);
          setCollectionNameInput(data.collectionName || "");
          setLoadError(null);
        })
        .catch(setLoadError)
        .finally(() => setLoading(false)),
    []
  );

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

  if (loading || loadError) {
    return (
      <SettingsPage title="General">
        {loading ? (
          <p className="appear-late py-12 text-center text-muted-foreground">Loading settings...</p>
        ) : (
          <ErrorNote
            error={loadError}
            fallback="Failed to load settings"
            onRetry={() => {
              setLoading(true);
              fetchSettings();
            }}
          />
        )}
      </SettingsPage>
    );
  }

  return (
    <SettingsPage title="General">
      <SettingGroup
        title="Collection name"
        help="What the app calls your collection. Leave empty for “My Collection”."
        control={
          <form onSubmit={onFormSubmit(saveSettings)} className="flex w-full gap-2">
            <Input
              id="collection-name"
              aria-label="Collection name"
              maxLength={100}
              type="text"
              value={collectionNameInput}
              onChange={(e) => setCollectionNameInput(e.target.value)}
              placeholder="My Board Game Collection"
              className="min-w-0 sm:w-56"
            />
            <Button type="submit" variant="outline" className="max-md:h-10" disabled={saving || !hasChanges}>
              {saving ? "Saving..." : "Save"}
            </Button>
          </form>
        }
      >
        <ErrorNote error={saveError} fallback="Failed to save settings" />
      </SettingGroup>

      <Sharing />

      <ThemeSetting />
    </SettingsPage>
  );
}
