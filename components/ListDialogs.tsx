"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Loader2, Copy, Check } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import {
  Dialog,
  DialogBody,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { ErrorNote } from "@/components/ErrorNote";
import { apiFetch } from "@/lib/api-client";
import { useResetOnOpen } from "@/lib/hooks";
import { markGone } from "@/lib/use-back";
import { cn, onFormSubmit } from "@/lib/utils";
import {
  BY_HAND_DRAFT,
  ChooserFields,
  PlayHistoryWarning,
  SmartRuleFields,
  draftRule,
  ruleDraft,
} from "@/components/SmartRuleFields";
import { usesPlays } from "@/lib/smart-list-rules";

// ============================================================================
// Types
// ============================================================================

export interface ListData {
  id: string;
  name: string;
  slug: string | null;
  description: string | null;
  isPublic?: boolean;
  shareToken?: string | null;
  isWishlist?: boolean;
  /** "automatic" for a smart list */
  type?: string;
  autoRuleType?: string | null;
  autoRuleConfig?: string | null;
}

// ============================================================================
// Shared parts
// ============================================================================

/** Scrolls on small screens, with the buttons kept in reach (DialogActions) */
const DIALOG =
  "bg-card max-h-[calc(100dvh-2rem)] overflow-y-auto scroll-pb-28 rounded-2xl wrap-anywhere sm:max-w-[35rem]";
const SMALL_DIALOG = "bg-card rounded-2xl wrap-anywhere";
const FOOTER = "[&>button]:h-10 sm:[&>button]:h-9";

function DialogActions({ children }: { children: React.ReactNode }) {
  return (
    <div className="grid shrink-0 max-md:[&>:not([data-slot=dialog-footer])]:m-3 md:sticky md:-bottom-6 md:z-10 md:-mx-6 md:-mb-6 md:gap-3 md:bg-card md:px-6 md:py-4">
      {children}
    </div>
  );
}

function NameFields({
  idPrefix,
  name,
  onName,
  description,
  onDescription,
}: {
  idPrefix: string;
  name: string;
  onName: (name: string) => void;
  description: string;
  onDescription: (description: string) => void;
}) {
  return (
    <>
      <div className="space-y-1.5">
        <Label htmlFor={`${idPrefix}-name`}>Name</Label>
        <Input
          id={`${idPrefix}-name`}
          className="h-10 max-md:h-11"
          maxLength={100}
          value={name}
          onChange={(e) => onName(e.target.value)}
          placeholder="Holiday games, kids' favourites"
        />
      </div>
      <div className="space-y-1.5">
        <Label htmlFor={`${idPrefix}-description`}>
          Description <span className="font-normal text-muted-foreground">(optional)</span>
        </Label>
        <Input
          id={`${idPrefix}-description`}
          className="h-10 max-md:h-11"
          maxLength={2000}
          value={description}
          onChange={(e) => onDescription(e.target.value)}
        />
      </div>
    </>
  );
}

/** A setting with its explanation, on or off */
function SwitchField({
  id,
  label,
  help,
  checked,
  onChange,
}: {
  id: string;
  label: string;
  help: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
}) {
  return (
    <div className="flex min-h-11 items-center justify-between gap-4">
      <div>
        <Label htmlFor={id}>{label}</Label>
        <p id={`${id}-help`} className="mt-1 text-[13px] text-muted-foreground">
          {help}
        </p>
      </div>
      <Switch id={id} aria-describedby={`${id}-help`} checked={checked} onCheckedChange={onChange} />
    </div>
  );
}

const WISHLIST = {
  label: "Wishlist",
  help: "Games you want but don't own. Each leaves the list once it joins your collection",
};

// ============================================================================
// Create List Dialog
// ============================================================================

interface CreateListDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onCreated?: (list: ListData) => void;
}

