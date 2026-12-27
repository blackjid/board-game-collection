import Image from "next/image";

export function HomeFooter() {
  return (
    <footer className="py-6 px-6 print:hidden">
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
      </div>
    </footer>
  );
}
