"use client";

import { useState, useEffect, useCallback } from "react";
import { Trash2, Edit, UserPlus, ChevronDown, Library, Shield, User } from "lucide-react";

import { useSettings } from "../SettingsClient";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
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
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
  DropdownMenuSeparator,
} from "@/components/ui/dropdown-menu";
import { counted, cn, onFormSubmit } from "@/lib/utils";
import { ErrorNote } from "@/components/ErrorNote";
import { useConfirm } from "@/components/useConfirm";
import { ROLES, roleLabel, type Role } from "@/lib/roles";
import { apiFetch, settleEach } from "@/lib/api-client";
import { toastError } from "@/lib/toast-error";
import { useRowSelection } from "@/lib/hooks";
import { ListMenu, ListRow, Initial } from "../ListRow";
import { MainAction, SettingsPage } from "../SettingsPage";

interface UserData {
  id: string;
  email: string;
  name: string | null;
  role: string;
  createdAt: string;
  _count?: { loggedPlays: number };
}

function keptPlaysNotice(users: UserData[]) {
  const count = users.reduce((sum, u) => sum + (u._count?.loggedPlays ?? 0), 0);
  if (!count) return "No plays are lost.";
  return `The ${counted(count, "play")} they logged ${count === 1 ? "stays" : "stay"}, as logged by "Deleted user".`;
}

const ROLE_OPTIONS = (Object.keys(ROLES) as Role[]).map((value) => ({ value, label: ROLES[value] }));

const ROLE_ICONS = { user: User, manager: Library, admin: Shield };

const ROLE_HINTS: Record<string, string> = {
  user: "Logs plays. Cannot change the collection.",
  manager: "Also adds, edits and removes games and lists. No access to settings.",
  admin: "Can do everything, settings and users included.",
};