export function CreateListDialog({
  open,
  onOpenChange,
  onCreated,
}: CreateListDialogProps) {
  const router = useRouter();
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [isPublic, setIsPublic] = useState(false);
  const [isWishlist, setIsWishlist] = useState(false);
  const [draft, setDraft] = useState(BY_HAND_DRAFT);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const rule = draftRule(draft);
  const byHand = draft.type === BY_HAND_DRAFT.type;
  const incomplete = !byHand && !rule;

  // Reset form when dialog opens
  useResetOnOpen(open, null, () => {
    setName("");
    setDescription("");
    setIsPublic(false);
    setIsWishlist(false);
    setDraft(BY_HAND_DRAFT);
    setError(null);
  });

  const handleCreate = async () => {
    if (!name.trim() || incomplete) return;
    setSaving(true);
    setError(null);
    try {
      const data = await apiFetch<{ collection: ListData }>("/api/collections", {
        method: "POST",
        body: {
          name: name.trim(),
          description: description.trim() || null,
          isPublic,
          ...(rule ? { rule } : { isWishlist }),
        },
      });
      onOpenChange(false);
      if (onCreated) {
        onCreated(data.collection);
      } else {
        // Default behavior: navigate to the new list using slug
        router.push(`/lists/${data.collection.slug}`);
        router.refresh();
      }
    } catch (error) {
      setError(error);
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent fullOnPhone className={DIALOG}>
        <DialogHeader>
          <DialogTitle className="text-xl">New list</DialogTitle>
        </DialogHeader>
        <form onSubmit={onFormSubmit(handleCreate)} className="grid min-w-0 gap-4">
          <DialogBody>
            <NameFields
              idPrefix="create"
              name={name}
              onName={setName}
              description={description}
              onDescription={setDescription}
            />
            <div>
              <ChooserFields isWishlist={isWishlist} draft={draft} onChange={setDraft} />
              {!byHand && (
                <div className="pt-2">
                  <SmartRuleFields draft={draft} onChange={setDraft} legend={null} />
                </div>
              )}
            </div>
            {byHand && (
              <SwitchField id="create-wishlist" {...WISHLIST} checked={isWishlist} onChange={setIsWishlist} />
            )}
            <SwitchField
              id="create-public"
              label="Public"
              help="Anyone who visits the site can see this list"
              checked={isPublic}
              onChange={setIsPublic}
            />
            {isPublic && usesPlays(draft.type) && <PlayHistoryWarning />}
          </DialogBody>
          <DialogActions>
            <ErrorNote error={error} fallback="Failed to create list" />
            <DialogFooter className={cn(FOOTER, "flex-row justify-end")}>
              <Button type="button" variant="ghost" onClick={() => onOpenChange(false)}>
                Cancel
              </Button>
              <Button type="submit" disabled={!name.trim() || incomplete || saving}>
                {saving ? <Loader2 className="size-4 animate-spin" /> : "Create list"}
              </Button>
            </DialogFooter>
          </DialogActions>
        </form>
      </DialogContent>
    </Dialog>
  );
}

// ============================================================================
// Edit List Dialog
// ============================================================================

interface EditListDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  list: ListData | null;
  onUpdated?: (list: ListData) => void;
}

