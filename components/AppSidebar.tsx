"use client";

import { useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { canManageCollection } from "@/lib/roles";
import { usePathname, useRouter } from "next/navigation";
import {
  Library,
  FolderHeart,
  Plus,
  Settings,
  History,
  Pencil,
  Trash2,
  Globe,
  Share2,
  Link as LinkIcon,
  ChartColumn,
  Zap,
} from "lucide-react";

import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupContent,
  SidebarGroupLabel,
  SidebarHeader,
  SidebarMenu,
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
import { SidebarHeaderButtons } from "@/components/SidebarHeaderButtons";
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
  user: CurrentUser | null;
}

// 40px high on phones, for the finger
const NAV_ITEM =
  "h-10 gap-2.5 rounded-lg px-2.5 font-medium text-muted-foreground md:h-[34px]";
const GROUP_LABEL =
  "h-auto px-2.5 pt-[18px] pb-1.5 text-[13px] font-normal text-muted-foreground";

/** How a list is shared, as an icon after its name */
function SharedIcon({ list }: { list: SidebarCollection }) {
  const [Icon, label] = list.isPublic
    ? [Globe, "Public list"]
    : list.shareToken
      ? [LinkIcon, "Share link enabled"]
      : [null, ""];
  if (!Icon) return null;
  return (
    <span role="img" aria-label={label} title={label}>
      <Icon className="size-[13px]" />
    </span>
  );
}

// ============================================================================
// Main AppSidebar Component
// ============================================================================

export function AppSidebar({ collections, user }: AppSidebarProps) {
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
  const canManage = canManageCollection(user);

  // The dialogs follow refreshed data, not the copy taken when the menu opened
  const dialogList =
    collections.find((c) => c.id === selectedList?.id) ?? selectedList;

  // Separate primary collection from different list types
  const primaryCollection = collections.find((c) => c.isPrimary);
  const manualLists = collections.filter((c) => !c.isPrimary && c.type === "manual");
  const automaticLists = collections.filter((c) => c.type === "automatic");

  // Determine active states - check if we're viewing a list by slug
  const isGamesActive = pathname === "/" || pathname.startsWith("/game/");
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

  /** A list's sidebar entry, with its menu for those who may edit it */
  const listItem = (collection: SidebarCollection) => {
    const link = (
      <SidebarMenuButton
        className={NAV_ITEM}
        isActive={currentListSlug === collection.slug}
        render={<Link href={`/lists/${collection.slug}`} onClick={handleItemClick} />}
      >
        {collection.type === "automatic" ? (
          <Zap aria-hidden />
        ) : collection.cover ? (
          <Image
            src={collection.cover}
            alt=""
            width={18}
            height={18}
            className="size-[18px] shrink-0 rounded-[3px] object-contain"
          />
        ) : (
          <span className="size-[18px] shrink-0 rounded-[3px] bg-foreground/15" aria-hidden />
        )}
        <span className="flex min-w-0 flex-1 items-center gap-1.5">
          <span className="truncate" title={collection.name}>{collection.name}</span>
          <SharedIcon list={collection} />
        </span>
        <span className="text-[13px] font-normal tabular-nums">{collection.gameCount}</span>
      </SidebarMenuButton>
    );
    return (
      <SidebarMenuItem key={collection.id}>
        {canManage ? (
          <ContextMenu>
            <ContextMenuTrigger render={link} />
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
        {/* The collection's name */}
        <SidebarHeader className="group/header flex-row items-center gap-1 px-3 pt-3.5 pb-2">
          <Link
            href="/"
            onClick={handleItemClick}
            className="min-w-0 flex-1 truncate rounded-lg px-2.5 py-1.5 text-base font-semibold tracking-tight"
          >
            {primaryCollection?.name || "My Collection"}
          </Link>
          <SidebarHeaderButtons />
        </SidebarHeader>

        <SidebarContent className="gap-0">
          <SidebarGroup className="px-3 py-0">
            <SidebarMenu className="gap-0.5">
              <SidebarMenuItem>
                <SidebarMenuButton className={NAV_ITEM} isActive={isGamesActive} render={<Link href="/" onClick={handleItemClick} />}>
                  <Library />
                  <span>Games</span>
                </SidebarMenuButton>
              </SidebarMenuItem>
              {/* Play data is for signed-in users */}
              {user && (
                <>
                  <SidebarMenuItem>
                    <SidebarMenuButton className={NAV_ITEM} isActive={isPlaysActive} render={<Link href="/plays" onClick={handleItemClick} />}>
                      <History />
                      <span>Plays</span>
                    </SidebarMenuButton>
                  </SidebarMenuItem>
                  <SidebarMenuItem>
                    <SidebarMenuButton className={NAV_ITEM} isActive={isStatsActive} render={<Link href="/stats" onClick={handleItemClick} />}>
                      <ChartColumn />
                      <span>Statistics</span>
                    </SidebarMenuButton>
                  </SidebarMenuItem>
                </>
              )}
            </SidebarMenu>
          </SidebarGroup>

          {automaticLists.length > 0 && (
            <SidebarGroup className="px-3 py-0">
              <SidebarGroupLabel className={GROUP_LABEL}>Smart lists</SidebarGroupLabel>
              <SidebarGroupContent>
                <SidebarMenu className="gap-0.5">
                  {automaticLists.filter((collection) => collection.slug).map(listItem)}
                </SidebarMenu>
              </SidebarGroupContent>
            </SidebarGroup>
          )}

          <SidebarGroup className="px-3 py-0">
            <SidebarGroupLabel className={GROUP_LABEL}>Lists</SidebarGroupLabel>
            <SidebarGroupContent>
              <SidebarMenu className="gap-0.5">
                {manualLists.filter((collection) => collection.slug).map(listItem)}
                {canManage ? (
                  <SidebarMenuItem>
                    <SidebarMenuButton className={NAV_ITEM} onClick={() => setShowCreateDialog(true)}>
                      <Plus />
                      <span>New list</span>
                    </SidebarMenuButton>
                  </SidebarMenuItem>
                ) : (
                  manualLists.length === 0 && (
                    <li className="px-2.5 py-2 text-muted-foreground">No lists yet</li>
                  )
                )}
              </SidebarMenu>
            </SidebarGroupContent>
          </SidebarGroup>
        </SidebarContent>

        <SidebarFooter className="gap-0.5 px-3 pb-3.5">
          {isAdmin && (
            <SidebarMenu>
              <SidebarMenuItem>
                <SidebarMenuButton className={NAV_ITEM} render={<Link href="/settings" onClick={handleItemClick} />}>
                  <Settings />
                  <span>Settings</span>
                </SidebarMenuButton>
              </SidebarMenuItem>
            </SidebarMenu>
          )}
          <div className="flex items-center gap-1 [&>button]:size-10 md:[&>button]:size-9">
            <div className="min-w-0 flex-1">
              <NavUser user={user} />
            </div>
            <ThemeSwitcher />
          </div>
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
