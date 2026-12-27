"use client";

import { useState, useEffect, useCallback } from "react";
import { Trash2, Edit, UserPlus, ChevronDown, Library, MoreVertical, Shield, User } from "lucide-react";

import { useSettings } from "../SettingsClient";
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
import {
  ContextMenu,
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuTrigger,
  ContextMenuSeparator,
} from "@/components/ui/context-menu";
import { cn, onFormSubmit } from "@/lib/utils";
import { ErrorNote } from "@/components/ErrorNote";
import { useConfirm } from "@/components/useConfirm";
import { ROLES, roleLabel, type Role } from "@/lib/roles";
import { apiFetch, settleEach } from "@/lib/api-client";
import { toastError } from "@/lib/toast-error";
import { useRowSelection } from "@/lib/hooks";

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
  return `${count} logged play(s) will be kept and shown as logged by "Deleted user".`;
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
    allSelected,
    someSelected,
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
    const notice = keptPlaysNotice(users.filter((u) => u.id === userId));
    const confirmed = await confirm({
      title: "Delete user?",
      description: `Are you sure you want to delete this user?\n\n${notice}`,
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
      title: "Delete users?",
      description: `Are you sure you want to delete ${selectedCount} user(s)?\n\n${keptPlaysNotice(selectedItems)}`,
      confirmLabel: "Delete",
      destructive: true,
    });
    if (!confirmed) return;

    await runBulk((user) => apiFetch(`/api/auth/users/${user.id}`, { method: "DELETE" }));
  };

  const handleBulkRoleChange = (role: string) => runBulk((user) => setRole(user.id, role));

  if (loading) {
    return (
      <div className="flex items-center justify-center py-12">
        <div className="text-muted-foreground">Loading users...</div>
      </div>
    );
  }

  if (loadError) {
    return (
      <ErrorNote
        error={loadError}
        fallback="Failed to load users"
        onRetry={() => {
          setLoading(true);
          fetchUsers();
        }}
      />
    );
  }

  return (
    <div className="space-y-6 pb-20 lg:pb-0">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-xl sm:text-2xl font-bold text-foreground">Users</h2>
          <p className="text-muted-foreground text-sm mt-1">
            Manage who can sign in and what they can change
          </p>
        </div>
        <Button onClick={() => handleOpenUserModal()}>
          <UserPlus className="size-4" />
          Add User
        </Button>
      </div>

      <Card className="gap-0">
        <CardHeader className="border-b border-border">
          <CardTitle className="text-lg">{users.length} Users</CardTitle>
        </CardHeader>

        <CardContent className="p-0">
          {/* Select All Header with Bulk Actions */}
          {selectableUsers.length > 0 && (
            <div className={cn(
              "px-3 sm:px-4 h-12 border-b border-border flex items-center gap-3 sm:gap-4",
              selectedCount > 0 ? "bg-primary/10" : "bg-muted/30"
            )}>
              <Checkbox
                checked={!someSelected && allSelected}
                indeterminate={someSelected}
                onCheckedChange={toggleAll}
                disabled={bulkRunning}
                aria-label="Select all"
              />
              <span className="text-xs text-muted-foreground flex-1">
                {selectedCount > 0
                  ? `${selectedCount} user${selectedCount !== 1 ? "s" : ""} selected`
                  : allSelected ? "Deselect all" : "Select all (except yourself)"}
              </span>
              {selectedCount > 0 && (
                <div className="flex items-center gap-2">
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
            {users.map((user) => {
              const isCurrentUser = currentUser?.id === user.id;

              // Actions component for both context menu and dropdown
              const UserActions = ({ asContext = false }: { asContext?: boolean }) => {
                const MenuItem = asContext ? ContextMenuItem : DropdownMenuItem;
                const MenuSeparator = asContext ? ContextMenuSeparator : DropdownMenuSeparator;

                return (
                  <>
                    <MenuItem onClick={() => handleOpenUserModal(user)}>
                      <Edit className="size-4" />
                      Edit
                    </MenuItem>
                    {!isCurrentUser && (
                      <>
                        <MenuSeparator />
                        {ROLE_OPTIONS.filter(({ value }) => value !== user.role).map(({ value, label }) => {
                          const Icon = ROLE_ICONS[value];
                          return (
                            <MenuItem key={value} onClick={() => handleSetRole(user.id, value)}>
                              <Icon className="size-4" />
                              Make {label}
                            </MenuItem>
                          );
                        })}
                        <MenuSeparator />
                        <MenuItem
                          className="text-destructive focus:text-destructive"
                          onClick={() => handleDeleteUser(user.id)}
                        >
                          <Trash2 className="size-4" />
                          Delete
                        </MenuItem>
                      </>
                    )}
                  </>
                );
              };

              return (
                <ContextMenu key={user.id}>
                  <ContextMenuTrigger className={cn(
                        "p-3 sm:p-4 flex items-center gap-3 sm:gap-4 hover:bg-muted/50 transition-colors cursor-default",
                        !isCurrentUser && isSelected(user.id) && "bg-primary/5"
                      )}>
                      {/* Checkbox - only for non-current users */}
                      {!isCurrentUser ? (
                        <Checkbox
                          checked={isSelected(user.id)}
                          onCheckedChange={() => toggleItem(user.id)}
                          disabled={bulkRunning}
                          aria-label={`Select ${user.name || user.email}`}
                        />
                      ) : (
                        <div className="size-4" />
                      )}

                      <Avatar className="size-10 bg-secondary flex-shrink-0">
                        <AvatarFallback className="bg-secondary text-secondary-foreground font-bold">
                          {(user.name || user.email).charAt(0).toUpperCase()}
                        </AvatarFallback>
                      </Avatar>

                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="font-medium text-foreground truncate text-sm sm:text-base">
                            {user.name || user.email}
                          </span>
                          {isCurrentUser && (
                            <Badge variant="outline" className="text-xs">
                              You
                            </Badge>
                          )}
                        </div>
                        <div className="flex items-center gap-2 sm:gap-3 text-xs text-muted-foreground mt-0.5">
                          <span className="truncate">{user.email}</span>
                          <span className="hidden sm:inline">•</span>
                          <span className="hidden sm:inline">{roleLabel(user.role)}</span>
                        </div>
                      </div>

                      {/* Role Badge */}
                      <Badge
                        variant={user.role === "admin" ? "default" : "secondary"}
                        className={cn(
                          "text-xs hidden sm:flex",
                          user.role === "admin" && "bg-primary/20 text-warning hover:bg-primary/30"
                        )}
                      >
                        {roleLabel(user.role)}
                      </Badge>

                      {/* Status dot for mobile */}
                      <div
                        className={cn(
                          "size-2 rounded-full sm:hidden flex-shrink-0",
                          user.role === "admin" ? "bg-primary" : "bg-muted-foreground"
                        )}
                        title={roleLabel(user.role)}
                      />

                      {/* Actions Menu */}
                      <DropdownMenu>
                        <DropdownMenuTrigger render={<Button variant="ghost" size="sm" className="h-8 w-8 p-0 flex-shrink-0" />}>
                            <MoreVertical className="size-4" />
                            <span className="sr-only">Open menu</span>
                          </DropdownMenuTrigger>
                        <DropdownMenuContent align="end">
                          <UserActions />
                        </DropdownMenuContent>
                      </DropdownMenu>
                    </ContextMenuTrigger>
                  <ContextMenuContent>
                    <UserActions asContext />
                  </ContextMenuContent>
                </ContextMenu>
              );
            })}
            {users.length === 0 && (
              <div className="p-8 text-center text-muted-foreground text-sm">
                No users found.
              </div>
            )}
          </div>
        </CardContent>
      </Card>

      {/* User Modal */}
      <Dialog open={showUserModal} onOpenChange={setShowUserModal}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>
              {editingUser ? "Edit User" : "Create User"}
            </DialogTitle>
            <DialogDescription>
              {editingUser ? "Update user information" : "Add a new user to the system"}
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={onFormSubmit(handleSaveUser)} className="grid gap-4">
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
                <Label htmlFor="name">Name (optional)</Label>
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
                  {editingUser ? "New Password (leave blank to keep current)" : "Password"}
                </Label>
                <Input
                  id="password"
                  type="password"
                  value={userFormData.password}
                  onChange={(e) => setUserFormData({ ...userFormData, password: e.target.value })}
                  placeholder="••••••••"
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
                  <SelectTrigger id="role">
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

            <DialogFooter>
              <Button type="button" variant="ghost" onClick={() => setShowUserModal(false)}>
                Cancel
              </Button>
              <Button type="submit" disabled={savingUser}>
                {savingUser ? "Saving..." : editingUser ? "Update" : "Create"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {confirmDialog}
    </div>
  );
}