export function EditListDialog({
  open,
  onOpenChange,
  list,
  onUpdated,
}: EditListDialogProps) {
  const router = useRouter();
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [draft, setDraft] = useState(BY_HAND_DRAFT);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<unknown>(null);
  // What the form showed on open, so only fields the user changed are saved
  const [initial, setInitial] = useState({ name: "", description: "", rule: "null" });
  const [isWishlist, setIsWishlist] = useState(false);
  const isSmart = list?.type === "automatic";
  const rule = isSmart ? draftRule(draft) : null;
  // A rule that was picked has to be complete; a broken one may stay as it is
  const incomplete = isSmart && draft.type !== "" && !rule;

  // By id: parents rebuild `list` on every render
  useResetOnOpen(open && !!list, list?.id, () => {
    const stored = ruleDraft(list!.autoRuleType, list!.autoRuleConfig);
    const values = { name: list!.name, description: list!.description || "" };
    setInitial({ ...values, rule: JSON.stringify(draftRule(stored)) });
    setDraft(stored);
    setName(values.name);
    setDescription(values.description);
    setIsWishlist(!!list!.isWishlist);
    setError(null);
  });

  const handleSave = async () => {
    if (!list || !name.trim() || incomplete) return;

    const changes: { name?: string; description?: string | null; rule?: object; isWishlist?: boolean } = {};
    if (name.trim() !== initial.name) changes.name = name.trim();
    if (description.trim() !== initial.description) {
      changes.description = description.trim() || null;
    }
    if (rule && JSON.stringify(rule) !== initial.rule) changes.rule = rule;
    if (isWishlist !== !!list.isWishlist) changes.isWishlist = isWishlist;
    if (Object.keys(changes).length === 0) {
      onOpenChange(false);
      return;
    }

    setSaving(true);
    setError(null);
    try {
      const data = await apiFetch<{ collection: ListData }>(`/api/collections/${list.id}`, {
        method: "PATCH",
        body: changes,
      });
      onOpenChange(false);
      if (onUpdated) {
        onUpdated(data.collection);
      }
      // A new name changes the address: the old one no longer opens
      if (data.collection.slug && data.collection.slug !== list.slug) {
        const old = `/lists/${list.slug}`;
        markGone(old);
        if (window.location.pathname === old) router.replace(`/lists/${data.collection.slug}`);
      }
      router.refresh();
    } catch (error) {
      setError(error);
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent fullOnPhone className={DIALOG}>
        <DialogHeader>
          <DialogTitle className="text-xl">Edit list</DialogTitle>
        </DialogHeader>
        <form onSubmit={onFormSubmit(handleSave)} className="grid min-w-0 gap-4">
          <DialogBody>
            <NameFields
              idPrefix="edit"
              name={name}
              onName={setName}
              description={description}
              onDescription={setDescription}
            />
            {isSmart ? (
              <SmartRuleFields draft={draft} onChange={setDraft} />
            ) : (
              <SwitchField id="edit-wishlist" {...WISHLIST} checked={isWishlist} onChange={setIsWishlist} />
            )}
            {(list?.isPublic || list?.shareToken) && isSmart && usesPlays(draft.type) && (
              <PlayHistoryWarning />
            )}
          </DialogBody>
          <DialogActions>
            <ErrorNote error={error} fallback="Failed to update list" />
            <DialogFooter className={cn(FOOTER, "flex-row justify-end")}>
              <Button type="button" variant="ghost" onClick={() => onOpenChange(false)}>
                Cancel
              </Button>
              <Button type="submit" disabled={!name.trim() || incomplete || saving}>
                {saving ? <Loader2 className="size-4 animate-spin" /> : "Save"}
              </Button>
            </DialogFooter>
          </DialogActions>
        </form>
      </DialogContent>
    </Dialog>
  );
}

// ============================================================================
// Delete List Dialog
// ============================================================================

interface DeleteListDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  list: ListData | null;
  onDeleted?: () => void;
}

