"use client";

import { useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { canManageCollection } from "@/lib/roles";
import { usePathname, useRouter } from "next/navigation";
import {
  FolderHeart,
  Gift,
  Plus,
  Settings,
  Pencil,
  Lock,
  LockOpen,
  Trash2,
  Globe,
  Share2,
  Link as LinkIcon,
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
import { InstallApp } from "@/components/InstallApp";
import { NavUser } from "@/components/NavUser";
import { navEntries } from "@/components/nav-entries";
import {
  GROUP_LABEL,
  NAV_ITEM,
  SidebarHeaderButtons,
} from "@/components/SidebarHeaderButtons";
import { WaitingBadge } from "@/components/WaitingBadge";
import { ThemeSwitcher } from "@/components/ThemeSwitcher";
import {
  CreateListDialog,
  EditListDialog,
  DeleteListDialog,
  DuplicateListDialog,
  ShareListDialog,
} from "@/components/ListDialogs";
import { LockedIcon } from "@/components/LockedIcon";
import { setListLocked } from "@/lib/collection-requests";
import { toastError } from "@/lib/toast-error";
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
  /** Whether this person has "Ask" */
  ask?: boolean;
}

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

export function AppSidebar({ collections, user, ask }: AppSidebarProps) {
  const pathname = usePathname();
  const router = useRouter();
  // On a phone this is the panel of lists under the title: the tab bar has the
  // sections, and the account has its own page
  const { isMobile, setOpenMobile } = useSidebar();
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
  const currentListSlug = pathname.startsWith("/lists/") ? pathname.split("/")[2] : null;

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

  const handleToggleLock = async (list: SidebarCollection) => {
    try {
      await setListLocked(list.id, !list.isLocked);
      router.refresh();
    } catch (error) {
      toastError(error, list.isLocked ? "Failed to unlock list" : "Failed to lock list");
    }
  };

  const handleListUpdated = () => {
    router.refresh();
  };

  // A new list is opened: the phone's panel must not stay over it
  const handleListCreated = ({ slug }: { slug: string | null }) => {
    setOpenMobile(false);
    router.push(`/lists/${slug}`);
    router.refresh();
  };

  const handleListDeleted = () => {
    setOpenMobile(false);
    // On its own page there is nothing left to show, nor for Back to return to
    if (dialogList?.slug === currentListSlug) router.replace("/");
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
    isWishlist: dialogList.isWishlist,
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
        ) : collection.isWishlist ? (
          <Gift aria-hidden />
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
          {collection.isLocked && <LockedIcon className="size-[13px]" />}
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
                Edit list
              </ContextMenuItem>
              <ContextMenuItem onClick={() => handleShare(collection)}>
                <Share2 className="size-4" />
                Share list
                {collection.shareToken && (
                  <LinkIcon className="size-3 ml-auto text-muted-foreground" />
                )}
              </ContextMenuItem>
              {collection.type === "manual" && !collection.isWishlist && (
                <ContextMenuItem onClick={() => handleDuplicate(collection)}>
                  <FolderHeart className="size-4" />
                  Duplicate list
                </ContextMenuItem>
              )}
              {collection.type === "manual" && (
                <ContextMenuItem onClick={() => void handleToggleLock(collection)}>
                  {collection.isLocked ? <LockOpen className="size-4" /> : <Lock className="size-4" />}
                  {collection.isLocked ? "Unlock list" : "Lock list"}
                </ContextMenuItem>
              )}
              <ContextMenuSeparator />
              <ContextMenuItem
                onClick={() => handleDelete(collection)}
                disabled={collection.isLocked}
                className="text-destructive focus:text-destructive"
              >
                <Trash2 className="size-4" />
                Delete list
                {collection.isLocked && <span className="ml-auto text-xs text-muted-foreground">Unlock first</span>}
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
      <Sidebar mobileTitle="Lists">
        {/* The collection's name */}
        <SidebarHeader className="group/header flex-row items-center gap-1 px-3 pt-3.5 pb-2 max-md:hidden">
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
              {navEntries(!!user, pathname, ask)
                .slice(0, isMobile ? 1 : undefined)
                .map(({ href, label, Icon, active }) => (
                  <SidebarMenuItem key={href}>
                    <SidebarMenuButton className={NAV_ITEM} isActive={active} render={<Link href={href} onClick={handleItemClick} />}>
                      <Icon />
                      <span className="flex-1">{isMobile ? "All games" : label}</span>
                      {isMobile && primaryCollection && (
                        <span className="text-[13px] font-normal tabular-nums">{primaryCollection.gameCount}</span>
                      )}
                      {href === "/plays" && <WaitingBadge />}
                    </SidebarMenuButton>
                  </SidebarMenuItem>
                ))}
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

        {!isMobile && (
        <SidebarFooter className="gap-0.5 px-3 pb-3.5">
          <InstallApp />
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
          <div className="flex items-center gap-1 [&>button]:size-9">
            <div className="min-w-0 flex-1">
              <NavUser user={user} />
            </div>
            <ThemeSwitcher />
          </div>
        </SidebarFooter>
        )}
      </Sidebar>

      {/* Dialogs */}
      <CreateListDialog
        open={showCreateDialog}
        onOpenChange={setShowCreateDialog}
        onCreated={handleListCreated}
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
            onDuplicated={handleListCreated}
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
