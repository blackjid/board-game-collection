"use client";

import { useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  Library,
  FolderHeart,
  Plus,
  Star,
  Settings,
  X,
  History,
  Pencil,
  Trash2,
  Globe,
  Share2,
  Link as LinkIcon,
  TrendingUp,
  Sparkles,
  ChartColumn,
} from "lucide-react";

import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupAction,
  SidebarGroupContent,
  SidebarGroupLabel,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuBadge,
  SidebarMenuButton,
  SidebarMenuItem,
  useSidebar,
} from "@/components/ui/sidebar";
import {
  ContextMenu,
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuSeparator,
  ContextMenuTrigger,
} from "@/components/ui/context-menu";
import { NavUser } from "@/components/NavUser";
import { ThemeSwitcher } from "@/components/ThemeSwitcher";
import {
  CreateListDialog,
  EditListDialog,
  DeleteListDialog,
  DuplicateListDialog,
  ShareListDialog,
} from "@/components/ListDialogs";
import type { SidebarCollection } from "@/lib/collections";

// ============================================================================
// Types
// ============================================================================

export interface CurrentUser {
  id: string;
  name: string | null;
  email: string;
  role: string;
}

export interface AppSidebarProps {
  collections: SidebarCollection[];
  allGamesCount: number;
  user: CurrentUser | null;
}

// ============================================================================
// Main AppSidebar Component
// ============================================================================

