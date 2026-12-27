"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Loader2, Share2, Globe, Lock, LinkIcon, Copy, Check, Trash2 } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { ErrorNote } from "@/components/ErrorNote";
import { apiFetch } from "@/lib/api-client";
import { useResetOnOpen } from "@/lib/hooks";
import { onFormSubmit } from "@/lib/utils";
import {
  BY_HAND_DRAFT,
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
  /** "automatic" for a smart list */
  type?: string;
  autoRuleType?: string | null;
  autoRuleConfig?: string | null;
}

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
  const [draft, setDraft] = useState(BY_HAND_DRAFT);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const rule = draftRule(draft);
  const incomplete = draft.type !== BY_HAND_DRAFT.type && !rule;

  // Reset form when dialog opens
  useResetOnOpen(open, null, () => {
    setName("");
    setDescription("");
    setIsPublic(false);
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
          ...(rule && { rule }),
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
      <DialogContent className="max-h-[calc(100dvh-2rem)] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Create New List</DialogTitle>
          <DialogDescription>
            Create a curated list of games for a specific purpose.
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={onFormSubmit(handleCreate)} className="grid gap-4">
          <div className="space-y-4 py-4">
            <div className="space-y-2">
              <Label htmlFor="create-name">Name</Label>
              <Input
                id="create-name"
                maxLength={100}
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g., Vacation Games, Kids Favorites"
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="create-description">Description (optional)</Label>
              <Input
                id="create-description"
                maxLength={2000}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="What is this list for?"
              />
            </div>
            <SmartRuleFields draft={draft} onChange={setDraft} allowByHand />
            <div className="flex items-center justify-between space-x-2">
              <div className="space-y-0.5">
                <Label htmlFor="create-public">Public</Label>
                <p className="text-xs text-muted-foreground">
                  Allow anyone with the link to view this list
                </p>
              </div>
              <Switch
                id="create-public"
                checked={isPublic}
                onCheckedChange={setIsPublic}
              />
            </div>
            {isPublic && usesPlays(draft.type) && <PlayHistoryWarning />}
          </div>
          <ErrorNote error={error} fallback="Failed to create list" />
          <DialogFooter>
            <Button type="button" variant="ghost" onClick={() => onOpenChange(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={!name.trim() || incomplete || saving}>
              {saving ? <Loader2 className="size-4 animate-spin" /> : "Create"}
            </Button>
          </DialogFooter>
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
    setError(null);
  });

  const handleSave = async () => {
    if (!list || !name.trim() || incomplete) return;

    const changes: { name?: string; description?: string | null; rule?: object } = {};
    if (name.trim() !== initial.name) changes.name = name.trim();
    if (description.trim() !== initial.description) {
      changes.description = description.trim() || null;
    }
    if (rule && JSON.stringify(rule) !== initial.rule) changes.rule = rule;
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
      // If the slug changed and we're on the list page, redirect to the new URL
      if (data.collection.slug && data.collection.slug !== list.slug) {
        router.push(`/lists/${data.collection.slug}`);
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
      <DialogContent className="max-h-[calc(100dvh-2rem)] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Edit List</DialogTitle>
          <DialogDescription>
            Update the details of this list.
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={onFormSubmit(handleSave)} className="grid gap-4">
          <div className="space-y-4 py-4">
            <div className="space-y-2">
              <Label htmlFor="edit-name">Name</Label>
              <Input
                id="edit-name"
                maxLength={100}
                value={name}
                onChange={(e) => setName(e.target.value)}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="edit-description">Description (optional)</Label>
              <Input
                id="edit-description"
                maxLength={2000}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
              />
            </div>
            {isSmart && <SmartRuleFields draft={draft} onChange={setDraft} />}
            {(list?.isPublic || list?.shareToken) && isSmart && usesPlays(draft.type) && (
              <PlayHistoryWarning />
            )}
          </div>
          <ErrorNote error={error} fallback="Failed to update list" />
          <DialogFooter>
            <Button type="button" variant="ghost" onClick={() => onOpenChange(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={!name.trim() || incomplete || saving}>
              {saving ? <Loader2 className="size-4 animate-spin" /> : "Save"}
            </Button>
          </DialogFooter>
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
      onOpenChange(false);
      if (onDeleted) {
        onDeleted();
      } else {
        // Default behavior: navigate to home
        router.push("/");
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
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Delete List</DialogTitle>
          <DialogDescription>
            Are you sure you want to delete &quot;{list?.name}&quot;? This action
            cannot be undone. The games themselves will not be deleted.
          </DialogDescription>
        </DialogHeader>
        <ErrorNote error={error} fallback="Failed to delete list" />
        <DialogFooter>
          <Button variant="ghost" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button variant="destructive" onClick={handleDelete} disabled={deleting}>
            {deleting ? <Loader2 className="size-4 animate-spin" /> : "Delete"}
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
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Duplicate List</DialogTitle>
          <DialogDescription>
            Create a copy of &quot;{list?.name}&quot; with only games from your main collection.
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={onFormSubmit(handleDuplicate)} className="grid gap-4">
          <div className="space-y-4 py-4">
            <div className="space-y-2">
              <Label htmlFor="duplicate-name">New List Name</Label>
              <Input
                id="duplicate-name"
                maxLength={100}
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Name for the duplicated list"
              />
            </div>
            <div className="text-xs text-muted-foreground bg-muted/50 p-3 rounded-lg">
              <p>
                Only games that are currently in your main collection will be copied.
                Games added ad-hoc to this list will not be included.
              </p>
            </div>
          </div>
          <ErrorNote error={error} fallback="Failed to duplicate list" />
          <DialogFooter>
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

const VISIBILITY_OPTIONS = [
  { value: "private", Icon: Lock, text: "Private - Only you and people with the link" },
  { value: "public", Icon: Globe, text: "Public - Anyone can view" },
].map(({ value, Icon, text }) => ({
  value,
  label: (
    <div className="flex items-center gap-2">
      <Icon className="size-4" />
      <span>{text}</span>
    </div>
  ),
}));

export function ShareListDialog({
  open,
  onOpenChange,
  list,
  onUpdated,
}: ShareListDialogProps) {
  const router = useRouter();
  const [shareToken, setShareToken] = useState<string | null>(null);
  const [isPublic, setIsPublic] = useState(false);
  const [generatingToken, setGeneratingToken] = useState(false);
  const [updatingVisibility, setUpdatingVisibility] = useState(false);
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState<unknown>(null);

  // Also keyed on what the server holds: a dialog reopened before the refresh
  // landed must pick the token up, or "Generate" would replace a link already sent
  const shareKey = list && `${list.id}|${list.shareToken}|${list.isPublic}`;
  useResetOnOpen(open && !!list, shareKey, () => {
    setShareToken(list!.shareToken || null);
    setIsPublic(list!.isPublic || false);
    setCopied(false);
    setError(null);
  });

  const updateVisibility = async (newIsPublic: boolean) => {
    if (!list) return;
    setUpdatingVisibility(true);
    setError(null);
    try {
      await apiFetch(`/api/collections/${list.id}`, {
        method: "PATCH",
        body: { isPublic: newIsPublic },
      });
      setIsPublic(newIsPublic);
      // Note: Don't refresh here - it will refresh when dialog closes
      // This prevents flickering as the useEffect would reset state with stale data
    } catch (error) {
      setError(error);
    } finally {
      setUpdatingVisibility(false);
    }
  };

  const generateShareToken = async () => {
    if (!list) return;
    setGeneratingToken(true);
    setError(null);
    try {
      const data = await apiFetch<{ shareToken: string }>(
        `/api/collections/${list.id}/share`,
        { method: "POST" }
      );
      setShareToken(data.shareToken);
    } catch (error) {
      setError(error);
    } finally {
      setGeneratingToken(false);
    }
  };

  const removeShareToken = async () => {
    if (!list) return;
    setError(null);
    try {
      await apiFetch(`/api/collections/${list.id}/share`, { method: "DELETE" });
      setShareToken(null);
    } catch (error) {
      setError(error);
    }
  };

  const copyLink = (url: string) => {
    navigator.clipboard.writeText(url);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  // For both public and private lists with share token, use slug-based URLs
  const baseUrl = typeof window !== "undefined" ? window.location.origin : "";
  const listSlug = list?.slug;
  
  // Public URL uses the slug
  const publicUrl = listSlug ? `${baseUrl}/lists/${listSlug}` : "";
  
  // Share URL adds the token as a query param
  const shareUrl = shareToken && listSlug
    ? `${baseUrl}/lists/${listSlug}?token=${shareToken}`
    : "";

  // Wrapper for onOpenChange to trigger refresh when closing
  const handleOpenChange = (newOpen: boolean) => {
    if (!newOpen) {
      // Dialog is closing - refresh data
      if (onUpdated) onUpdated();
      router.refresh();
    }
    onOpenChange(newOpen);
  };

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogContent className="max-h-[calc(100dvh-2rem)] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-3">
            <div className="size-10 rounded-full bg-primary/20 flex items-center justify-center">
              <Share2 className="size-5 text-primary" />
            </div>
            Sharing Settings
          </DialogTitle>
          <DialogDescription>
            Manage access to &quot;{list?.name}&quot;
          </DialogDescription>
        </DialogHeader>

        <div className="min-w-0 space-y-4">
          {/* Visibility Toggle */}
          <div className="space-y-2">
            <Label htmlFor="visibility">List Visibility</Label>
            <Select
              items={VISIBILITY_OPTIONS}
              value={isPublic ? "public" : "private"}
              onValueChange={(value) => value !== null && updateVisibility(value === "public")}
              disabled={updatingVisibility}
            >
              <SelectTrigger id="visibility" className="w-full min-w-0">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {VISIBILITY_OPTIONS.map((o) => (
                  <SelectItem key={o.value} value={o.value}>
                    {o.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          {/* Public Mode */}
          {isPublic ? (
            <div className="space-y-4">
              <div className="bg-emerald-500/10 rounded-lg p-4 space-y-2">
                <div className="flex items-center gap-2">
                  <Globe className="size-4 text-success" />
                  <span className="text-sm font-medium">Public List</span>
                </div>
                <p className="text-xs text-muted-foreground">
                  This list is visible to everyone. Anyone can access it without logging in.
                </p>
              </div>

              <div className="space-y-3">
                <Label>Public Link</Label>
                <div className="flex gap-2">
                  <Input
                    value={publicUrl}
                    aria-label="Public link"
                    readOnly
                    className="font-mono text-sm"
                  />
                  <Button variant="outline" onClick={() => copyLink(publicUrl)}>
                    {copied ? (
                      <>
                        <Check className="size-4" />
                        Copied
                      </>
                    ) : (
                      <>
                        <Copy className="size-4" />
                        Copy
                      </>
                    )}
                  </Button>
                </div>
              </div>
            </div>
          ) : (
            /* Private Mode */
            <div className="space-y-4">
              <div className="bg-amber-500/10 rounded-lg p-4 space-y-2">
                <div className="flex items-center gap-2">
                  <Lock className="size-4 text-warning" />
                  <span className="text-sm font-medium">Private List</span>
                </div>
                <p className="text-xs text-muted-foreground">
                  This list is private. Generate a secret link to share it with specific people.
                </p>
              </div>

              {shareToken ? (
                <div className="space-y-3">
                  <Label>Secret Share Link</Label>
                  <div className="flex gap-2">
                    <Input
                      value={shareUrl}
                      aria-label="Share link"
                      readOnly
                      className="font-mono text-sm"
                    />
                    <Button variant="outline" onClick={() => copyLink(shareUrl)}>
                      {copied ? (
                        <>
                          <Check className="size-4" />
                          Copied
                        </>
                      ) : (
                        <>
                          <Copy className="size-4" />
                          Copy
                        </>
                      )}
                    </Button>
                  </div>
                  <p className="text-xs text-muted-foreground">
                    Anyone with this link can view the list without logging in
                  </p>
                </div>
              ) : (
                <div className="text-center py-6">
                  <p className="text-muted-foreground text-sm mb-4">
                    No share link generated yet
                  </p>
                  <Button
                    onClick={generateShareToken}
                    disabled={generatingToken}
                    className="gap-2"
                  >
                    {generatingToken ? (
                      <>
                        <Loader2 className="size-4 animate-spin" />
                        Generating...
                      </>
                    ) : (
                      <>
                        <LinkIcon className="size-4" />
                        Generate Share Link
                      </>
                    )}
                  </Button>
                </div>
              )}
            </div>
          )}
        </div>

        {usesPlays(list?.autoRuleType) && <PlayHistoryWarning />}

        <ErrorNote error={error} fallback="Failed to update sharing" />

        <DialogFooter className="flex-col sm:flex-row gap-2">
          {!isPublic && shareToken && (
            <Button
              variant="outline"
              onClick={removeShareToken}
              className="gap-2"
            >
              <Trash2 className="size-4" />
              Disable Share Link
            </Button>
          )}
          <Button onClick={() => handleOpenChange(false)}>
            Done
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
