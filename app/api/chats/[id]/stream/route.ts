import { NextRequest, NextResponse } from "next/server";
import { apiRoute } from "@/lib/api-route";
import { followAnswer } from "@/lib/chat-jobs";
import { requireAsker } from "@/lib/chat-route";
import type { AnswerEvent } from "@/lib/chat-types";
import { getChat } from "@/lib/chats";

/** Proxies close a connection that says nothing */
const HEARTBEAT_MS = 15_000;

/**
 * The answer being written, as server-sent events (AnswerEvent). 204 when none
 * is, which also tells an EventSource to stop trying: read the chat instead.
 */
export const GET = apiRoute(
  "Failed to follow the answer",
  async (request: NextRequest, { params }: { params: Promise<{ id: string }> }) => {
    const user = await requireAsker();
    const { id } = await params;
    await getChat(user.id, id); // 404 for someone else's

    const encoder = new TextEncoder();
    let leave: (() => void) | null = null;
    let heartbeat: NodeJS.Timeout | undefined;
    const finish = () => {
      clearInterval(heartbeat);
      leave?.();
    };
    const stream = new ReadableStream<Uint8Array>({
      start(controller) {
        const close = () => {
          finish();
          try {
            controller.close();
          } catch {
            // The reader left first
          }
        };
        leave = followAnswer(id, (event: AnswerEvent) => {
          controller.enqueue(encoder.encode(`data: ${JSON.stringify(event)}\n\n`));
          if (event.type === "end") close();
        });
        if (!leave) return;
        heartbeat = setInterval(() => controller.enqueue(encoder.encode(": still here\n\n")), HEARTBEAT_MS);
        if (request.signal.aborted) close();
        else request.signal.addEventListener("abort", close, { once: true });
      },
      cancel: finish,
    });
    if (!leave) return new NextResponse(null, { status: 204 });

    return new NextResponse(stream, {
      headers: {
        "Content-Type": "text/event-stream",
        // no-transform: compressing would hold the words back
        "Cache-Control": "no-store, no-transform",
        "X-Accel-Buffering": "no",
      },
    });
  }
);
