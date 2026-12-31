"use client";

import { useState, useEffect, useCallback } from "react";
import { Trash2, Edit, Link2, UserPlus, Users, ChevronDown, Merge } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Dialog,
  DialogBody,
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
} from "@/components/ui/dropdown-menu";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { counted, onFormSubmit } from "@/lib/utils";
import type { PlayerData } from "@/types/player";
import { ErrorNote } from "@/components/ErrorNote";
import { useConfirm } from "@/components/useConfirm";
import { apiFetch, settleEach } from "@/lib/api-client";
import { formatDay } from "@/lib/format-day";
import { toastError } from "@/lib/toast-error";
import { useRowSelection } from "@/lib/hooks";
import { labelPlayers, playerNameKey, unclearNamesakes } from "@/lib/player-name";
import { NamesakesDialog } from "./NamesakesDialog";
import { ListMenu, ListRow, Initial } from "../ListRow";
import { MainAction, SettingsPage } from "../SettingsPage";

interface UserOption {
  id: string;
  name: string | null;
  email: string;
}

export function PlayersList({ tabs, onChanged }: { tabs: React.ReactNode; onChanged: () => void }) {
  const [players, setPlayers] = useState<PlayerData[]>([]);
  // null: they could not be read, so a link cannot be changed
  const [users, setUsers] = useState<UserOption[] | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<unknown>(null);
  const [showPlayerModal, setShowPlayerModal] = useState(false);
  const [editingPlayer, setEditingPlayer] = useState<PlayerData | null>(null);
  const [playerFormData, setPlayerFormData] = useState({
    displayName: "",
    firstName: "",
    lastName: "",
    userId: "",
  });
  const [savingPlayer, setSavingPlayer] = useState(false);
  const [playerError, setPlayerError] = useState<unknown>("");
  const [confirm, confirmDialog] = useConfirm();
  const [bulkRunning, setBulkRunning] = useState(false);
  const [mergeSource, setMergeSource] = useState<PlayerData | null>(null);
  const [mergeTargetId, setMergeTargetId] = useState("");
  const [naming, setNaming] = useState(false);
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
    selectedItems,
  } = useRowSelection({
    items: players,
    getItemId: (player) => player.id,
  });

  const fetchPlayers = useCallback(
    () =>
      apiFetch<{ players: PlayerData[] }>("/api/players")
        .then((data) => {
          setPlayers(data.players);
          setLoadError(null);
        })
        .catch(setLoadError)
        .finally(() => setLoading(false)),
    []
  );

  useEffect(() => {
    fetchPlayers();
    apiFetch<{ users?: UserOption[] }>("/api/auth/users")
      .then(({ users = [] }) => setUsers(users))
      .catch(() => {});
  }, [fetchPlayers]);

  const userName = (id: string) => {
    const user = users?.find((u) => u.id === id);
    return user && (user.name || user.email);
  };
  // A user is linked to one player: those of others are not offered
  const userOptions = [
    { value: "", label: "Nobody" },
    ...(users ?? [])
      .filter((u) => !players.some((p) => p.userId === u.id && p.id !== editingPlayer?.id))
      .map((u) => ({ value: u.id, label: u.name ? `${u.name} (${u.email})` : u.email })),
  ];

  const handleOpenPlayerModal = (player?: PlayerData) => {
    if (player) {
      setEditingPlayer(player);
      setPlayerFormData({
        displayName: player.displayName,
        firstName: player.firstName || "",
        lastName: player.lastName || "",
        userId: player.userId || "",
      });
    } else {
      setEditingPlayer(null);
      setPlayerFormData({ displayName: "", firstName: "", lastName: "", userId: "" });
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
            ...(playerFormData.userId !== (editingPlayer.userId || "") && {
              userId: playerFormData.userId || null,
            }),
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

  const handleDeletePlayer = async (player: PlayerData) => {
    const confirmed = await confirm({
      title: `Delete ${player.displayName}?`,
      description: "The plays stay, with the name.",
      confirmLabel: "Delete",
      destructive: true,
    });
    if (!confirmed) return;

    try {
      await apiFetch(`/api/players/${player.id}`, { method: "DELETE" });
      await fetchPlayers();
      onChanged();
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

  // Empty when it adds nothing to the display name
  const fullName = (player: PlayerData) => {
    const name = [player.firstName, player.lastName].filter(Boolean).join(" ");
    return name === player.displayName ? "" : name;
  };

  const oldestFirst = [...players].sort(
    (a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime() || (a.id < b.id ? -1 : 1)
  );
  const labels = labelPlayers(oldestFirst);
  const namesakes = unclearNamesakes(oldestFirst);
  const sameName = (a: PlayerData, b: PlayerData | null) =>
    !!b && playerNameKey(a.displayName) === playerNameKey(b.displayName);

  // Names can repeat: tell same-named players apart
  const playerLabel = (player: PlayerData) => {
    if (players.some((p) => p.id !== player.id && sameName(p, player))) {
      return labels.get(player.id) ?? player.displayName;
    }
    const name = [player.firstName, player.lastName].filter(Boolean).join(" ");
    return name ? `${player.displayName} (${name})` : player.displayName;
  };

  const mergeOptions = players
    .filter((p) => p.id !== mergeSource?.id)
    // Most likely the same person
    .sort((a, b) => Number(sameName(b, mergeSource)) - Number(sameName(a, mergeSource)))
    .map((p) => ({ value: p.id, label: `${playerLabel(p)}, ${playsLabel(p.playCount)}` }));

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
      title: `Delete ${counted(selectedCount, "player")}?`,
      description: "Their plays stay, with the names.",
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
    onChanged();
    setBulkRunning(false);
  };

  const description = "The people in your plays. Merge two entries if someone was added twice.";

  if (loading || loadError) {
    return (
      <SettingsPage title="Players" description={description}>
        {tabs}
        {loading ? (
          <p className="appear-late py-12 text-center text-muted-foreground">Loading players...</p>
        ) : (
          <ErrorNote
            error={loadError}
            fallback="Failed to load players"
            onRetry={() => {
              setLoading(true);
              fetchPlayers();
            }}
          />
        )}
      </SettingsPage>
    );
  }

  return (
    <SettingsPage
      title="Players"
      count={players.length}
      description={description}
      selection={{
        count: selectedCount,
        total: players.length,
        disabled: bulkRunning,
        onToggleAll: toggleAll,
        onClear: clearSelection,
        actions: (
          <DropdownMenu>
            <DropdownMenuTrigger render={<Button variant="outline" size="sm" disabled={bulkRunning} />}>
              Actions
              <ChevronDown className="size-4" />
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              <DropdownMenuItem className="text-destructive focus:text-destructive" onClick={handleBulkDelete}>
                <Trash2 className="size-4" />
                Delete selected
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        ),
      }}
      actions={
        <>
          <MainAction icon={UserPlus} label="Add player" onClick={() => handleOpenPlayerModal()} />
          {players.length > 0 && (
            <ListMenu onSelectAll={() => setSelection(players.map((p) => p.id))} disabled={bulkRunning} />
          )}
        </>
      }
    >
      {tabs}
      {namesakes.length > 0 && (
        <div className="mb-2 flex items-center gap-3 rounded-xl bg-card px-4 py-3">
          <Users className="size-5 shrink-0 text-warning" aria-hidden />
          <div className="min-w-0 flex-1 text-sm">
            <p className="font-medium [overflow-wrap:anywhere]">
              {namesakes.length === 1
                ? `${namesakes[0].length} players are called ${namesakes[0][0].displayName}`
                : `${namesakes.length} names are shared by several players`}
            </p>
            <p className="text-muted-foreground">Add a first or last name to tell them apart.</p>
          </div>
          <Button variant="outline" size="sm" className="max-md:h-10" onClick={() => setNaming(true)}>
            Name them
          </Button>
        </div>
      )}
      {players.map((player) => (
        <ListRow
          key={player.id}
          leading={<Initial name={player.displayName} />}
          name={<span className="truncate">{player.displayName}</span>}
          details={
            (fullName(player) || player.userId) && (
              <>
                {fullName(player) && <p className="truncate">{fullName(player)}</p>}
                {player.userId && (
                  <p className="flex items-center gap-1">
                    <Link2 className="size-3.5 shrink-0" aria-hidden />
                    <span className="truncate">
                      {userName(player.userId) ? `Signs in as ${userName(player.userId)}` : "Linked to a user"}
                    </span>
                  </p>
                )}
              </>
            )
          }
          meta={
            <>
              <span className="w-20 text-right">{playsLabel(player.playCount)}</span>
              <span className="w-28 text-right max-sm:hidden" title="Last played">
                {player.lastPlayed && formatDay(new Date(player.lastPlayed))}
              </span>
            </>
          }
          select={{
            label: `Select ${player.displayName}`,
            checked: isSelected(player.id),
            selecting: selectedCount > 0,
            disabled: bulkRunning,
            onToggle: () => toggleItem(player.id),
          }}
          menuLabel={`Actions for ${player.displayName}`}
          actions={(Item, Separator) => (
            <>
              <Item onClick={() => handleOpenPlayerModal(player)}>
                <Edit className="size-4" />
                Edit
              </Item>
              {players.length > 1 && (
                <Item onClick={() => openMerge(player)}>
                  <Merge className="size-4" />
                  Merge into…
                </Item>
              )}
              <Separator />
              <Item
                className="text-destructive focus:text-destructive"
                onClick={() => handleDeletePlayer(player)}
              >
                <Trash2 className="size-4" />
                Delete
              </Item>
            </>
          )}
        />
      ))}
      {players.length === 0 && (
        <p className="border-t py-8 text-center text-sm text-muted-foreground">
          No players found. Add your first player to get started.
        </p>
      )}

      {/* Player Modal */}
      <Dialog open={showPlayerModal} onOpenChange={setShowPlayerModal}>
        <DialogContent fullOnPhone>
          <DialogHeader>
            <DialogTitle>
              {editingPlayer ? "Edit player" : "Add player"}
            </DialogTitle>
            <DialogDescription>
              {editingPlayer ? "Change the name, or the user they sign in as." : "Someone to choose when you log a play."}
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={onFormSubmit(handleSavePlayer)} className="grid gap-4">
            <DialogBody>
              <div className="space-y-4">
                <div className="space-y-2">
                  <Label htmlFor="displayName">Display name</Label>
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
                  <Label htmlFor="firstName">First name <span className="font-normal text-muted-foreground">(optional)</span></Label>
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
                  <Label htmlFor="lastName">Last name <span className="font-normal text-muted-foreground">(optional)</span></Label>
                  <Input
                    id="lastName"
                    maxLength={100}
                    type="text"
                    value={playerFormData.lastName}
                    onChange={(e) => setPlayerFormData({ ...playerFormData, lastName: e.target.value })}
                    placeholder="Smith"
                  />
                </div>

                {editingPlayer && users && (
                  <div className="space-y-2">
                    <Label htmlFor="playerUser">User <span className="font-normal text-muted-foreground">(optional)</span></Label>
                    <Select
                      items={userOptions}
                      value={playerFormData.userId}
                      onValueChange={(value) => setPlayerFormData({ ...playerFormData, userId: value ?? "" })}
                    >
                      <SelectTrigger id="playerUser" className="w-full">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {userOptions.map((o) => (
                          <SelectItem key={o.value} value={o.value}>
                            {o.label}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                    <p className="text-xs text-muted-foreground">
                      Who signs in as this player. They come first when they log a play, and find their own plays.
                    </p>
                  </div>
                )}

                <ErrorNote error={playerError} fallback="Failed to save player" />
              </div>
            </DialogBody>
            <DialogFooter>
              <Button type="button" variant="ghost" onClick={() => setShowPlayerModal(false)}>
                Cancel
              </Button>
              <Button type="submit" disabled={savingPlayer}>
                {savingPlayer ? "Saving..." : editingPlayer ? "Save" : "Add player"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {naming && namesakes.length > 0 && (
        <NamesakesDialog
          players={oldestFirst}
          groups={namesakes}
          onMerge={openMerge}
          onClose={() => setNaming(false)}
          onSaved={fetchPlayers}
        />
      )}

      {/* Merge Modal: after the namesakes, which it opens over */}
      <Dialog open={!!mergeSource} onOpenChange={(open) => !open && !merging && setMergeSource(null)}>
        <DialogContent fullOnPhone>
          <DialogHeader>
            <DialogTitle>Merge {mergeSource && playerLabel(mergeSource)}</DialogTitle>
            <DialogDescription>
              Move their plays to another player, then delete {mergeSource?.displayName}.
            </DialogDescription>
          </DialogHeader>

          <DialogBody>
            <div className="space-y-2">
              <Label htmlFor="mergeInto">Merge into</Label>
              <Select
                items={mergeOptions}
                value={mergeTargetId || null}
                onValueChange={(value) => setMergeTargetId(value ?? "")}
              >
                <SelectTrigger id="mergeInto" className="w-full">
                  <SelectValue placeholder="Choose a player" />
                </SelectTrigger>
                <SelectContent>
                  {mergeOptions.map((o) => (
                    <SelectItem key={o.value} value={o.value}>
                      {o.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <ErrorNote error={mergeError} fallback="Failed to merge players" />
            </div>
          </DialogBody>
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
    </SettingsPage>
  );
}
