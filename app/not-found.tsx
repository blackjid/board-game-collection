import Link from "next/link";
import { Button } from "@/components/ui/button";

// Also what hidden games and private lists show: never say which it was
export default function NotFound() {
  return (
    <div className="flex-1 min-h-screen w-full bg-background text-foreground flex items-center justify-center px-6">
      <div className="text-center">
        <h1 className="text-3xl font-semibold tracking-tight mb-3">Page not found</h1>
        <p className="text-muted-foreground mb-8">
          It may have moved, or you may need to sign in to see it.
        </p>
        <Button render={<Link href="/" />}>Back to collection</Button>
      </div>
    </div>
  );
}
