// Client-safe.

/** User.role, with the names shown to people */
export const ROLES = {
  user: "User",
  manager: "Collection manager",
  admin: "Admin",
} as const;

export type Role = keyof typeof ROLES;

export const isRole = (value: unknown): value is Role =>
  typeof value === "string" && Object.hasOwn(ROLES, value);

export const roleLabel = (role: string) => (isRole(role) ? ROLES[role] : role);

/**
 * May edit the collection and its lists. Users, settings, the BoardGameGeek
 * connection and backups stay with admins.
 */
export const canManageCollection = (user: { role: string } | null | undefined) =>
  user?.role === "admin" || user?.role === "manager";

/** The primary collection's own sharing is a setting: admins only */
export const canShareCollection = (
  user: { role: string } | null | undefined,
  collection: { isPrimary: boolean }
) => (collection.isPrimary ? user?.role === "admin" : canManageCollection(user));
