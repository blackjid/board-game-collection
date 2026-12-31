import type { Metadata } from "next";

import { ChatList } from "@/components/ask/ChatList";
import { PageHeader } from "@/components/PageHeader";
import { requireAskPage } from "@/lib/ask-page";
import { getChats } from "@/lib/chats";
import { pageWidth } from "@/lib/page-width";
import { cn } from "@/lib/utils";

export const dynamic = "force-dynamic";

export const metadata: Metadata = { title: "Archived chats" };

export default async function ArchivedChatsPage() {
  const user = await requireAskPage("/ask/archived");
  const chats = await getChats(user.id, true);
  return (
    <div className="min-h-screen min-w-0 flex-1 bg-background">
      <PageHeader title="Archived" width="narrow" back={{ href: "/ask", label: "Ask" }} />
      <main className={cn(pageWidth("narrow"), "pt-2 pb-14")}>
        <p className="mb-3 text-[15px] text-muted-foreground">
          {chats.length ? "Ask in one of them to bring it back." : "Nothing here."} Chats not used for 30 days move here.
        </p>
        <ChatList chats={chats} />
      </main>
    </div>
  );
}
