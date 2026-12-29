"use client";

import { useRouter } from "next/navigation";
import { AddGamesToListDialog } from "@/components/AddGamesToListDialog";
import {
  DeleteListDialog,
  DuplicateListDialog,
  EditListDialog,
  ShareListDialog,
} from "@/components/ListDialogs";

export type ListDialog = "edit" | "duplicate" | "share" | "delete" | "addGames";

interface ListManagementDialogsProps {
  list: {
    id: string;
    name: string;
    slug?: string | null;
    description: string | null;
    isPublic?: boolean;
    isWishlist?: boolean;
    shareToken?: string | null;
    type: string;
    autoRuleType?: string | null;
    autoRuleConfig?: string | null;
  };
  open: ListDialog | null;
  onClose: () => void;
  existingGameIds: Set<string>;
  showContributor: boolean;
  onGamesAdded: () => void;
}

/** The dialogs that manage the list being viewed */
export function ListManagementDialogs({
  list,
  open,
  onClose,
  existingGameIds,
  showContributor,
  onGamesAdded,
}: ListManagementDialogsProps) {
  const router = useRouter();
  const info = {
    id: list.id,
    name: list.name,
    slug: list.slug ?? null,
    description: list.description,
    type: list.type,
    isPublic: list.isPublic,
    isWishlist: list.isWishlist,
    shareToken: list.shareToken,
    autoRuleType: list.autoRuleType,
    autoRuleConfig: list.autoRuleConfig,
  };
  const dialog = (name: ListDialog) => ({
    open: open === name,
    onOpenChange: (next: boolean) => {
      if (!next) onClose();
    },
  });

  return (
    <>
      <EditListDialog {...dialog("edit")} list={info} />
      <DuplicateListDialog {...dialog("duplicate")} list={info} />
      <ShareListDialog
        {...dialog("share")}
        list={info}
        onUpdated={() => router.refresh()}
      />
      <DeleteListDialog {...dialog("delete")} list={info} />
      <AddGamesToListDialog
        {...dialog("addGames")}
        listId={list.id}
        listName={list.name}
        existingGameIds={existingGameIds}
        showContributor={showContributor}
        isWishlist={list.isWishlist}
        onGamesAdded={onGamesAdded}
      />
    </>
  );
}
