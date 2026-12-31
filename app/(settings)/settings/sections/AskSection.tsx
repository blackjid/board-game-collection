"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";

import { Button } from "@/components/ui/button";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { ErrorNote } from "@/components/ErrorNote";
import {
  AI_MODELS,
  ASK_ACCESS,
  DAILY_QUESTIONS,
  MONTHLY_LIMITS,
  type AiModel,
  type AskAccess,
  type AskSettings,
  type AskStatus,
} from "@/lib/ai-models";
import { apiFetch } from "@/lib/api-client";
import { SettingGroup, SettingsPage } from "../SettingsPage";

const usedText = (used: number) =>
  used === 0 ? "Nothing" : used < 0.01 ? "Less than $0.01" : `About $${used.toFixed(2)}`;

interface Option<T> {
  value: T;
  label: string;
}

const ACCESS_OPTIONS = Object.entries(ASK_ACCESS).map(([value, label]) => ({ value: value as AskAccess, label }));
const MODEL_OPTIONS = Object.entries(AI_MODELS).map(([value, { label }]) => ({ value: value as AiModel, label }));
const LIMIT_OPTIONS = MONTHLY_LIMITS.map((value) => ({ value, label: `$${value}` }));
const DAILY_OPTIONS = DAILY_QUESTIONS.map((value) => ({ value, label: String(value) }));

function Choice<T extends string | number>({
  title,
  help,
  options,
  value,
  onChange,
  disabled,
}: {
  title: string;
  help?: string;
  options: Option<T>[];
  value: T;
  onChange: (value: T) => void;
  disabled: boolean;
}) {
  return (
    <SettingGroup
      inline
      title={title}
      help={help}
      control={
        <Select
          items={options}
          value={value}
          onValueChange={(next) => next !== null && onChange(next)}
          disabled={disabled}
        >
          <SelectTrigger aria-label={title}>
            <SelectValue />
          </SelectTrigger>
          <SelectContent align="end">
            {options.map((option) => (
              <SelectItem key={option.value} value={option.value}>
                {option.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      }
    />
  );
}

/** Who may ask questions about the games, with which model and up to what cost */
export function AskSection() {
  const [status, setStatus] = useState<AskStatus | null>(null);
  const [changes, setChanges] = useState<Partial<AskSettings>>({});
  const [saving, setSaving] = useState(false);
  const [loadError, setLoadError] = useState<unknown>(null);
  const [saveError, setSaveError] = useState<unknown>(null);

  const load = useCallback(
    () =>
      apiFetch<AskStatus>("/api/settings/ask")
        .then((data) => {
          setStatus(data);
          setLoadError(null);
        })
        .catch(setLoadError),
    []
  );

  useEffect(() => {
    load();
  }, [load]);

  if (!status) {
    return (
      <SettingsPage title="Ask">
        {loadError ? (
          <ErrorNote error={loadError} fallback="Failed to load settings" onRetry={load} />
        ) : (
          <p className="appear-late py-12 text-center text-muted-foreground">Loading settings...</p>
        )}
      </SettingsPage>
    );
  }

  const settings = { ...status.settings, ...changes };
  const changed = (Object.keys(changes) as (keyof AskSettings)[]).some(
    (key) => changes[key] !== status.settings[key]
  );
  const change = (next: Partial<AskSettings>) => setChanges({ ...changes, ...next });

  const save = async () => {
    setSaving(true);
    setSaveError(null);
    try {
      setStatus(await apiFetch<AskStatus>("/api/settings/ask", { method: "PATCH", body: changes }));
      setChanges({});
    } catch (error) {
      setSaveError(error);
    } finally {
      setSaving(false);
    }
  };

  return (
    <SettingsPage
      title="Ask"
      actions={
        <Button onClick={save} disabled={saving || !changed}>
          {saving ? "Saving..." : "Save"}
        </Button>
      }
    >
      <ErrorNote error={saveError} fallback="Failed to save settings" className="mb-4" />
      <Choice
        title="Who can ask"
        options={ACCESS_OPTIONS}
        value={settings.access}
        onChange={(access) => change({ access })}
        disabled={saving}
      />
      <Choice
        title="Model"
        help={AI_MODELS[settings.model].help}
        options={MODEL_OPTIONS}
        value={settings.model}
        onChange={(model) => change({ model })}
        disabled={saving}
      />
      <Choice
        title="Monthly limit"
        help={`${usedText(status.used)} used this month. Asking stops at the limit.`}
        options={LIMIT_OPTIONS}
        value={settings.monthlyLimit}
        onChange={(monthlyLimit) => change({ monthlyLimit })}
        disabled={saving}
      />
      <Choice
        title="Daily questions"
        help="For each person"
        options={DAILY_OPTIONS}
        value={settings.dailyQuestions}
        onChange={(dailyQuestions) => change({ dailyQuestions })}
        disabled={saving}
      />
      <SettingGroup
        inline
        title="Rulebooks"
        help="Rules questions are answered from them"
        control={
          <Button variant="outline" className="max-md:h-10" render={<Link href="/ask/rulebooks" />}>
            Open
          </Button>
        }
      />
    </SettingsPage>
  );
}
