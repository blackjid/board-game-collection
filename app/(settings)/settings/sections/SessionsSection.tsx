"use client";

import { useState, useEffect, useCallback, useRef } from "react";
import { Trash2, Users, User, Clock, Gamepad2, RefreshCw, CheckCircle, XCircle, PlayCircle, AlertTriangle } from "lucide-react";
import Image from "next/image";

import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Badge } from "@/components/ui/badge";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { ErrorNote } from "@/components/ErrorNote";
import { apiFetch } from "@/lib/api-client";
import { LoadMore } from "@/components/LoadMore";
import { appendPage, loadUpTo, type Page } from "@/lib/paging";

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
  { value: "all", label: "All Types" },
  { value: "solo", label: "Solo" },
  { value: "collaborative", label: "Collaborative" },
];
const STATUS_OPTIONS = [
  { value: "all", label: "All Status" },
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
          setSelectedIds(new Set());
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

  const handleDeleteClick = () => {
    if (selectedIds.size === 0) return;
    setDeleteError(null);
    setShowDeleteDialog(true);
  };

  const confirmDelete = async () => {
    setDeleting(true);
    setDeleteError(null);
    try {
      await apiFetch("/api/pick/sessions/admin", {
        method: "DELETE",
        body: { sessionIds: Array.from(selectedIds) },
      });
      setShowDeleteDialog(false);
      await reload(sessions.length - selectedIds.size);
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

  const getStatusBadge = (status: string) => {
    switch (status) {
      case "completed":
        return (
          <Badge variant="default" className="bg-emerald-700">
            <CheckCircle className="size-3 mr-1" />
            Completed
          </Badge>
        );
      case "active":
        return (
          <Badge variant="default" className="bg-blue-600">
            <PlayCircle className="size-3 mr-1" />
            Active
          </Badge>
        );
      case "cancelled":
        return (
          <Badge variant="secondary">
            <XCircle className="size-3 mr-1" />
            Cancelled
          </Badge>
        );
      default:
        return <Badge variant="secondary">{status}</Badge>;
    }
  };

  const getTypeBadge = (type: string) => {
    if (type === "solo") {
      return (
        <Badge variant="outline" className="text-warning border-amber-500/50">
          <User className="size-3 mr-1" />
          Solo
        </Badge>
      );
    }
    return (
      <Badge variant="outline" className="text-info border-info/50">
        <Users className="size-3 mr-1" />
        Collaborative
      </Badge>
    );
  };

  return (
    <div className="space-y-6 pb-20 lg:pb-0">
      <div>
        <h2 className="text-xl sm:text-2xl font-bold text-foreground">Pick Sessions</h2>
        <p className="text-muted-foreground text-sm mt-1">
          View and manage game picking sessions
        </p>
      </div>

      {/* Filters and Actions */}
      <Card>
        <CardHeader className="border-b border-border pb-4">
          <div className="flex flex-col sm:flex-row gap-4 sm:items-center sm:justify-between">
            <div className="flex flex-wrap gap-3">
              <Select
                items={TYPE_OPTIONS}
                value={typeFilter}
                onValueChange={(value) => {
                  if (value === null) return;
                  startLoading();
                  setTypeFilter(value);
                }}
              >
                <SelectTrigger className="w-[140px]" aria-label="Type">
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
                  setStatusFilter(value);
                }}
              >
                <SelectTrigger className="w-[140px]" aria-label="Status">
                  <SelectValue placeholder="Status" />
                </SelectTrigger>
                <SelectContent>
                  {STATUS_OPTIONS.map((o) => (
                    <SelectItem key={o.value} value={o.value}>{o.label}</SelectItem>
                  ))}
                </SelectContent>
              </Select>

              <Button variant="outline" size="icon" aria-label="Refresh sessions" onClick={() => reload(sessions.length)} disabled={loading}>
                <RefreshCw className={`size-4 ${loading ? "animate-spin" : ""}`} />
              </Button>
            </div>

            {selectedIds.size > 0 && (
              <Button
                variant="destructive"
                onClick={handleDeleteClick}
                disabled={deleting}
                className="gap-2"
              >
                <Trash2 className="size-4" />
                Delete {selectedIds.size} Selected
              </Button>
            )}
          </div>
        </CardHeader>

        <CardContent className="pt-0">
          {loading ? (
            <div className="py-12 text-center text-muted-foreground">
              Loading sessions...
            </div>
          ) : loadError ? (
            <ErrorNote
              error={loadError}
              fallback="Failed to load sessions"
              onRetry={() => reload()}
              className="mt-4"
            />
          ) : sessions.length === 0 ? (
            <div className="py-12 text-center text-muted-foreground">
              <Gamepad2 className="size-12 mx-auto mb-4 opacity-50" />
              <p>No sessions found</p>
              <p className="text-sm mt-1">Sessions will appear here after users pick games</p>
            </div>
          ) : (
            <>
              {/* Select all row */}
              <div className="flex items-center gap-3 py-3 px-2 border-b border-border">
                <Checkbox
                  checked={selectedIds.size === sessions.length && sessions.length > 0}
                  indeterminate={selectedIds.size > 0 && selectedIds.size < sessions.length}
                  onCheckedChange={toggleSelectAll}
                  aria-label="Select all sessions"
                />
                <span className="text-sm text-muted-foreground">
                  {selectedIds.size > 0
                    ? `${selectedIds.size} selected`
                    : "Select all"}
                </span>
              </div>

              {/* Session rows */}
              <div className="divide-y divide-border">
                {sessions.map((session) => (
                  <div
                    key={session.id}
                    className={`flex items-start gap-3 py-4 px-2 hover:bg-muted/50 transition-colors ${
                      selectedIds.has(session.id) ? "bg-muted/30" : ""
                    }`}
                  >
                    <Checkbox
                      checked={selectedIds.has(session.id)}
                      onCheckedChange={() => toggleSelect(session.id)}
                      aria-label={`Select session ${session.code}`}
                      className="mt-1"
                    />

                    {/* Session content */}
                    <div className="flex-1 min-w-0">
                      <div className="flex gap-3">
                        {/* Thumbnail */}
                        {session.winnerGame?.image ? (
                          <div className="size-12 sm:size-12 rounded-lg overflow-hidden bg-muted flex-shrink-0">
                            <Image
                              src={session.winnerGame.image}
                              alt={session.winnerGame.name}
                              width={48}
                              height={48}
                              className="size-full object-cover"
                            />
                          </div>
                        ) : (
                          <div className="size-12 sm:size-12 rounded-lg bg-muted flex items-center justify-center flex-shrink-0">
                            <Gamepad2 className="size-5 text-muted-foreground" />
                          </div>
                        )}

                        {/* Info */}
                        <div className="flex-1 min-w-0">
                          <div className="font-medium text-foreground truncate">
                            {session.winnerGame?.name || (
                              session.status === "active"
                                ? "In progress..."
                                : session.winnerGameId
                                  ? "Deleted game"
                                  : "No game picked"
                            )}
                          </div>

                          {/* Metadata row */}
                          <div className="text-sm text-muted-foreground mt-0.5">
                            <span className="font-mono text-xs bg-muted px-1.5 py-0.5 rounded">
                              {session.code}
                            </span>
                            <span className="ml-2">{session.hostName}</span>
                            <span className="hidden sm:inline ml-3">
                              <Users className="size-3 inline mr-1" />
                              {session.playerCount}
                            </span>
                            <span className="hidden sm:inline ml-3">
                              <Gamepad2 className="size-3 inline mr-1" />
                              {session.gameCount} games
                            </span>
                          </div>

                          {/* Badges + Date - desktop: inline, mobile: stacked */}
                          <div className="flex flex-wrap items-center gap-2 mt-2">
                            {getTypeBadge(session.type)}
                            {getStatusBadge(session.status)}

                            {/* Mobile: extra info */}
                            <span className="sm:hidden text-xs text-muted-foreground flex items-center gap-1">
                              <Users className="size-3" />
                              {session.playerCount}
                            </span>
                            <span className="sm:hidden text-xs text-muted-foreground flex items-center gap-1">
                              <Gamepad2 className="size-3" />
                              {session.gameCount}
                            </span>

                            {/* Date - always visible */}
                            <span className="text-xs text-muted-foreground flex items-center gap-1 sm:ml-auto">
                              <Clock className="size-3" />
                              <span className="sm:hidden">
                                {new Date(session.createdAt).toLocaleDateString(undefined, {
                                  month: "short",
                                  day: "numeric",
                                })}
                              </span>
                              <span className="hidden sm:inline">
                                {formatDate(session.createdAt)}
                              </span>
                            </span>
                          </div>
                        </div>
                      </div>
                    </div>
                  </div>
                ))}
              </div>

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
        </CardContent>
      </Card>

      {/* Stats Card */}
      {page && page.total > 0 && (
        <Card>
          <CardHeader>
            <CardTitle className="text-lg">Session Statistics</CardTitle>
            <CardDescription>Overview of all pick sessions</CardDescription>
          </CardHeader>
          <CardContent>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
              <div className="text-center p-4 bg-muted/50 rounded-lg">
                <div className="text-2xl font-bold text-foreground">{page.total}</div>
                <div className="text-sm text-muted-foreground">Total Sessions</div>
              </div>
              <div className="text-center p-4 bg-muted/50 rounded-lg">
                <div className="text-2xl font-bold text-warning">
                  {page.stats.solo}
                </div>
                <div className="text-sm text-muted-foreground">Solo</div>
              </div>
              <div className="text-center p-4 bg-muted/50 rounded-lg">
                <div className="text-2xl font-bold text-info">
                  {page.stats.collaborative}
                </div>
                <div className="text-sm text-muted-foreground">Collaborative</div>
              </div>
              <div className="text-center p-4 bg-muted/50 rounded-lg">
                <div className="text-2xl font-bold text-success">
                  {page.stats.completed}
                </div>
                <div className="text-sm text-muted-foreground">Completed</div>
              </div>
            </div>
          </CardContent>
        </Card>
      )}

      {/* Delete Confirmation Dialog */}
      <Dialog open={showDeleteDialog} onOpenChange={setShowDeleteDialog}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-destructive">
              <AlertTriangle className="size-5" />
              Delete Sessions
            </DialogTitle>
            <DialogDescription className="pt-2">
              Are you sure you want to delete{" "}
              <span className="font-semibold text-foreground">{selectedIds.size}</span>{" "}
              session{selectedIds.size !== 1 ? "s" : ""}? This action cannot be undone.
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
    </div>
  );
}
