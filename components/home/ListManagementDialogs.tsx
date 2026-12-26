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
    shareToken?: string | null;
  };
  open: ListDialog | null;
  onClose: () => void;
  existingGameIds: Set<string>;
  showContributor: boolean;
}

/** The dialogs that manage the list being viewed */
export function ListManagementDialogs({
  list,
  open,
  onClose,
  existingGameIds,
  showContributor,
}: ListManagementDialogsProps) {
  const router = useRouter();
  const info = {
    id: list.id,
    name: list.name,
    slug: list.slug ?? null,
    description: list.description,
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
        list={{ ...info, isPublic: list.isPublic, shareToken: list.shareToken }}
        onUpdated={() => router.refresh()}
      />
      <DeleteListDialog {...dialog("delete")} list={info} />
      <AddGamesToListDialog
        {...dialog("addGames")}
        listId={list.id}
        listName={list.name}
        existingGameIds={existingGameIds}
        showContributor={showContributor}
        onGamesAdded={() => router.refresh()}
      />
    </>
  );
}
