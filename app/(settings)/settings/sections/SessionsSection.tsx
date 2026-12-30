"use client";

import { useState, useEffect, useCallback, useRef } from "react";
import { Trash2, Gamepad2, RefreshCw, CheckCircle, XCircle, PlayCircle, AlertTriangle, ListFilter } from "lucide-react";

import { Button } from "@/components/ui/button";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { DropdownMenuItem } from "@/components/ui/dropdown-menu";
import { ErrorNote } from "@/components/ErrorNote";
import { GameThumbnail } from "@/components/GameThumbnail";
import { apiFetch } from "@/lib/api-client";
import { cn, counted } from "@/lib/utils";
import { LoadMore } from "@/components/LoadMore";
import { appendPage, loadUpTo, type Page } from "@/lib/paging";
import { ListMenu, ListRow } from "../ListRow";
import { listFocusTarget, SettingsPage } from "../SettingsPage";

interface SessionData {
  id: string;
  code: string;
  type: "solo" | "collaborative";
  hostName: string;
  status: "active" | "completed" | "cancelled";
  createdAt: string;
  completedAt: string | null;
  winnerGameId: string | null;  // The picked game's ID
  winnerGame: {                 // The picked game details
    id: string;
    name: string;
    image: string | null;
  } | null;
  playerCount: number;
  gameCount: number;
  voteCount: number;
}

type SessionPage = Page<SessionData> & {
  stats: { solo: number; collaborative: number; completed: number };
};

const PAGE_SIZE = 50;

const TYPE_OPTIONS = [
  { value: "all", label: "All types" },
  { value: "solo", label: "Solo" },
  { value: "collaborative", label: "Collaborative" },
];
const STATUS_OPTIONS = [
  { value: "all", label: "All status" },
  { value: "completed", label: "Completed" },
  { value: "active", label: "Active" },
  { value: "cancelled", label: "Cancelled" },
];