export function UsersSection() {
  const { currentUser } = useSettings();
  const [users, setUsers] = useState<UserData[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<unknown>(null);
  const [showUserModal, setShowUserModal] = useState(false);
  const [editingUser, setEditingUser] = useState<UserData | null>(null);
  const [userFormData, setUserFormData] = useState({
    email: "",
    password: "",
    name: "",
    role: "user",
  });
  const [savingUser, setSavingUser] = useState(false);
  const [userError, setUserError] = useState<unknown>("");
  const [confirm, confirmDialog] = useConfirm();
  const [bulkRunning, setBulkRunning] = useState(false);

  // Row selection for bulk actions
  const selectableUsers = users.filter((u) => u.id !== currentUser?.id);
  const {
    selectedCount,
    toggleItem,
    toggleAll,
    clearSelection,
    setSelection,
    isSelected,
    selectedItems,
  } = useRowSelection({
    items: selectableUsers,
    getItemId: (user) => user.id,
  });

  const fetchUsers = useCallback(
    () =>
      apiFetch<{ users: UserData[] }>("/api/auth/users")
        .then((data) => {
          setUsers(data.users);
          setLoadError(null);
        })
        .catch(setLoadError)
        .finally(() => setLoading(false)),
    []
  );

  useEffect(() => {
    fetchUsers();
  }, [fetchUsers]);

  const handleOpenUserModal = (user?: UserData) => {
    if (user) {
      setEditingUser(user);
      setUserFormData({
        email: user.email,
        password: "",
        name: user.name || "",
        role: user.role,
      });
    } else {
      setEditingUser(null);
      setUserFormData({ email: "", password: "", name: "", role: "user" });
    }
    setUserError("");
    setShowUserModal(true);
  };

  const handleSaveUser = async () => {
    setSavingUser(true);
    setUserError("");

    try {
      if (editingUser) {
        await apiFetch(`/api/auth/users/${editingUser.id}`, {
          method: "PATCH",
          body: {
            name: userFormData.name || null,
            role: userFormData.role,
            ...(userFormData.password && { password: userFormData.password }),
          },
        });
      } else {
        if (!userFormData.email || !userFormData.password) {
          setUserError("Email and password are required");
          return;
        }

        await apiFetch("/api/auth/users", {
          method: "POST",
          body: {
            email: userFormData.email,
            password: userFormData.password,
            name: userFormData.name || null,
            role: userFormData.role,
          },
        });
      }

      await fetchUsers();
      setShowUserModal(false);
    } catch (error) {
      setUserError(error);
    } finally {
      setSavingUser(false);
    }
  };

  const handleDeleteUser = async (userId: string) => {
    const user = users.find((u) => u.id === userId);
    if (!user) return;
    const confirmed = await confirm({
      title: `Delete ${user.name || user.email}?`,
      description: keptPlaysNotice([user]),
      confirmLabel: "Delete",
      destructive: true,
    });
    if (!confirmed) return;

    try {
      await apiFetch(`/api/auth/users/${userId}`, { method: "DELETE" });
      await fetchUsers();
    } catch (error) {
      toastError(error, "Failed to delete user");
    }
  };

  const setRole = (userId: string, role: string) =>
    apiFetch(`/api/auth/users/${userId}`, { method: "PATCH", body: { role } });

  const handleSetRole = async (userId: string, role: string) => {
    try {
      await setRole(userId, role);
    } catch (error) {
      toastError(error, "Failed to change role");
    }
    await fetchUsers();
  };

  // Bulk actions. What fails stays selected, for a retry.
  const runBulk = async (run: (user: UserData) => Promise<unknown>) => {
    const items = selectedItems;
    setBulkRunning(true);
    const { failed, error } = await settleEach(items, run);
    setSelection(failed.map((user) => user.id));
    if (failed.length) toastError(error, `${failed.length} of ${items.length} failed`);
    await fetchUsers();
    setBulkRunning(false);
  };

  const handleBulkDelete = async () => {
    const confirmed = await confirm({
      title: `Delete ${counted(selectedCount, "user")}?`,
      description: keptPlaysNotice(selectedItems),
      confirmLabel: "Delete",
      destructive: true,
    });
    if (!confirmed) return;

    await runBulk((user) => apiFetch(`/api/auth/users/${user.id}`, { method: "DELETE" }));
  };

  const handleBulkRoleChange = (role: string) => runBulk((user) => setRole(user.id, role));

  const description = "Who can sign in and what they can change.";

  if (loading || loadError) {
    return (
      <SettingsPage title="Users" description={description}>
        {loading ? (
          <p className="appear-late py-12 text-center text-muted-foreground">Loading users...</p>
        ) : (
          <ErrorNote
            error={loadError}
            fallback="Failed to load users"
            onRetry={() => {
              setLoading(true);
              fetchUsers();
            }}
          />
        )}
      </SettingsPage>
    );
  }

  return (
    <SettingsPage
      title="Users"
      count={users.length}
      description={description}
      // Everyone but yourself can be selected
      selection={{
        count: selectedCount,
        total: selectableUsers.length,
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
              {ROLE_OPTIONS.map(({ value, label }) => {
                const Icon = ROLE_ICONS[value];
                return (
                  <DropdownMenuItem key={value} onClick={() => handleBulkRoleChange(value)}>
                    <Icon className="size-4" />
                    Make {label}
                  </DropdownMenuItem>
                );
              })}
              <DropdownMenuSeparator />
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
          <MainAction icon={UserPlus} label="Add user" onClick={() => handleOpenUserModal()} />
          {selectableUsers.length > 0 && (
            <ListMenu
              onSelectAll={() => setSelection(selectableUsers.map((u) => u.id))}
              disabled={bulkRunning}
            />
          )}
        </>
      }
    >
      {users.map((user) => {
        const isCurrentUser = currentUser?.id === user.id;
        const name = user.name || user.email;
        return (
          <ListRow
            key={user.id}
            leading={<Initial name={name} />}
            name={
              <>
                <span className="truncate">{name}</span>
                {isCurrentUser && <Badge variant="outline">You</Badge>}
              </>
            }
            details={
              <>
                <p className="truncate">{user.email}</p>
                {/* Its column does not fit a phone */}
                <p className={cn("sm:hidden", user.role === "admin" && "text-warning")}>
                  {roleLabel(user.role)}
                </p>
              </>
            }
            meta={
              <span className={cn("w-36 text-right max-sm:hidden", user.role === "admin" && "text-warning")}>
                {roleLabel(user.role)}
              </span>
            }
            select={
              isCurrentUser
                ? undefined
                : {
                    label: `Select ${name}`,
                    checked: isSelected(user.id),
                    selecting: selectedCount > 0,
                    disabled: bulkRunning,
                    onToggle: () => toggleItem(user.id),
                  }
            }
            menuLabel={`Actions for ${name}`}
            actions={(Item, Separator) => (
              <>
                <Item onClick={() => handleOpenUserModal(user)}>
                  <Edit className="size-4" />
                  Edit
                </Item>
                {!isCurrentUser && (
                  <>
                    <Separator />
                    {ROLE_OPTIONS.filter(({ value }) => value !== user.role).map(({ value, label }) => {
                      const Icon = ROLE_ICONS[value];
                      return (
                        <Item key={value} onClick={() => handleSetRole(user.id, value)}>
                          <Icon className="size-4" />
                          Make {label}
                        </Item>
                      );
                    })}
                    <Separator />
                    <Item
                      className="text-destructive focus:text-destructive"
                      onClick={() => handleDeleteUser(user.id)}
                    >
                      <Trash2 className="size-4" />
                      Delete
                    </Item>
                  </>
                )}
              </>
            )}
          />
        );
      })}
      {users.length === 0 && (
        <p className="border-t py-8 text-center text-sm text-muted-foreground">No users found.</p>
      )}

      {/* User Modal */}
      <Dialog open={showUserModal} onOpenChange={setShowUserModal}>
        <DialogContent fullOnPhone>
          <DialogHeader>
            <DialogTitle>
              {editingUser ? "Edit user" : "Add user"}
            </DialogTitle>
            <DialogDescription>
              {editingUser ? "Change the name, password or role." : "They sign in with this email and password."}
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={onFormSubmit(handleSaveUser)} className="grid gap-4">
            <DialogBody>
              <div className="space-y-4">
                {!editingUser && (
                  <div className="space-y-2">
                    <Label htmlFor="email">Email</Label>
                    <Input
                      id="email"
                      maxLength={254}
                      type="email"
                      value={userFormData.email}
                      onChange={(e) => setUserFormData({ ...userFormData, email: e.target.value })}
                      placeholder="user@example.com"
                    />
                  </div>
                )}

                <div className="space-y-2">
                  <Label htmlFor="name">Name <span className="font-normal text-muted-foreground">(optional)</span></Label>
                  <Input
                    id="name"
                    maxLength={100}
                    type="text"
                    value={userFormData.name}
                    onChange={(e) => setUserFormData({ ...userFormData, name: e.target.value })}
                    placeholder="John Doe"
                  />
                </div>

                <div className="space-y-2">
                  <Label htmlFor="password">
                    {editingUser ? "New password (leave blank to keep current)" : "Password"}
                  </Label>
                  <Input
                    id="password"
                    type="password"
                    value={userFormData.password}
                    onChange={(e) => setUserFormData({ ...userFormData, password: e.target.value })}
                  />
                </div>

                <div className="space-y-2">
                  <Label htmlFor="role">Role</Label>
                  <Select
                    items={ROLE_OPTIONS}
                    value={userFormData.role}
                    onValueChange={(value) =>
                      value !== null && setUserFormData({ ...userFormData, role: value })
                    }
                    disabled={editingUser?.id === currentUser?.id}
                  >
                    <SelectTrigger id="role" className="max-md:w-full">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {ROLE_OPTIONS.map((o) => (
                        <SelectItem key={o.value} value={o.value}>{o.label}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  <p className="text-xs text-muted-foreground">{ROLE_HINTS[userFormData.role]}</p>
                  {editingUser?.id === currentUser?.id && (
                    <p className="text-xs text-muted-foreground">You cannot change your own role</p>
                  )}
                </div>

                <ErrorNote error={userError} fallback="Failed to save user" />
              </div>
            </DialogBody>
            <DialogFooter>
              <Button type="button" variant="ghost" onClick={() => setShowUserModal(false)}>
                Cancel
              </Button>
              <Button type="submit" disabled={savingUser}>
                {savingUser ? "Saving..." : editingUser ? "Save" : "Add user"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {confirmDialog}
    </SettingsPage>
  );
}
