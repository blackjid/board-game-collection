"use client"

import * as React from "react"
import { Dialog as DialogPrimitive } from "@base-ui/react/dialog"
import { XIcon } from "lucide-react"

import { cn } from "@/lib/utils"
import { useInitialFocus } from "@/components/ui/initial-focus"

// Was a picker open when the overlay was pressed? Read then: a touch press has
// closed it before the click that would close the dialog
let pickerUnderPress = false

function Dialog({ onOpenChange, ...props }: DialogPrimitive.Root.Props) {
  return (
    <DialogPrimitive.Root
      {...props}
      onOpenChange={(open, details) => {
        // That press only closes the picker, and keeps the form
        if (details.reason === "outside-press" && pickerUnderPress) {
          return details.cancel()
        }
        onOpenChange?.(open, details)
      }}
    />
  )
}

function DialogTrigger({
  ...props
}: DialogPrimitive.Trigger.Props) {
  return <DialogPrimitive.Trigger data-slot="dialog-trigger" {...props} />
}

function DialogPortal({
  ...props
}: DialogPrimitive.Portal.Props) {
  return <DialogPrimitive.Portal data-slot="dialog-portal" {...props} />
}

function DialogClose({
  ...props
}: DialogPrimitive.Close.Props) {
  return <DialogPrimitive.Close data-slot="dialog-close" {...props} />
}

function DialogOverlay({
  className,
  ...props
}: DialogPrimitive.Backdrop.Props) {
  return (
    <DialogPrimitive.Backdrop
      data-slot="dialog-overlay"
      // Also dim for a dialog opened from a dialog
      forceRender
      onPointerDown={() => {
        pickerUnderPress = !!document.querySelector(
          "[data-slot=popover-content][data-open]"
        )
      }}
      className={cn(
        "data-open:animate-in data-closed:animate-out data-closed:fade-out-0 data-open:fade-in-0 fixed inset-0 z-50 bg-black/50",
        className
      )}
      {...props}
    />
  )
}

function DialogContent({
  className,
  children,
  showCloseButton = true,
  fullOnPhone = false,
  ...props
}: DialogPrimitive.Popup.Props & {
  showCloseButton?: boolean
  /** For long forms: a phone gives it the screen, its header and footer always in sight */
  fullOnPhone?: boolean
}) {
  const focus = useInitialFocus()
  return (
    <DialogPortal data-slot="dialog-portal">
      <DialogOverlay />
      <DialogPrimitive.Popup
        data-slot="dialog-content"
        {...focus}
        data-full={fullOnPhone || undefined}
        className={cn(
          "group/dialog bg-background data-open:animate-in data-closed:animate-out data-closed:fade-out-0 data-open:fade-in-0 data-closed:zoom-out-95 data-open:zoom-in-95 fixed top-[50%] left-[50%] z-50 grid w-full max-w-[calc(100%-2rem)] translate-x-[-50%] translate-y-[-50%] gap-4 rounded-lg border p-6 shadow-lg duration-200 outline-none sm:max-w-lg",
          "max-md:rounded-2xl max-md:p-5",
          className,
          fullOnPhone &&
            "max-md:inset-0 max-md:block max-md:h-auto max-md:max-h-none max-md:w-auto max-md:max-w-none max-md:translate-none max-md:overflow-hidden max-md:rounded-none max-md:border-0 max-md:p-0"
        )}
        {...props}
      >
        {fullOnPhone ? (
          // Scrolls under the X, which stays. Not there for wider windows
          <div className="contents max-md:flex max-md:h-full max-md:flex-col max-md:gap-5 max-md:overflow-y-auto max-md:overscroll-contain max-md:px-4 max-md:[&>form]:flex max-md:[&>form]:flex-1 max-md:[&>form]:flex-col max-md:[&>form]:gap-5">
            {children}
          </div>
        ) : (
          children
        )}
        {showCloseButton && (
          <DialogPrimitive.Close
            data-slot="dialog-close"
            className="ring-offset-background focus:ring-ring absolute top-4 right-4 rounded-xs opacity-70 transition-opacity hover:opacity-100 focus:ring-2 focus:ring-offset-2 focus:outline-hidden disabled:pointer-events-none [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4 max-md:top-2.5 max-md:right-2.5 max-md:z-20 max-md:flex max-md:size-10 max-md:items-center max-md:justify-center max-md:rounded-full max-md:group-data-full/dialog:right-auto max-md:group-data-full/dialog:left-2 max-md:group-data-full/dialog:[&_svg:not([class*='size-'])]:size-5"
          >
            <XIcon />
            <span className="sr-only">Close</span>
          </DialogPrimitive.Close>
        )}
      </DialogPrimitive.Popup>
    </DialogPortal>
  )
}

function DialogHeader({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="dialog-header"
      className={cn(
        "flex flex-col gap-2 text-center sm:text-left",
        "max-md:pr-9 max-md:text-left max-md:group-data-full/dialog:sticky max-md:group-data-full/dialog:top-0 max-md:group-data-full/dialog:z-10 max-md:group-data-full/dialog:-mx-4 max-md:group-data-full/dialog:min-h-15 max-md:group-data-full/dialog:shrink-0 max-md:group-data-full/dialog:justify-center max-md:group-data-full/dialog:gap-0.5 max-md:group-data-full/dialog:border-b max-md:group-data-full/dialog:bg-background max-md:group-data-full/dialog:py-2 max-md:group-data-full/dialog:pr-4 max-md:group-data-full/dialog:pl-14",
        className
      )}
      {...props}
    />
  )
}

function DialogFooter({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="dialog-footer"
      className={cn(
        "flex flex-col-reverse gap-2 sm:flex-row sm:justify-end",
        "max-md:[&>button]:h-11 max-md:group-data-full/dialog:sticky max-md:group-data-full/dialog:bottom-0 max-md:group-data-full/dialog:z-10 max-md:group-data-full/dialog:-mx-4 max-md:group-data-full/dialog:mt-auto max-md:group-data-full/dialog:shrink-0 max-md:group-data-full/dialog:flex-row max-md:group-data-full/dialog:border-t max-md:group-data-full/dialog:bg-background max-md:group-data-full/dialog:px-4 max-md:group-data-full/dialog:pt-3 max-md:group-data-full/dialog:pb-[max(0.75rem,env(safe-area-inset-bottom))] max-md:group-data-full/dialog:[&>button]:h-12 max-md:group-data-full/dialog:[&>button:last-child]:flex-1",
        className
      )}
      {...props}
    />
  )
}

function DialogTitle({
  className,
  ...props
}: DialogPrimitive.Title.Props) {
  return (
    <DialogPrimitive.Title
      data-slot="dialog-title"
      className={cn("text-lg leading-none font-semibold", className)}
      {...props}
    />
  )
}

function DialogDescription({
  className,
  ...props
}: DialogPrimitive.Description.Props) {
  return (
    <DialogPrimitive.Description
      data-slot="dialog-description"
      className={cn("text-muted-foreground text-sm", className)}
      {...props}
    />
  )
}

export {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogOverlay,
  DialogPortal,
  DialogTitle,
  DialogTrigger,
}
