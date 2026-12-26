import Link from "next/link";
import { LogIn, Settings as SettingsIcon } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { cn } from "@/lib/utils";

/** Empty main collection: the steps to fill it */
export function Onboarding({ loggedIn, bggUsername }: { loggedIn: boolean; bggUsername: string | null }) {
  return (
    <div className="text-center py-16 sm:py-24">
      <div className="relative inline-block mb-6">
        <div className="text-7xl sm:text-8xl animate-bounce">🎲</div>
        <div className="absolute -top-2 -right-2 w-6 h-6 bg-primary rounded-full animate-ping opacity-75" />
      </div>
      <h2 className="text-2xl sm:text-3xl font-bold text-foreground mb-3">
        Welcome to Your Collection!
      </h2>
      <p className="text-muted-foreground mb-8 max-w-md mx-auto">
        Get started by setting up your BoardGameGeek collection. It only takes a minute!
      </p>

      {/* Onboarding Steps */}
      <div className="max-w-sm mx-auto mb-8">
        <div className="space-y-4 text-left">
          <Card className={cn("py-0", loggedIn && "border-emerald-500/50")}>
            <CardContent className="flex items-center gap-4 py-4">
              <div className={cn(
                "size-8 rounded-full flex items-center justify-center text-sm font-bold",
                loggedIn ? "bg-emerald-500 text-white" : "bg-muted text-muted-foreground"
              )}>
                {loggedIn ? "✓" : "1"}
              </div>
              <div className="flex-1">
                <p className={cn("font-medium", loggedIn ? "text-emerald-400" : "text-foreground")}>
                  Login as admin
                </p>
                <p className="text-muted-foreground text-sm">Access the settings panel</p>
              </div>
            </CardContent>
          </Card>

          <Card className={cn("py-0", bggUsername && "border-emerald-500/50")}>
            <CardContent className="flex items-center gap-4 py-4">
              <div className={cn(
                "size-8 rounded-full flex items-center justify-center text-sm font-bold",
                bggUsername ? "bg-emerald-500 text-white" : "bg-muted text-muted-foreground"
              )}>
                {bggUsername ? "✓" : "2"}
              </div>
              <div className="flex-1">
                <p className={cn("font-medium", bggUsername ? "text-emerald-400" : "text-foreground")}>
                  Set your BGG username
                </p>
                <p className="text-muted-foreground text-sm">Connect to BoardGameGeek</p>
              </div>
            </CardContent>
          </Card>

          <Card className="py-0">
            <CardContent className="flex items-center gap-4 py-4">
              <div className="size-8 rounded-full bg-muted text-muted-foreground flex items-center justify-center text-sm font-bold">
                3
              </div>
              <div className="flex-1">
                <p className="font-medium text-foreground">Sync your collection</p>
                <p className="text-muted-foreground text-sm">Import games from BGG</p>
              </div>
            </CardContent>
          </Card>
        </div>
      </div>

      {loggedIn ? (
        <Button asChild size="lg" className="gap-2 shadow-lg shadow-primary/20">
          <Link href="/settings?section=collection">
            <SettingsIcon className="size-5" />
            Go to Settings
          </Link>
        </Button>
      ) : (
        <Button asChild size="lg" className="gap-2 shadow-lg shadow-primary/20">
          <Link href="/login">
            <LogIn className="size-5" />
            Login to Get Started
          </Link>
        </Button>
      )}
    </div>
  );
}
