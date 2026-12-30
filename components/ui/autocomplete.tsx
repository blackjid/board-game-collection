"use client"

import * as React from "react"
import { Autocomplete as AutocompletePrimitive } from "@base-ui/react/autocomplete"
import { SearchIcon } from "lucide-react"

interface Action {
  id: string
  content: React.ReactNode
  onSelect: () => void
  /** A search result that does not answer what is typed now: Enter ignores it */
  stale?: boolean
}

interface ActionGroup {
  heading?: string
  actions: Action[]
}

const isGroup = (row: unknown): row is ActionGroup =>
  !!row && typeof row === "object" && "actions" in row

interface Highlight {
  value: string
  ids: string[]
  active: string | null
  byPointer?: boolean
}

/**
 * Typing goes to the first item. Otherwise the highlight stays on its item
 * wherever that moves, also while it is hidden for a reload. It falls back to
 * the first one if its item was the only, or the last, one to go.
 */
function nextHighlight(prev: Highlight, value: string, ids: string[]) {
  if (prev.value === value && prev.active !== null) {
    const gone = prev.ids.filter((id) => !ids.includes(id))
    if (gone.at(-1) !== prev.active) return prev.active
  }
  return ids[0] ?? null
}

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
  onValueChange: (value: string) => void
  rows: (ActionGroup | React.ReactNode)[]
  placeholder: string
  maxLength: number
}) {
  const actions = rows.filter(isGroup).flatMap((group) => group.actions)
  const ids = actions.map((action) => action.id)

  // Base UI can only highlight by position, so the highlight is kept here
  const [highlight, setHighlight] = React.useState<Highlight>(() => ({
    value,
    ids,
    active: ids[0] ?? null,
  }))
  if (highlight.value !== value || highlight.ids.join() !== ids.join()) {
    setHighlight({ value, ids, active: nextHighlight(highlight, value, ids) })
  }
  const { active, byPointer } = highlight
  const moveTo = (id: string, byPointer = false) =>
    setHighlight((prev) => ({ ...prev, active: id, byPointer }))

  // Base UI's own item ids are positional, so they change as the list reloads
  const listId = React.useId()
  const itemId = (id: string) => `${listId}-${id}`

  const root = React.useRef<HTMLDivElement>(null)
  React.useLayoutEffect(() => {
    const item = root.current?.querySelector("[role=option][data-highlighted]")
    if (!item || byPointer) return
    // The first item of a group brings its heading into view
    const before = item.previousElementSibling
    if (before?.getAttribute("role") !== "option") {
      before?.scrollIntoView?.({ block: "nearest" })
    }
    item.scrollIntoView?.({ block: "nearest" })
  }, [active, byPointer])

  function handleKeyDown(
    event: Parameters<
      NonNullable<AutocompletePrimitive.Input.Props["onKeyDown"]>
    >[0]
  ) {
    const { key } = event
    // Base UI would take Space in an empty box, and prevent the typing of it
    if (key === " " && !value) return event.preventBaseUIHandler()
    if (!["ArrowDown", "ArrowUp", "Home", "End", "Enter"].includes(key)) return
    event.preventBaseUIHandler()
    // An IME is composing
    if (event.nativeEvent.isComposing || event.keyCode === 229) return
    // Also keeps Enter from submitting a form
    event.preventDefault()
    if (key === "Enter") {
      const action = actions.find((a) => a.id === active)
      if (action && !action.stale) action.onSelect()
      return
    }
    const at = active === null ? -1 : ids.indexOf(active)
    const next =
      ids[
        key === "Home" ? 0
        : key === "End" ? ids.length - 1
        : at + (key === "ArrowDown" ? 1 : -1)
      ]
    if (next !== undefined) moveTo(next)
  }

  return (
    <AutocompletePrimitive.Root
      inline
      open
      // Base UI must never highlight by itself: its list would click that item
      // on an Enter meant for a button in the list
      highlightItemOnHover={false}
      value={value}
      onValueChange={onValueChange}
    >
      <div
        ref={root}
        data-slot="autocomplete"
        className="bg-popover text-popover-foreground max-md:rounded-2xl max-md:bg-transparent flex h-full w-full flex-col overflow-hidden rounded-md"
      >
        <div
          data-slot="autocomplete-input-wrapper"
          className="max-md:border-foreground/12 flex h-9 items-center gap-2 border-b px-3 max-md:h-12 max-md:px-4"
        >
          <SearchIcon className="size-4 shrink-0 opacity-50" />
          <AutocompletePrimitive.Input
            data-slot="autocomplete-input"
            aria-activedescendant={
              active !== null && ids.includes(active) ? itemId(active) : undefined
            }
            autoCorrect="off"
            spellCheck={false}
            className="placeholder:text-muted-foreground flex h-10 w-full bg-transparent py-3 text-base md:text-sm outline-none focus-visible:outline-none focus:outline-none ring-0 focus-visible:ring-0 focus:ring-0"
            onKeyDown={handleKeyDown}
            {...inputProps}
          />
        </div>
        <AutocompletePrimitive.List
          data-slot="autocomplete-list"
          aria-label="Suggestions"
          // A button in the list (Retry) goes away when used: keep the typing
          onClick={(event) => {
            if ((event.target as Element).closest("button")) {
              root.current?.querySelector("input")?.focus()
            }
          }}
          className="max-h-[300px] scroll-py-1 overflow-x-hidden overflow-y-auto"
        >
          {rows.map((row, index) =>
            isGroup(row) ? (
              <AutocompletePrimitive.Group
                key={row.heading ?? row.actions[0]?.id ?? index}
                data-slot="autocomplete-group"
                className="text-foreground overflow-hidden p-1 max-md:p-1.5"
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
                    render={<div id={itemId(action.id)} />}
                    value={action.id}
                    onClick={action.onSelect}
                    data-slot="autocomplete-item"
                    data-highlighted={action.id === active ? "" : undefined}
                    aria-selected={action.id === active}
                    onPointerMove={() => {
                      if (action.id !== active) moveTo(action.id, true)
                    }}
                    className="data-highlighted:bg-accent data-highlighted:text-accent-foreground [&_svg:not([class*='text-'])]:text-muted-foreground relative flex cursor-default items-center gap-2 rounded-sm px-2 py-1.5 text-sm outline-hidden select-none max-md:min-h-11 max-md:gap-3 max-md:rounded-xl max-md:px-3 max-md:text-[15px] max-md:data-highlighted:bg-foreground/10 [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4"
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