export function DeleteListDialog({
  open,
  onOpenChange,
  list,
  onDeleted,
}: DeleteListDialogProps) {
  const router = useRouter();
  const [deleting, setDeleting] = useState(false);
  const [error, setError] = useState<unknown>(null);
  useResetOnOpen(open && !!list, list?.id, () => setError(null));

  const handleDelete = async () => {
    if (!list) return;
    setDeleting(true);
    setError(null);
    try {
      await apiFetch(`/api/collections/${list.id}`, { method: "DELETE" });
      if (list.slug) markGone(`/lists/${list.slug}`);
      onOpenChange(false);
      if (onDeleted) {
        onDeleted();
      } else {
        // This page is gone: Back must not return to it
        router.replace("/");
        router.refresh();
      }
    } catch (error) {
      setError(error);
    } finally {
      setDeleting(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className={SMALL_DIALOG}>
        <DialogHeader>
          <DialogTitle className="text-xl">Delete list</DialogTitle>
          <DialogDescription>
            Delete &quot;{list?.name}&quot;? This cannot be undone. The games themselves are not
            deleted.
          </DialogDescription>
        </DialogHeader>
        <ErrorNote error={error} fallback="Failed to delete list" />
        <DialogFooter className={FOOTER}>
          <Button variant="ghost" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button variant="destructive" onClick={handleDelete} disabled={deleting}>
            {deleting ? <Loader2 className="size-4 animate-spin" /> : "Delete list"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

// ============================================================================
// Duplicate List Dialog
// ============================================================================

interface DuplicateListDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  list: ListData | null;
  onDuplicated?: (list: ListData) => void;
}

export function DuplicateListDialog({
  open,
  onOpenChange,
  list,
  onDuplicated,
}: DuplicateListDialogProps) {
  const router = useRouter();
  const [name, setName] = useState("");
  const [duplicating, setDuplicating] = useState(false);
  const [error, setError] = useState<unknown>(null);

  useResetOnOpen(open && !!list, list?.id, () => {
    // Room for the suffix within the 100 characters a name may have
    setName(`${list!.name.slice(0, 93)} (Copy)`);
    setError(null);
  });

  const handleDuplicate = async () => {
    if (!list || !name.trim()) return;
    setDuplicating(true);
    setError(null);
    try {
      const data = await apiFetch<{ collection: ListData }>(
        `/api/collections/${list.id}/duplicate`,
        { method: "POST", body: { name: name.trim() } }
      );
      onOpenChange(false);
      if (onDuplicated) {
        onDuplicated(data.collection);
      } else {
        // Default behavior: navigate to the new list using slug
        router.push(`/lists/${data.collection.slug}`);
        router.refresh();
      }
    } catch (error) {
      setError(error);
    } finally {
      setDuplicating(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent fullOnPhone className={SMALL_DIALOG}>
        <DialogHeader>
          <DialogTitle className="text-xl">Duplicate list</DialogTitle>
          <DialogDescription>
            A copy of &quot;{list?.name}&quot; with only the games that are in your main collection
            now. Games added to this list alone are left out.
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={onFormSubmit(handleDuplicate)} className="grid gap-4">
          <DialogBody>
            <div className="space-y-1.5">
              <Label htmlFor="duplicate-name">New list name</Label>
              <Input
                id="duplicate-name"
                className="h-10 max-md:h-11"
                maxLength={100}
                value={name}
                onChange={(e) => setName(e.target.value)}
              />
            </div>
            <ErrorNote error={error} fallback="Failed to duplicate list" />
          </DialogBody>
          <DialogFooter className={FOOTER}>
            <Button type="button" variant="ghost" onClick={() => onOpenChange(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={!name.trim() || duplicating}>
              {duplicating ? <Loader2 className="size-4 animate-spin" /> : "Duplicate"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

// ============================================================================
// Share List Dialog
// ============================================================================

interface ShareListDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  list: ListData | null;
  onUpdated?: () => void;
}

const ACCESS_OPTIONS = [
  { value: "private", label: "Private", help: "Only people who sign in" },
  { value: "link", label: "With the link", help: "Anyone you send the link to" },
  { value: "public", label: "Public", help: "Anyone who visits the site" },
] as const;

type Access = (typeof ACCESS_OPTIONS)[number]["value"];

interface Sharing {
  isPublic: boolean;
  token: string | null;
}

const NOT_SHARED: Sharing = { isPublic: false, token: null };

const accessOf = ({ isPublic, token }: Sharing): Access =>
  isPublic ? "public" : token ? "link" : "private";

async function readSharing(id: string): Promise<Sharing> {
  const { collection } = await apiFetch<{
    collection: { isPublic: boolean; shareToken?: string | null };
  }>(`/api/collections/${id}`);
  return { isPublic: collection.isPublic, token: collection.shareToken ?? null };
}

export function ShareListDialog({
  open,
  onOpenChange,
  list,
  onUpdated,
}: ShareListDialogProps) {
  const router = useRouter();
  // What the server holds, as far as this dialog knows
  const [stored, setStored] = useState<Sharing>(NOT_SHARED);
  // A save failed and reading the list back did too
  const [unknown, setUnknown] = useState(false);
  // What is chosen and not saved yet
  const [draft, setDraft] = useState<Access | null>(null);
  const [saving, setSaving] = useState(false);
  const [copy, setCopy] = useState<"done" | "failed" | null>(null);
  const [error, setError] = useState<unknown>(null);
  const checkedRef = useRef<HTMLInputElement>(null);
  // A read started before a save says nothing about what it stored
  const saves = useRef(0);

  const current = accessOf(stored);
  const choice = draft ?? current;
  const dirty = unknown || choice !== current;

  // Also keyed on what the server holds: a dialog reopened before the refresh
  // landed must pick the token up, or "With the link" would replace a link already sent
  const shareKey = list && `${list.id}|${list.shareToken}|${list.isPublic}`;
  useResetOnOpen(open && !!list, shareKey, () => {
    setStored({ isPublic: !!list!.isPublic, token: list!.shareToken || null });
    setUnknown(false);
    setDraft(null);
    setCopy(null);
    setError(null);
  });

  // The page's data may be old: a link made since must not show as "Private"
  const listId = list?.id;
  useEffect(() => {
    if (!open || !listId) return;
    const savesBefore = saves.current;
    let stale = false;
    readSharing(listId).then(
      (sharing) => !stale && saves.current === savesBefore && setStored(sharing),
      // What the page gave stays
      () => {}
    );
    return () => {
      stale = true;
    };
  }, [open, listId]);

  // Each step narrows access before anything widens it
  const save = async () => {
    if (!list || saving) return;
    const api = `/api/collections/${list.id}`;
    let next = stored;
    const setPublic = async (isPublic: boolean) => {
      if (next.isPublic === isPublic && !unknown) return;
      await apiFetch(api, { method: "PATCH", body: { isPublic } });
      next = { ...next, isPublic };
    };
    saves.current++;
    setSaving(true);
    setError(null);
    setCopy(null);
    try {
      await setPublic(choice === "public");
      if (choice === "link" && !next.token) {
        const data = await apiFetch<{ shareToken: string }>(`${api}/share`, { method: "POST" });
        next = { ...next, token: data.shareToken };
      }
      // Sent even with no link known here: one may have been made elsewhere
      if (choice === "private") {
        await apiFetch(`${api}/share`, { method: "DELETE" });
        next = { ...next, token: null };
      }
      setStored(next);
      setUnknown(false);
      setDraft(null);
    } catch (error) {
      setError(error);
      try {
        setStored(await readSharing(list.id));
        setUnknown(false);
        setDraft(null);
      } catch {
        setStored(next);
        setUnknown(true);
      }
    } finally {
      setSaving(false);
    }
  };

  const baseUrl = typeof window !== "undefined" ? window.location.origin : "";
  const publicUrl = list?.slug ? `${baseUrl}/lists/${list.slug}` : "";
  const shareUrl = stored.token && publicUrl ? `${publicUrl}?token=${stored.token}` : "";
  // Only ever for what is stored, never for a draft
  const url = dirty ? "" : current === "public" ? publicUrl : current === "link" ? shareUrl : "";
  const linkInput = useRef<HTMLInputElement>(null);

  const copyLink = async () => {
    try {
      await navigator.clipboard.writeText(url);
      setCopy("done");
      setTimeout(() => setCopy(null), 2000);
    } catch {
      setCopy("failed");
      linkInput.current?.select();
    }
  };

  // Wrapper for onOpenChange to trigger refresh when closing
  const handleOpenChange = (newOpen: boolean) => {
    if (!newOpen) {
      // Closing now would refresh before the change is stored
      if (saving) return;
      if (onUpdated) onUpdated();
      router.refresh();
    }
    onOpenChange(newOpen);
  };

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogContent fullOnPhone className={DIALOG} initialFocus={checkedRef}>
        <DialogHeader>
          <DialogTitle className="text-xl">Share &quot;{list?.name}&quot;</DialogTitle>
        </DialogHeader>

        <form
          onSubmit={(e) => onFormSubmit(() => (dirty ? save() : handleOpenChange(false)))(e)}
          className="grid min-w-0 gap-4"
        >
          <DialogBody>
            <fieldset className="min-w-0" aria-busy={saving}>
              <legend className="sr-only">Who can view this list</legend>
              {ACCESS_OPTIONS.map(({ value, label, help }) => (
                <label
                  key={value}
                  className="flex min-h-14 cursor-pointer items-center gap-3 rounded-lg px-3 py-2 has-checked:bg-muted"
                >
                  <input
                    ref={choice === value ? checkedRef : undefined}
                    type="radio"
                    name="list-access"
                    className="size-[18px] shrink-0 cursor-pointer accent-primary"
                    aria-label={label}
                    aria-describedby={`list-access-${value}`}
                    checked={choice === value}
                    onChange={() => {
                      if (saving) return;
                      setDraft(value);
                      setCopy(null);
                    }}
                  />
                  <span>
                    <span className="block text-sm font-medium">{label}</span>
                    <span
                      id={`list-access-${value}`}
                      className="block text-[13px] text-muted-foreground"
                    >
                      {help}
                    </span>
                  </span>
                </label>
              ))}
            </fieldset>

            <p role="status" className="text-[13px] text-muted-foreground empty:-mt-4">
              {choice === "private" && dirty && stored.token
                ? "The link will stop working for everyone who has it."
                : !dirty && current === "public" && stored.token
                  ? "A share link for this list also exists. Choose Private to turn it off."
                  : ""}
            </p>

            {url && (
              <Input
                ref={linkInput}
                value={url}
                aria-label={current === "public" ? "Public link" : "Share link"}
                readOnly
                onFocus={(e) => e.target.select()}
                className="h-10 max-md:h-11 min-w-0 font-mono"
              />
            )}
            {url && copy === "failed" && (
              <p role="alert" className="text-[13px] text-destructive">
                Could not copy. Select the link and copy it by hand.
              </p>
            )}

            {usesPlays(list?.autoRuleType) && <PlayHistoryWarning />}
          </DialogBody>
          <DialogActions>
            <ErrorNote error={error} fallback="Failed to update sharing" />
            <DialogFooter className={cn(FOOTER, "flex-row justify-between sm:justify-between")}>
              {url ? (
                <Button type="button" variant="outline" onClick={copyLink}>
                  {copy === "done" ? <Check className="size-4" /> : <Copy className="size-4" />}
                  {copy === "done" ? "Copied" : "Copy link"}
                </Button>
              ) : (
                <span className="max-md:hidden" />
              )}
              <span className="flex gap-2 max-md:contents">
                {dirty && (
                  <Button
                    type="button"
                    variant="ghost"
                    className="h-10 sm:h-9"
                    aria-disabled={saving}
                    onClick={() => handleOpenChange(false)}
                  >
                    Cancel
                  </Button>
                )}
                {/* One button for both, so focus stays on it after saving */}
                <Button type="submit" className="h-10 sm:h-9" aria-disabled={saving}>
                  {saving && <Loader2 className="size-4 animate-spin" />}
                  {dirty ? "Save" : "Done"}
                </Button>
              </span>
            </DialogFooter>
          </DialogActions>
        </form>
      </DialogContent>
    </Dialog>
  );
}
