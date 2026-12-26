"use client";

import { useState, useEffect, useCallback } from "react";
import { Trash2, Edit, UserPlus, ChevronDown, Merge, MoreVertical } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Checkbox } from "@/components/ui/checkbox";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
  DropdownMenuSeparator,
} from "@/components/ui/dropdown-menu";
import {
  ContextMenu,
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuTrigger,
  ContextMenuSeparator,
} from "@/components/ui/context-menu";
import { useRowSelection } from "@/components/ui/multi-select";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { cn, onFormSubmit } from "@/lib/utils";
import type { PlayerData } from "@/types/player";
import { ErrorNote } from "@/components/ErrorNote";
import { useConfirm } from "@/components/useConfirm";
import { apiFetch, settleEach } from "@/lib/api-client";
import { toastError } from "@/lib/toast-error";

export function PlayersSection() {
  const [players, setPlayers] = useState<PlayerData[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<unknown>(null);
  const [showPlayerModal, setShowPlayerModal] = useState(false);
  const [editingPlayer, setEditingPlayer] = useState<PlayerData | null>(null);
  const [playerFormData, setPlayerFormData] = useState({
    displayName: "",
    firstName: "",
    lastName: "",
  });
  const [savingPlayer, setSavingPlayer] = useState(false);
  const [playerError, setPlayerError] = useState<unknown>("");
  const [confirm, confirmDialog] = useConfirm();
  const [bulkRunning, setBulkRunning] = useState(false);
  const [mergeSource, setMergeSource] = useState<PlayerData | null>(null);
  const [mergeTargetId, setMergeTargetId] = useState("");
  const [merging, setMerging] = useState(false);
  const [mergeError, setMergeError] = useState<unknown>(null);

  // Row selection for bulk actions
  const {
    selectedCount,
    toggleItem,
    toggleAll,
    clearSelection,
    setSelection,
    isSelected,
    allSelected,
    someSelected,
    selectedItems,
  } = useRowSelection({
    items: players,
    getItemId: (player) => player.id,
  });

  const fetchPlayers = useCallback(async () => {
    try {
      const data = await apiFetch<{ players: PlayerData[] }>("/api/players");
      setPlayers(data.players);
      setLoadError(null);
    } catch (error) {
      setLoadError(error);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchPlayers();
  }, [fetchPlayers]);

  const handleOpenPlayerModal = (player?: PlayerData) => {
    if (player) {
      setEditingPlayer(player);
      setPlayerFormData({
        displayName: player.displayName,
        firstName: player.firstName || "",
        lastName: player.lastName || "",
      });
    } else {
      setEditingPlayer(null);
      setPlayerFormData({ displayName: "", firstName: "", lastName: "" });
    }
    setPlayerError("");
    setShowPlayerModal(true);
  };

  const handleSavePlayer = async () => {
    setSavingPlayer(true);
    setPlayerError("");

    try {
      if (editingPlayer) {
        await apiFetch(`/api/players/${editingPlayer.id}`, {
          method: "PATCH",
          body: {
            displayName: playerFormData.displayName || undefined,
            // null clears the name
            firstName: playerFormData.firstName.trim() || null,
            lastName: playerFormData.lastName.trim() || null,
          },
        });
      } else {
        if (!playerFormData.displayName) {
          setPlayerError("Display name is required");
          return;
        }

        await apiFetch("/api/players", {
          method: "POST",
          body: {
            displayName: playerFormData.displayName,
            firstName: playerFormData.firstName || undefined,
            lastName: playerFormData.lastName || undefined,
          },
        });
      }

      await fetchPlayers();
      setShowPlayerModal(false);
    } catch (error) {
      setPlayerError(error);
    } finally {
      setSavingPlayer(false);
    }
  };

  const handleDeletePlayer = async (playerId: string) => {
    const confirmed = await confirm({
      title: "Delete player?",
      description: "Are you sure you want to delete this player? This will not delete associated plays.",
      confirmLabel: "Delete",
      destructive: true,
    });
    if (!confirmed) return;

    try {
      await apiFetch(`/api/players/${playerId}`, { method: "DELETE" });
      await fetchPlayers();
    } catch (error) {
      toastError(error, "Failed to delete player");
    }
  };

  const openMerge = (player: PlayerData) => {
    setMergeSource(player);
    setMergeTargetId("");
    setMergeError(null);
  };

  const playsLabel = (count = 0) => `${count} play${count === 1 ? "" : "s"}`;

  // Names can repeat: tell same-named players apart
  const playerLabel = (player: PlayerData) => {
    const fullName = [player.firstName, player.lastName].filter(Boolean).join(" ");
    return fullName ? `${player.displayName} (${fullName})` : player.displayName;
  };

  const handleMerge = async () => {
    const target = players.find((p) => p.id === mergeTargetId);
    if (!mergeSource || !target) return;

    const from = playerLabel(mergeSource);
    const into = playerLabel(target);
    const confirmed = await confirm({
      title: `Merge ${from} into ${into}?`,
      description: `${playsLabel(mergeSource.playCount)} will move from ${from} to ${into}, then ${from} is deleted. This cannot be undone.`,
      confirmLabel: "Merge",
      destructive: true,
    });
    if (!confirmed) return;

    setMerging(true);
    setMergeError(null);
    try {
      await apiFetch(`/api/players/${mergeSource.id}/merge`, {
        method: "POST",
        body: { intoId: target.id },
      });
      setMergeSource(null);
      clearSelection();
      await fetchPlayers();
    } catch (error) {
      setMergeError(error);
    } finally {
      setMerging(false);
    }
  };

  // Bulk actions
  const handleBulkDelete = async () => {
    const confirmed = await confirm({
      title: "Delete players?",
      description: `Are you sure you want to delete ${selectedCount} player(s)? This will not delete associated plays.`,
      confirmLabel: "Delete",
      destructive: true,
    });
    if (!confirmed) return;

    setBulkRunning(true);
    const { failed, error } = await settleEach(selectedItems, (player) =>
      apiFetch(`/api/players/${player.id}`, { method: "DELETE" })
    );
    // What failed stays selected, for a retry
    setSelection(failed.map((player) => player.id));
    if (failed.length) toastError(error, `${failed.length} of ${selectedItems.length} failed`);
    await fetchPlayers();
    setBulkRunning(false);
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center py-12">
        <div className="text-muted-foreground">Loading players...</div>
      </div>
    );
  }

  if (loadError) {
    return (
      <ErrorNote
        error={loadError}
        fallback="Failed to load players"
        onRetry={() => {
          setLoading(true);
          fetchPlayers();
        }}
      />
    );
  }

  return (
    <div className="space-y-6 pb-20 lg:pb-0">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-xl sm:text-2xl font-bold text-foreground">Players</h2>
          <p className="text-muted-foreground text-sm mt-1">
            Manage player information and track play statistics
          </p>
        </div>
        <Button onClick={() => handleOpenPlayerModal()}>
          <UserPlus className="size-4" />
          Add Player
        </Button>
      </div>

      <Card className="gap-0">
        <CardHeader className="border-b border-border">
          <CardTitle className="text-lg">{players.length} Players</CardTitle>
        </CardHeader>

        <CardContent className="p-0">
          {/* Select All Header with Bulk Actions */}
          {players.length > 0 && (
            <div className={cn(
              "px-3 sm:px-4 h-12 border-b border-border flex items-center gap-3 sm:gap-4",
              selectedCount > 0 ? "bg-primary/10" : "bg-muted/30"
            )}>
              <Checkbox
                checked={someSelected ? "indeterminate" : allSelected}
                onCheckedChange={toggleAll}
                disabled={bulkRunning}
                aria-label="Select all"
              />
              <span className="text-xs text-muted-foreground flex-1">
                {selectedCount > 0
                  ? `${selectedCount} player${selectedCount !== 1 ? "s" : ""} selected`
                  : allSelected ? "Deselect all" : "Select all"}
              </span>
              {selectedCount > 0 && (
                <div className="flex items-center gap-2">
                  <DropdownMenu>
                    <DropdownMenuTrigger asChild>
                      <Button variant="outline" size="sm" disabled={bulkRunning}>
                        Actions
                        <ChevronDown className="size-4" />
                      </Button>
                    </DropdownMenuTrigger>
                    <DropdownMenuContent align="end">
                      <DropdownMenuItem
                        className="text-destructive focus:text-destructive"
                        onClick={handleBulkDelete}
                      >
                        <Trash2 className="size-4" />
                        Delete Selected
                      </DropdownMenuItem>
                    </DropdownMenuContent>
                  </DropdownMenu>
                  <Button variant="ghost" size="sm" onClick={clearSelection} disabled={bulkRunning}>
                    Clear
                  </Button>
                </div>
              )}
            </div>
          )}

          <div className="divide-y divide-border">
            {players.map((player) => {
              // Actions component for both context menu and dropdown
              const PlayerActions = ({ asContext = false }: { asContext?: boolean }) => {
                const MenuItem = asContext ? ContextMenuItem : DropdownMenuItem;
                const MenuSeparator = asContext ? ContextMenuSeparator : DropdownMenuSeparator;

                return (
                  <>
                    <MenuItem onClick={() => handleOpenPlayerModal(player)}>
                      <Edit className="size-4" />
                      Edit
                    </MenuItem>
                    {players.length > 1 && (
                      <MenuItem onClick={() => openMerge(player)}>
                        <Merge className="size-4" />
                        Merge into…
                      </MenuItem>
                    )}
                    <MenuSeparator />
                    <MenuItem
                      className="text-destructive focus:text-destructive"
                      onClick={() => handleDeletePlayer(player.id)}
                    >
                      <Trash2 className="size-4" />
                      Delete
                    </MenuItem>
                  </>
                );
              };

              return (
                <ContextMenu key={player.id}>
                  <ContextMenuTrigger asChild>
                    <div
                      className={cn(
                        "p-3 sm:p-4 flex items-center gap-3 sm:gap-4 hover:bg-muted/50 transition-colors cursor-default",
                        isSelected(player.id) && "bg-primary/5"
                      )}
                    >
                      {/* Checkbox */}
                      <Checkbox
                        checked={isSelected(player.id)}
                        onCheckedChange={() => toggleItem(player.id)}
                        disabled={bulkRunning}
                        aria-label={`Select ${player.displayName}`}
                      />

                      <Avatar className="size-10 bg-secondary flex-shrink-0">
                        <AvatarFallback className="bg-secondary text-secondary-foreground font-bold">
                          {player.displayName.charAt(0).toUpperCase()}
                        </AvatarFallback>
                      </Avatar>

                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="font-medium text-foreground truncate text-sm sm:text-base">
                            {player.displayName}
                          </span>
                        </div>
                        <div className="flex items-center gap-2 sm:gap-3 text-xs text-muted-foreground mt-0.5">
                          {(player.firstName || player.lastName) && (
                            <>
                              <span className="truncate">
                                {[player.firstName, player.lastName].filter(Boolean).join(" ")}
                              </span>
                              <span className="hidden sm:inline">•</span>
                            </>
                          )}
                          <span className="hidden sm:inline">
                            {player.playCount || 0} play{player.playCount !== 1 ? "s" : ""}
                          </span>
                        </div>
                      </div>

                      {/* Play Count Badge */}
                      <Badge
                        variant="secondary"
                        className="text-xs hidden sm:flex"
                      >
                        {player.playCount || 0} plays
                      </Badge>

                      {/* Status dot for mobile */}
                      <div
                        className="size-2 rounded-full sm:hidden flex-shrink-0 bg-muted-foreground"
                        title={`${player.playCount || 0} plays`}
                      />

                      {/* Actions Menu */}
                      <DropdownMenu>
                        <DropdownMenuTrigger asChild>
                          <Button variant="ghost" size="sm" className="h-8 w-8 p-0 flex-shrink-0">
                            <MoreVertical className="size-4" />
                            <span className="sr-only">Open menu</span>
                          </Button>
                        </DropdownMenuTrigger>
                        <DropdownMenuContent align="end">
                          <PlayerActions />
                        </DropdownMenuContent>
                      </DropdownMenu>
                    </div>
                  </ContextMenuTrigger>
                  <ContextMenuContent>
                    <PlayerActions asContext />
                  </ContextMenuContent>
                </ContextMenu>
              );
            })}
            {players.length === 0 && (
              <div className="p-8 text-center text-muted-foreground text-sm">
                No players found. Add your first player to get started.
              </div>
            )}
          </div>
        </CardContent>
      </Card>

      {/* Player Modal */}
      <Dialog open={showPlayerModal} onOpenChange={setShowPlayerModal}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>
              {editingPlayer ? "Edit Player" : "Create Player"}
            </DialogTitle>
            <DialogDescription>
              {editingPlayer ? "Update player information" : "Add a new player to the registry"}
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={onFormSubmit(handleSavePlayer)} className="grid gap-4">
            <div className="space-y-4">
              <div className="space-y-2">
                <Label htmlFor="displayName">Display Name *</Label>
                <Input
                  id="displayName"
                  maxLength={100}
                  type="text"
                  value={playerFormData.displayName}
                  onChange={(e) => setPlayerFormData({ ...playerFormData, displayName: e.target.value })}
                  placeholder="John"
                />
              </div>

              <div className="space-y-2">
                <Label htmlFor="firstName">First Name (optional)</Label>
                <Input
                  id="firstName"
                  maxLength={100}
                  type="text"
                  value={playerFormData.firstName}
                  onChange={(e) => setPlayerFormData({ ...playerFormData, firstName: e.target.value })}
                  placeholder="John"
                />
              </div>

              <div className="space-y-2">
                <Label htmlFor="lastName">Last Name (optional)</Label>
                <Input
                  id="lastName"
                  maxLength={100}
                  type="text"
                  value={playerFormData.lastName}
                  onChange={(e) => setPlayerFormData({ ...playerFormData, lastName: e.target.value })}
                  placeholder="Smith"
                />
              </div>

              <ErrorNote error={playerError} fallback="Failed to save player" />
            </div>

            <DialogFooter>
              <Button type="button" variant="ghost" onClick={() => setShowPlayerModal(false)}>
                Cancel
              </Button>
              <Button type="submit" disabled={savingPlayer}>
                {savingPlayer ? "Saving..." : editingPlayer ? "Update" : "Create"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Merge Modal */}
      <Dialog open={!!mergeSource} onOpenChange={(open) => !open && !merging && setMergeSource(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Merge {mergeSource && playerLabel(mergeSource)}</DialogTitle>
            <DialogDescription>
              Move their plays to another player, then delete {mergeSource?.displayName}.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-2">
            <Label htmlFor="mergeInto">Merge into</Label>
            <Select value={mergeTargetId} onValueChange={setMergeTargetId}>
              <SelectTrigger id="mergeInto" className="w-full">
                <SelectValue placeholder="Choose a player" />
              </SelectTrigger>
              <SelectContent>
                {players
                  .filter((p) => p.id !== mergeSource?.id)
                  .map((p) => (
                    <SelectItem key={p.id} value={p.id}>
                      {playerLabel(p)}, {playsLabel(p.playCount)}
                    </SelectItem>
                  ))}
              </SelectContent>
            </Select>
            <ErrorNote error={mergeError} fallback="Failed to merge players" />
          </div>

          <DialogFooter>
            <Button variant="ghost" onClick={() => setMergeSource(null)} disabled={merging}>
              Cancel
            </Button>
            <Button onClick={handleMerge} disabled={!mergeTargetId || merging}>
              {merging ? "Merging..." : "Merge"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {confirmDialog}
    </div>
  );
}
