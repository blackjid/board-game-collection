"use client"

import * as React from "react"
import { Autocomplete as AutocompletePrimitive } from "@base-ui/react/autocomplete"
import { SearchIcon } from "lucide-react"

interface Action {
  id: string
  content: React.ReactNode
  onSelect: () => void
  /** A search result that does not answer what is typed now: Enter skips it */
  stale?: boolean
}

interface ActionGroup {
  heading?: string
  actions: Action[]
}

const isGroup = (row: unknown): row is ActionGroup =>
  !!row && typeof row === "object" && "actions" in row

/**
 * A search box over a list of actions, for use inside a PopoverContent. The
 * value is free text and nothing is filtered here. `rows` are shown in order:
 * groups of actions, and anything else (loading, errors, separators) as given.
 */
function Autocomplete({
  value,
  onValueChange,
  rows,
  ...inputProps
}: {
  value: string
  /** Only what the user types: never the item they pick, nor a reset */
  onValueChange: (value: string) => void
  rows: (ActionGroup | React.ReactNode)[]
  placeholder: string
  maxLength: number
}) {
  // Base UI needs the values in order to keep the highlight right, and each
  // item's index so it is right at once when the list reorders
  const ids = rows.filter(isGroup).flatMap((group) => group.actions.map((a) => a.id))

  return (
    <AutocompletePrimitive.Root
      inline
      open
      mode="none"
      items={ids}
      autoHighlight="always"
      keepHighlight
      loopFocus={false}
      value={value}
      onValueChange={(next, { reason }) => {
        if (reason === "input-change") onValueChange(next)
      }}
    >
      <div
        data-slot="autocomplete"
        className="bg-popover text-popover-foreground flex h-full w-full flex-col overflow-hidden rounded-md"
      >
        <div
          data-slot="autocomplete-input-wrapper"
          className="flex h-9 items-center gap-2 border-b px-3"
        >
          <SearchIcon className="size-4 shrink-0 opacity-50" />
          <AutocompletePrimitive.Input
            data-slot="autocomplete-input"
            autoCorrect="off"
            spellCheck={false}
            className="placeholder:text-muted-foreground flex h-10 w-full bg-transparent py-3 text-base md:text-sm outline-none focus-visible:outline-none focus:outline-none ring-0 focus-visible:ring-0 focus:ring-0"
            onKeyDown={(event) => {
              // Base UI would pick the highlighted item with Space in an empty box
              const space = event.key === " " && !event.currentTarget.value
              const stale =
                event.key === "Enter" &&
                !!event.currentTarget
                  .closest("[data-slot=autocomplete]")
                  ?.querySelector("[data-highlighted][data-stale]")
              if (space || stale) event.preventBaseUIHandler()
              if (stale) event.preventDefault()
            }}
            {...inputProps}
          />
        </div>
        <AutocompletePrimitive.List
          data-slot="autocomplete-list"
          aria-label="Suggestions"
          className="max-h-[300px] scroll-py-1 overflow-x-hidden overflow-y-auto"
        >
          {rows.map((row, index) =>
            isGroup(row) ? (
              <AutocompletePrimitive.Group
                key={row.heading ?? row.actions[0]?.id ?? index}
                data-slot="autocomplete-group"
                className="text-foreground overflow-hidden p-1"
              >
                {row.heading && (
                  <AutocompletePrimitive.GroupLabel
                    data-slot="autocomplete-group-label"
                    className="text-muted-foreground px-2 py-1.5 text-xs font-medium"
                  >
                    {row.heading}
                  </AutocompletePrimitive.GroupLabel>
                )}
                {row.actions.map((action) => (
                  <AutocompletePrimitive.Item
                    key={action.id}
                    value={action.id}
                    index={ids.indexOf(action.id)}
                    onClick={action.onSelect}
                    data-slot="autocomplete-item"
                    data-stale={action.stale || undefined}
                    className="data-highlighted:bg-accent data-highlighted:text-accent-foreground [&_svg:not([class*='text-'])]:text-muted-foreground relative flex cursor-default items-center gap-2 rounded-sm px-2 py-1.5 text-sm outline-hidden select-none [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4"
                  >
                    {action.content}
                  </AutocompletePrimitive.Item>
                ))}
              </AutocompletePrimitive.Group>
            ) : (
              <React.Fragment key={index}>{row}</React.Fragment>
            )
          )}
        </AutocompletePrimitive.List>
      </div>
    </AutocompletePrimitive.Root>
  )
}

export { Autocomplete }
