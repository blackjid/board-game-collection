"use client";

import { useState } from "react";
import { Download } from "lucide-react";

import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { SidebarMenu, SidebarMenuButton, SidebarMenuItem } from "@/components/ui/sidebar";
import { NAV_ITEM } from "@/components/SidebarHeaderButtons";
import { isAppleTouch, promptInstall, useInstallState } from "@/lib/install-prompt";

/**
 * What installs the app, or null once it is installed: the browser does not
 * always offer it. Render `steps` beside the button that calls `install`.
 */
export function useInstallApp() {
  const state = useInstallState();
  const [showSteps, setShowSteps] = useState(false);
  if (state === "hidden" && !showSteps) return null;

  const install = async () => {
    if (!(await promptInstall())) setShowSteps(true);
  };

  const list =
    showSteps && isAppleTouch()
      ? ["Open the browser's Share menu.", "Choose “Add to Home Screen”.", "Tap “Add”."]
      : [
          "Open the browser's menu (⋮).",
          "Choose “Add to Home screen” or “Install app”.",
          "Tap “Install”.",
        ];

  return {
    install,
    steps: (
      <Dialog open={showSteps} onOpenChange={setShowSteps}>
        <DialogContent className="sm:max-w-sm">
          <DialogHeader>
            <DialogTitle>Install the app</DialogTitle>
            <DialogDescription>Your browser installs it from its own menu:</DialogDescription>
          </DialogHeader>
          <ol className="list-decimal space-y-2 pl-5 text-sm">
            {list.map((step) => (
              <li key={step}>{step}</li>
            ))}
          </ol>
        </DialogContent>
      </Dialog>
    ),
  };
}

/** The sidebar's entry; a phone has it in the bar's "More" */
export function InstallApp() {
  const app = useInstallApp();
  if (!app) return null;
  return (
    <>
      <SidebarMenu>
        <SidebarMenuItem>
          <SidebarMenuButton className={NAV_ITEM} onClick={app.install}>
            <Download />
            <span>Install app</span>
          </SidebarMenuButton>
        </SidebarMenuItem>
      </SidebarMenu>
      {app.steps}
    </>
  );
}
