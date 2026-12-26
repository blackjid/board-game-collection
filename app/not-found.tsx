import Link from "next/link";
import { Button } from "@/components/ui/button";

// Also what hidden games and private lists show: never say which it was
export default function NotFound() {
  return (
    <div className="flex-1 min-h-screen w-full bg-background text-foreground flex items-center justify-center px-6">
      <div className="text-center">
        <h1 className="text-4xl font-black mb-4">Not Found</h1>
        <p className="text-muted-foreground mb-8">
          The page you&apos;re looking for doesn&apos;t exist.
        </p>
        <Button asChild>
          <Link href="/">Back to Collection</Link>
        </Button>
      </div>
    </div>
  );
}