export function AppSidebar({ collections, allGamesCount, user }: AppSidebarProps) {
  const pathname = usePathname();
  const router = useRouter();
  const { setOpenMobile } = useSidebar();
  const [showCreateDialog, setShowCreateDialog] = useState(false);
  const [showEditDialog, setShowEditDialog] = useState(false);
  const [showDeleteDialog, setShowDeleteDialog] = useState(false);
  const [showDuplicateDialog, setShowDuplicateDialog] = useState(false);
  const [showShareDialog, setShowShareDialog] = useState(false);
  const [selectedList, setSelectedList] = useState<SidebarCollection | null>(null);

  const isAdmin = user?.role === "admin";

  // The dialogs follow refreshed data, not the copy taken when the menu opened
  const dialogList =
    collections.find((c) => c.id === selectedList?.id) ?? selectedList;

  // Separate primary collection from different list types
  const primaryCollection = collections.find((c) => c.isPrimary);
  const manualLists = collections.filter((c) => !c.isPrimary && c.type === "manual");
  const automaticLists = collections.filter((c) => c.type === "automatic");

  // Determine active states - check if we're viewing a list by slug
  const isHomeActive = pathname === "/";
  const currentListSlug = pathname.startsWith("/lists/") ? pathname.split("/")[2] : null;
  const isPlaysActive = pathname === "/plays";
  const isStatsActive = pathname === "/stats" || pathname.startsWith("/players/");

  const handleItemClick = () => {
    setOpenMobile(false);
  };

  const handleEdit = (collection: SidebarCollection) => {
    setSelectedList(collection);
    setShowEditDialog(true);
  };

  const handleDuplicate = (collection: SidebarCollection) => {
    setSelectedList(collection);
    setShowDuplicateDialog(true);
  };

  const handleShare = (collection: SidebarCollection) => {
    setSelectedList(collection);
    setShowShareDialog(true);
  };

  const handleDelete = (collection: SidebarCollection) => {
    setSelectedList(collection);
    setShowDeleteDialog(true);
  };

  const handleListUpdated = () => {
    router.refresh();
  };

  const handleListDeleted = () => {
    router.push("/");
    router.refresh();
  };

  // What the dialogs need of the list the menu was opened on
  const dialogData = dialogList && {
    id: dialogList.id,
    name: dialogList.name,
    slug: dialogList.slug,
    description: dialogList.description,
    type: dialogList.type,
    isPublic: dialogList.isPublic,
    shareToken: dialogList.shareToken,
    autoRuleType: dialogList.autoRuleType,
    autoRuleConfig: dialogList.autoRuleConfig,
  };

  /** A list's sidebar entry, with its menu for admins */
  const listItem = (collection: SidebarCollection, Icon: typeof FolderHeart) => {
    const link = (
      <SidebarMenuButton
        asChild
        isActive={currentListSlug === collection.slug}
        tooltip={collection.name}
      >
        <Link href={`/lists/${collection.slug}`} onClick={handleItemClick}>
          <Icon className="size-4" />
          <span>{collection.name}</span>
          {collection.isPublic ? (
            <span title="Public list">
              <Globe className="size-3 text-success" />
            </span>
          ) : collection.shareToken ? (
            <span title="Share link enabled">
              <LinkIcon className="size-3 text-muted-foreground" />
            </span>
          ) : null}
          <SidebarMenuBadge>{collection.gameCount}</SidebarMenuBadge>
        </Link>
      </SidebarMenuButton>
    );
    return (
      <SidebarMenuItem key={collection.id}>
        {isAdmin ? (
          <ContextMenu>
            <ContextMenuTrigger asChild>{link}</ContextMenuTrigger>
            <ContextMenuContent>
              <ContextMenuItem onClick={() => handleEdit(collection)}>
                <Pencil className="size-4" />
                Edit List
              </ContextMenuItem>
              <ContextMenuItem onClick={() => handleShare(collection)}>
                <Share2 className="size-4" />
                Share List
                {collection.shareToken && (
                  <LinkIcon className="size-3 ml-auto text-muted-foreground" />
                )}
              </ContextMenuItem>
              {collection.type === "manual" && (
                <ContextMenuItem onClick={() => handleDuplicate(collection)}>
                  <FolderHeart className="size-4" />
                  Duplicate List
                </ContextMenuItem>
              )}
              <ContextMenuSeparator />
              <ContextMenuItem
                onClick={() => handleDelete(collection)}
                className="text-destructive focus:text-destructive"
              >
                <Trash2 className="size-4" />
                Delete List
              </ContextMenuItem>
            </ContextMenuContent>
          </ContextMenu>
        ) : (
          link
        )}
      </SidebarMenuItem>
    );
  };

  return (
    <>
      <Sidebar>
        {/* Header - Primary Collection */}
        <SidebarHeader className="border-b border-sidebar-border relative pr-10 md:pr-2">
          {/* Mobile close button */}
          <button
            onClick={() => setOpenMobile(false)}
            className="absolute top-1/2 right-2 -translate-y-1/2 flex size-7 items-center justify-center rounded-md text-sidebar-foreground/70 hover:bg-sidebar-accent hover:text-sidebar-foreground transition-colors md:hidden"
            aria-label="Close sidebar"
          >
            <X className="size-4" />
          </button>
          <SidebarMenu>
            <SidebarMenuItem>
              <SidebarMenuButton
                asChild
                isActive={isHomeActive}
                size="lg"
                tooltip="My Collection"
              >
                <Link href="/" onClick={handleItemClick}>
                  <div className="relative flex-shrink-0">
                    <Library className="size-4" />
                    <Star className="size-2 absolute -top-1 -right-1 text-warning fill-amber-500" />
                  </div>
                  <span className="font-semibold">
                    {primaryCollection?.name || "My Collection"}
                  </span>
                  <SidebarMenuBadge>{allGamesCount}</SidebarMenuBadge>
                </Link>
              </SidebarMenuButton>
            </SidebarMenuItem>
          </SidebarMenu>
        </SidebarHeader>

        <SidebarContent>
          {/* Play History - visible to logged in users */}
          {user && (
            <SidebarGroup>
              <SidebarGroupContent>
                <SidebarMenu>
                  <SidebarMenuItem>
                    <SidebarMenuButton
                      asChild
                      isActive={isPlaysActive}
                      tooltip="Play History"
                    >
                      <Link href="/plays" onClick={handleItemClick}>
                        <History className="size-4" />
                        <span>Play History</span>
                      </Link>
                    </SidebarMenuButton>
                  </SidebarMenuItem>
                  <SidebarMenuItem>
                    <SidebarMenuButton asChild isActive={isStatsActive} tooltip="Statistics">
                      <Link href="/stats" onClick={handleItemClick}>
                        <ChartColumn className="size-4" />
                        <span>Statistics</span>
                      </Link>
                    </SidebarMenuButton>
                  </SidebarMenuItem>
                </SidebarMenu>
              </SidebarGroupContent>
            </SidebarGroup>
          )}

          {/* Smart Lists - Automatic/dynamic lists */}
          {automaticLists.length > 0 && (
            <SidebarGroup>
              <SidebarGroupLabel>
                <Sparkles className="size-3 mr-1" />
                Smart Lists
              </SidebarGroupLabel>
              <SidebarGroupContent>
                <SidebarMenu>
                  {automaticLists
                    .filter((collection) => collection.slug)
                    .map((collection) =>
                      listItem(
                        collection,
                        collection.autoRuleType === "top_played" ? TrendingUp : Sparkles
                      )
                    )}
                </SidebarMenu>
              </SidebarGroupContent>
            </SidebarGroup>
          )}

          {/* Lists Group */}
          <SidebarGroup>
            <SidebarGroupLabel>Lists</SidebarGroupLabel>
            {isAdmin && (
              <SidebarGroupAction
                onClick={() => setShowCreateDialog(true)}
                title="Create new list"
              >
                <Plus />
                <span className="sr-only">Create new list</span>
              </SidebarGroupAction>
            )}
            <SidebarGroupContent>
              <SidebarMenu>
                {manualLists.length === 0 ? (
                  <div className="px-2 py-4 text-sm text-sidebar-foreground/70 text-center">
                    No lists yet
                  </div>
                ) : (
                  manualLists
                    .filter((collection) => collection.slug)
                    .map((collection) => listItem(collection, FolderHeart))
                )}
              </SidebarMenu>
            </SidebarGroupContent>
          </SidebarGroup>

        </SidebarContent>

        {/* Footer - Settings/Theme and User Profile */}
        <SidebarFooter>
          <SidebarMenu>
            <SidebarMenuItem>
              <div className="flex items-center justify-between w-full">
                {isAdmin && (
                  <SidebarMenuButton
                    asChild
                    tooltip="Settings"
                    className="flex-1"
                  >
                    <Link href="/settings" onClick={handleItemClick}>
                      <Settings className="size-4" />
                      <span>Settings</span>
                    </Link>
                  </SidebarMenuButton>
                )}
                <div className={isAdmin ? "ml-auto" : "ml-auto w-full flex justify-end"}>
                  <ThemeSwitcher />
                </div>
              </div>
            </SidebarMenuItem>
          </SidebarMenu>
          <NavUser user={user} />
        </SidebarFooter>
      </Sidebar>

      {/* Dialogs */}
      <CreateListDialog
        open={showCreateDialog}
        onOpenChange={setShowCreateDialog}
      />
      {dialogData && (
        <>
          <EditListDialog
            open={showEditDialog}
            onOpenChange={setShowEditDialog}
            list={dialogData}
            onUpdated={handleListUpdated}
          />
          <DuplicateListDialog
            open={showDuplicateDialog}
            onOpenChange={setShowDuplicateDialog}
            list={dialogData}
          />
          <DeleteListDialog
            open={showDeleteDialog}
            onOpenChange={setShowDeleteDialog}
            list={dialogData}
            onDeleted={handleListDeleted}
          />
          <ShareListDialog
            open={showShareDialog}
            onOpenChange={setShowShareDialog}
            list={dialogData}
            onUpdated={handleListUpdated}
          />
        </>
      )}
    </>
  );
}
