"use client";

import { useEffect } from "react";
import { Button } from "@/components/ui/button";

export default function Error({ error, retry }: { error: unknown; retry: () => void }) {
  useEffect(() => {
    console.error(error);
  }, [error]);

  return (
    <div className="flex-1 min-h-screen w-full bg-background text-foreground flex items-center justify-center px-6">
      <div role="alert" className="text-center">
        <h1 className="text-3xl font-black mb-4">Something went wrong</h1>
        <p className="text-muted-foreground mb-8">The page could not be loaded.</p>
        <Button onClick={() => retry()}>Try again</Button>
      </div>
    </div>
  );
}
