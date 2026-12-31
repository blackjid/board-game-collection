import Link from "next/link";
import { ChevronRight } from "lucide-react";

import { PageHeader } from "@/components/PageHeader";
import { settingsGroups } from "@/components/settings-sections";
import { pageWidth } from "@/lib/page-width";
import { cn } from "@/lib/utils";

/** A phone's front page of the settings: what the sidebar has on wider windows */
export function SettingsIndex({ askEnabled }: { askEnabled: boolean }) {
  return (
    <>
      <PageHeader
        width="narrow"
        title="Settings"
        phoneBack={{ href: "/", label: "Games" }}
        backWithin={/^\/settings/}
      />
      <nav aria-label="Settings" className={cn(pageWidth("narrow"), "space-y-6 pt-1 pb-12")}>
        {settingsGroups(askEnabled).map(({ label, sections }) => (
          <section key={label}>
            <h2 className="px-4 pb-2 text-[13px] text-muted-foreground">{label}</h2>
            <ul className="overflow-hidden rounded-2xl bg-card">
              {sections.map(({ id, label, Icon }) => (
                <li key={id} className="group">
                  <Link
                    href={`/settings?section=${id}`}
                    className="flex items-center gap-3.5 pl-4 outline-none focus-visible:bg-foreground/10 active:bg-foreground/10"
                  >
                    <Icon className="size-5 shrink-0 text-muted-foreground" aria-hidden />
                    {/* The line starts at the words */}
                    <span className="flex min-h-13 min-w-0 flex-1 items-center gap-3 border-t pr-3.5 text-base group-first:border-t-0">
                      <span className="min-w-0 flex-1 truncate">{label}</span>
                      <ChevronRight className="size-4 shrink-0 text-muted-foreground" aria-hidden />
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        ))}
      </nav>
    </>
  );
}