export function SessionsSection() {
  const [page, setPage] = useState<SessionPage | null>(null);
  const sessions = page?.items ?? [];
  const [loadingMore, setLoadingMore] = useState(false);
  const [moreError, setMoreError] = useState<unknown>(null);
  // Only the latest request may write (filters can change under a slow one)
  const generation = useRef(0);
  const [loading, setLoading] = useState(true);
  const [deleting, setDeleting] = useState(false);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [showDeleteDialog, setShowDeleteDialog] = useState(false);
  // What the dialog deletes: the selection, or one row
  const [toDelete, setToDelete] = useState<string[]>([]);
  const deleted = useRef(false);
  const [loadError, setLoadError] = useState<unknown>(null);
  const [deleteError, setDeleteError] = useState<unknown>(null);

  // Filters
  const [typeFilter, setTypeFilter] = useState<string>("all");
  const [statusFilter, setStatusFilter] = useState<string>("all");

  const fetchPage = useCallback(
    async (cursor: string | null, limit: number): Promise<SessionPage> => {
      const params = new URLSearchParams({ limit: String(limit) });
      if (typeFilter !== "all") params.set("type", typeFilter);
      if (statusFilter !== "all") params.set("status", statusFilter);
      if (cursor) params.set("cursor", cursor);

      const { sessions, ...data } = await apiFetch<
        Omit<SessionPage, "items"> & { sessions: SessionData[] }
      >(`/api/pick/sessions/admin?${params}`);
      return { ...data, items: sessions };
    },
    [typeFilter, statusFilter]
  );

  // `count` keeps as many sessions on screen as there were.
  // Call startLoading() first (the first load starts out loading).
  const fetchSessions = useCallback(
    (count: number = PAGE_SIZE) => {
      const current = ++generation.current;
      return fetchPage(null, PAGE_SIZE)
        .then(async (first) => {
          let all = first;
          try {
            all = (await loadUpTo(first, count, PAGE_SIZE, fetchPage)) as SessionPage;
          } catch (error) {
            // Later pages failed: the fresh first page still beats stale rows
            if (current === generation.current) setMoreError(error);
          }
          if (current !== generation.current) return;
          setPage(all);
          // Keep what is still listed ticked
          setSelectedIds((prev) => new Set(all.items.map((s) => s.id).filter((id) => prev.has(id))));
          setLoadError(null);
        })
        .catch((error) => {
          if (current === generation.current) setLoadError(error);
        })
        .finally(() => {
          if (current === generation.current) setLoading(false);
        });
    },
    [fetchPage]
  );

  const startLoading = () => {
    setLoading(true);
    setLoadingMore(false);
    setMoreError(null);
  };

  const reload = (count?: number) => {
    startLoading();
    return fetchSessions(count);
  };

  useEffect(() => {
    fetchSessions();
  }, [fetchSessions]);

  const loadMore = async () => {
    if (!page?.nextCursor) return;
    const current = ++generation.current;
    setLoadingMore(true);
    setMoreError(null);
    try {
      const next = await fetchPage(page.nextCursor, PAGE_SIZE);
      if (current !== generation.current) return;
      setPage({ ...next, items: appendPage(page.items, next.items) });
    } catch (error) {
      if (current === generation.current) setMoreError(error);
    } finally {
      if (current === generation.current) setLoadingMore(false);
    }
  };

  const toggleSelect = (id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) {
        next.delete(id);
      } else {
        next.add(id);
      }
      return next;
    });
  };

  const toggleSelectAll = () => {
    if (selectedIds.size === sessions.length) {
      setSelectedIds(new Set());
    } else {
      setSelectedIds(new Set(sessions.map((s) => s.id)));
    }
  };

  const askToDelete = (ids: string[]) => {
    if (ids.length === 0) return;
    setToDelete(ids);
    deleted.current = false;
    setDeleteError(null);
    setShowDeleteDialog(true);
  };

  const confirmDelete = async () => {
    setDeleting(true);
    setDeleteError(null);
    try {
      await apiFetch("/api/pick/sessions/admin", {
        method: "DELETE",
        body: { sessionIds: toDelete },
      });
      deleted.current = true;
      setShowDeleteDialog(false);
      // Deleted rows go at once; the rest stay on screen while refetching
      const gone = new Set(toDelete);
      setPage(page && { ...page, items: page.items.filter((s) => !gone.has(s.id)) });
      setSelectedIds((prev) => new Set([...prev].filter((id) => !gone.has(id))));
      setLoadingMore(false);
      setMoreError(null);
      await fetchSessions(sessions.length - gone.size);
    } catch (error) {
      setDeleteError(error);
    } finally {
      setDeleting(false);
    }
  };

  const formatDate = (dateString: string) => {
    const date = new Date(dateString);
    return date.toLocaleDateString(undefined, {
      year: "numeric",
      month: "short",
      day: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    });
  };

  const getStatus = (status: string) => {
    const [Icon, label, color] =
      status === "completed"
        ? [CheckCircle, "Completed", "text-success"]
        : status === "active"
          ? [PlayCircle, "Active", "text-info"]
          : status === "cancelled"
            ? [XCircle, "Cancelled", ""]
            : [null, status, ""];
    return (
      <span className={cn("inline-flex items-center gap-1", color)}>
        {Icon && <Icon className="size-3.5" />}
        {label}
      </span>
    );
  };

  const activeFilters = [typeFilter, statusFilter].filter((value) => value !== "all").length;
  const shown = !loading && !loadError;

  return (
    <SettingsPage
      title="Pick sessions"
      count={shown ? page?.total : undefined}
      description={
        shown && page && page.total > 0
          ? `${page.stats.solo} solo · ${page.stats.collaborative} collaborative · ${page.stats.completed} completed`
          : "Game picking sessions, newest first."
      }
      selection={{
        count: shown ? selectedIds.size : 0,
        total: sessions.length,
        disabled: deleting,
        onToggleAll: toggleSelectAll,
        onClear: () => setSelectedIds(new Set()),
        actions: (
          <Button
            variant="destructive"
            size="sm"
            className="max-sm:w-10"
            aria-label={`Delete ${selectedIds.size} selected`}
            onClick={() => askToDelete([...selectedIds])}
            disabled={deleting}
          >
            <Trash2 className="size-4" />
            <span className="max-sm:hidden">Delete {selectedIds.size} selected</span>
          </Button>
        ),
      }}
      actions={
        <>
          <Popover>
            <PopoverTrigger
              render={<Button variant="outline" className="max-sm:h-10 max-sm:min-w-10 max-sm:px-2" />}
              aria-label={activeFilters ? `Filter (${activeFilters} active)` : "Filter"}
            >
              <ListFilter className="size-4" />
              <span className="max-sm:hidden">Filter</span>
              {activeFilters > 0 && <span className="text-muted-foreground">{activeFilters}</span>}
            </PopoverTrigger>
            <PopoverContent align="end" className="w-52 space-y-3">
              <Select
                items={TYPE_OPTIONS}
                value={typeFilter}
                onValueChange={(value) => {
                  if (value === null) return;
                  startLoading();
                  setSelectedIds(new Set());
                  setTypeFilter(value);
                }}
              >
                <SelectTrigger className="w-full" aria-label="Type">
                  <SelectValue placeholder="Type" />
                </SelectTrigger>
                <SelectContent>
                  {TYPE_OPTIONS.map((o) => (
                    <SelectItem key={o.value} value={o.value}>{o.label}</SelectItem>
                  ))}
                </SelectContent>
              </Select>

              <Select
                items={STATUS_OPTIONS}
                value={statusFilter}
                onValueChange={(value) => {
                  if (value === null) return;
                  startLoading();
                  setSelectedIds(new Set());
                  setStatusFilter(value);
                }}
              >
                <SelectTrigger className="w-full" aria-label="Status">
                  <SelectValue placeholder="Status" />
                </SelectTrigger>
                <SelectContent>
                  {STATUS_OPTIONS.map((o) => (
                    <SelectItem key={o.value} value={o.value}>{o.label}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </PopoverContent>
          </Popover>
          <Button
            variant="ghost"
            size="icon"
            className="max-md:hidden"
            aria-label="Refresh sessions"
            onClick={() => reload(sessions.length)}
            disabled={loading}
          >
            <RefreshCw className={cn("size-4", loading && "motion-safe:animate-spin")} />
          </Button>
          {shown && sessions.length > 0 && (
            <ListMenu onSelectAll={() => setSelectedIds(new Set(sessions.map((s) => s.id)))}>
              <DropdownMenuItem className="md:hidden" onClick={() => reload(sessions.length)} disabled={loading}>
                <RefreshCw className="size-4" />
                Refresh
              </DropdownMenuItem>
            </ListMenu>
          )}
        </>
      }
    >
      {loading ? (
        <p className="appear-late py-12 text-center text-muted-foreground">Loading sessions...</p>
      ) : loadError ? (
        <ErrorNote error={loadError} fallback="Failed to load sessions" onRetry={() => reload()} />
      ) : sessions.length === 0 ? (
        <div className="border-t py-12 text-center text-muted-foreground">
          <p>No sessions found</p>
          <p className="mt-1 text-sm">They appear here once someone picks a game</p>
        </div>
      ) : (
        <>
          {sessions.map((session) => (
            <ListRow
              key={session.id}
              leading={
                <GameThumbnail
                  src={session.winnerGame?.image ?? null}
                  alt={session.winnerGame?.name ?? ""}
                  size="sm"
                  fallbackIcon={<Gamepad2 className="size-full" />}
                />
              }
              name={
                <span className="truncate">
                  {session.winnerGame?.name ||
                    (session.status === "active"
                      ? "In progress..."
                      : session.winnerGameId
                        ? "Deleted game"
                        : "No game picked")}
                </span>
              }
              details={
                <>
                  <p className="break-words">
                    <span className="font-mono text-xs">{session.code}</span> · {session.hostName} ·{" "}
                    {session.type === "solo" ? "Solo" : "Collaborative"}
                    {/* A line of its own on a phone, never broken at a dot */}
                    <span className="max-sm:hidden"> · </span>
                    <span className="max-sm:block">
                      {counted(session.playerCount, "player")} · {counted(session.gameCount, "game")}
                    </span>
                  </p>
                  {/* Their columns do not fit a phone */}
                  <p className="flex gap-2 sm:hidden">
                    {getStatus(session.status)}
                    <span>
                      {new Date(session.createdAt).toLocaleDateString(undefined, {
                        month: "short",
                        day: "numeric",
                      })}
                    </span>
                  </p>
                </>
              }
              meta={
                <div className="text-right max-sm:hidden">
                  <p>{getStatus(session.status)}</p>
                  <p className="text-[13px]">{formatDate(session.createdAt)}</p>
                </div>
              }
              select={{
                label: `Select session ${session.code}`,
                checked: selectedIds.has(session.id),
                selecting: selectedIds.size > 0,
                onToggle: () => toggleSelect(session.id),
              }}
              menuLabel={`Actions for session ${session.code}`}
              actions={(Item) => (
                <Item className="text-destructive focus:text-destructive" onClick={() => askToDelete([session.id])}>
                  <Trash2 className="size-4" />
                  Delete
                </Item>
              )}
            />
          ))}

          {page && (
            <LoadMore
              shown={sessions.length}
              total={page.total}
              noun="sessions"
              hasMore={!!page.nextCursor}
              loading={loadingMore}
              error={moreError}
              onLoadMore={loadMore}
            />
          )}
        </>
      )}

      {/* Delete Confirmation Dialog */}
      <Dialog open={showDeleteDialog} onOpenChange={setShowDeleteDialog}>
        <DialogContent
          className="sm:max-w-md"
          // After a delete, what opened it is gone
          finalFocus={() => (deleted.current && listFocusTarget()) || true}
        >
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-destructive">
              <AlertTriangle className="size-5" />
              Delete sessions
            </DialogTitle>
            <DialogDescription className="pt-2">
              Are you sure you want to delete{" "}
              <span className="font-semibold text-foreground">{toDelete.length}</span>{" "}
              session{toDelete.length !== 1 ? "s" : ""}? This action cannot be undone.
            </DialogDescription>
          </DialogHeader>
          <ErrorNote error={deleteError} fallback="Failed to delete sessions" />
          <DialogFooter className="gap-2 sm:gap-0">
            <Button
              variant="outline"
              onClick={() => setShowDeleteDialog(false)}
              disabled={deleting}
            >
              Cancel
            </Button>
            <Button
              variant="destructive"
              onClick={confirmDelete}
              disabled={deleting}
              className="gap-2"
            >
              {deleting ? (
                <>
                  <RefreshCw className="size-4 animate-spin" />
                  Deleting...
                </>
              ) : (
                <>
                  <Trash2 className="size-4" />
                  Delete
                </>
              )}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </SettingsPage>
  );
}
