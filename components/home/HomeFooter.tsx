import Image from "next/image";
import { ExternalLink, Printer } from "lucide-react";

export function HomeFooter({
  bggUsername,
  printLabel,
}: {
  /** Links to the BGG collection when set */
  bggUsername: string | null;
  /** Null hides the print button */
  printLabel: string | null;
}) {
  return (
    <footer className="border-t border-border py-6 px-6 print:hidden">
      <div className="max-w-7xl mx-auto lg:mx-0 lg:max-w-none flex flex-col items-center gap-4">
        <a
          href="https://boardgamegeek.com"
          target="_blank"
          rel="noopener noreferrer"
          className="group px-4 py-2 rounded-lg hover:bg-muted/50 transition-all"
        >
          {/* Light mode logo */}
          <Image
            src="/powered-by-bgg-rgb.svg"
            alt="Powered by BoardGameGeek"
            width={200}
            height={40}
            className="h-10 w-auto opacity-80 group-hover:opacity-100 transition-opacity dark:hidden"
          />
          {/* Dark mode logo */}
          <Image
            src="/powered-by-bgg.svg"
            alt="Powered by BoardGameGeek"
            width={200}
            height={40}
            className="h-10 w-auto opacity-80 group-hover:opacity-100 transition-opacity hidden dark:block"
          />
        </a>
        <div className="flex items-center gap-3 text-muted-foreground text-xs">
          {bggUsername && (
            <>
              <a
                href={`https://boardgamegeek.com/collection/user/${bggUsername}`}
                className="hover:text-primary transition-colors inline-flex items-center gap-1"
                target="_blank"
                rel="noopener noreferrer"
              >
                View on BGG
                <ExternalLink className="size-3" />
              </a>
              {printLabel && <span>•</span>}
            </>
          )}
          {printLabel && (
            <button
              onClick={() => window.print()}
              className="hover:text-primary transition-colors inline-flex items-center gap-1"
            >
              <Printer className="size-3" />
              {printLabel}
            </button>
          )}
        </div>
      </div>
    </footer>
  );
}
