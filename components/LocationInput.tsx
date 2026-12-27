"use client";

import { useState, useEffect, useRef, useCallback, useLayoutEffect } from "react";
import { Check, ChevronsUpDown, MapPin, Loader2, X } from "lucide-react";

import { cn, normalizeForSearch, onFormSubmit } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from "@/components/ui/command";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import type { SavedLocationData } from "@/types/play";
import { toast } from "sonner";
import { ErrorNote } from "@/components/ErrorNote";
import { useStableCallback } from "@/lib/hooks";
import { apiFetch } from "@/lib/api-client";

// ============================================================================
// Types
// ============================================================================

interface LocationInputProps {
  value: string;
  savedLocationId?: string | null;
  onChange: (locationName: string, savedLocationId?: string | null) => void;
  /** Fill in a nearby saved location. Only for new plays, never when editing. */
  autoDetect?: boolean;
  /** The value is only a default: a detected nearby location replaces it */
  replaceable?: boolean;
  className?: string;
}

interface Coordinates {
  latitude: number;
  longitude: number;
}

// Radius in meters to consider a location as "nearby"
const NEARBY_RADIUS_METERS = 200;

/**
 * Calculate distance between two coordinates using the Haversine formula
 * @returns Distance in meters
 */
function calculateDistance(
  lat1: number,
  lon1: number,
  lat2: number,
  lon2: number
): number {
  const R = 6371000; // Earth's radius in meters
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLon = ((lon2 - lon1) * Math.PI) / 180;
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos((lat1 * Math.PI) / 180) *
      Math.cos((lat2 * Math.PI) / 180) *
      Math.sin(dLon / 2) *
      Math.sin(dLon / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return R * c;
}

/**
 * Find the nearest saved location within a given radius
 */
function findNearbyLocation(
  coords: Coordinates,
  locations: SavedLocationData[],
  radiusMeters: number
): SavedLocationData | null {
  let nearestLocation: SavedLocationData | null = null;
  let nearestDistance = Infinity;

  for (const location of locations) {
    const distance = calculateDistance(
      coords.latitude,
      coords.longitude,
      location.latitude,
      location.longitude
    );
    if (distance <= radiusMeters && distance < nearestDistance) {
      nearestDistance = distance;
      nearestLocation = location;
    }
  }

  return nearestLocation;
}

// ============================================================================
// Location Input Component
// ============================================================================

export function LocationInput({
  value,
  savedLocationId,
  onChange,
  autoDetect = false,
  replaceable = false,
  className,
}: LocationInputProps) {
  const [open, setOpen] = useState(false);
  // What was typed since the list opened: the value it opens with filters nothing
  const [query, setQuery] = useState("");
  const [locations, setLocations] = useState<SavedLocationData[]>([]);
  const [loading, setLoading] = useState(true);
  const [autoDetectAttempted, setAutoDetectAttempted] = useState(false);

  // Location capture state
  const [gettingLocation, setGettingLocation] = useState(false);
  const [showSaveDialog, setShowSaveDialog] = useState(false);
  const [pendingCoords, setPendingCoords] = useState<Coordinates | null>(null);
  const [newLocationName, setNewLocationName] = useState("");
  const [savingLocation, setSavingLocation] = useState(false);
  const [loadError, setLoadError] = useState<unknown>(null);
  const [saveError, setSaveError] = useState<unknown>(null);

  // For auto-detection: onChange may change on every render
  const latestOnChange = useStableCallback(onChange);

  // A detection result arrives late: drop it if the user changed the field or
  // the dialog closed in the meantime
  const editedRef = useRef(false);
  const mountedRef = useRef(true);
  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  // Read by late geolocation answers
  const valueRef = useRef(value);
  const replaceableRef = useRef(replaceable);
  useLayoutEffect(() => {
    valueRef.current = value;
    replaceableRef.current = replaceable;
  });

  // Every change made by the user goes through here
  const change = (name: string, locationId: string | null) => {
    editedRef.current = true;
    onChange(name, locationId);
  };

  // Stable callback for auto-detection
  const autoSelectLocation = useCallback((location: SavedLocationData) => {
    if (editedRef.current || !mountedRef.current) return;
    latestOnChange(location.name, location.id);
  }, [latestOnChange]);

  const fetchLocations = useCallback(
    () =>
      apiFetch<{ locations?: SavedLocationData[] }>("/api/locations")
        .then((data) => setLocations(data.locations || []))
        .catch(setLoadError)
        .finally(() => setLoading(false)),
    []
  );

  const loadLocations = () => {
    setLoading(true);
    setLoadError(null);
    return fetchLocations();
  };

  // Load saved locations on mount
  useEffect(() => {
    fetchLocations();
  }, [fetchLocations]);

  // Auto-detect nearby location when locations are loaded
  useEffect(() => {
    // Only attempt once, and never over a location somebody chose
    if (
      !autoDetect ||
      autoDetectAttempted ||
      editedRef.current ||
      (!replaceable && (savedLocationId || value)) ||
      locations.length === 0
    ) {
      return;
    }

    setAutoDetectAttempted(true);

    // Check if geolocation is available
    if (!navigator.geolocation) {
      return;
    }

    // Try to get current location with a short timeout (don't block the UI)
    navigator.geolocation.getCurrentPosition(
      (position) => {
        const coords = {
          latitude: position.coords.latitude,
          longitude: position.coords.longitude,
        };
        const nearbyLocation = findNearbyLocation(coords, locations, NEARBY_RADIUS_METERS);
        if (nearbyLocation) {
          // Auto-fill with the nearby location
          autoSelectLocation(nearbyLocation);
        }
      },
      () => {
        // Silently fail - user may not have granted permission yet
      },
      {
        enableHighAccuracy: false, // Use cached/quick location for auto-detect
        timeout: 10000,
        maximumAge: 300000, // Accept cached location up to 5 minutes old
      }
    );
  }, [autoDetect, replaceable, locations, autoDetectAttempted, savedLocationId, value, autoSelectLocation]);

  // Handle selecting an existing location
  const handleSelectLocation = (location: SavedLocationData) => {
    change(location.name, location.id);
    setOpen(false);
  };

  // Handle clearing location
  const handleClear = () => {
    change("", null);
    setOpen(false);
  };

  // Handle manual text input (no saved location reference)
  const handleManualInput = (name: string) => {
    setQuery(name);
    change(name, null);
  };

  // Get current location using browser's location services
  const getCurrentLocation = () => {
    if (!navigator.geolocation) {
      toast.error("Geolocation is not supported by your browser");
      return;
    }

    setGettingLocation(true);
    const valueAtClick = valueRef.current;
    // Closing the dialog unmounts this component, so a result that arrives
    // after a close (and reopen) finds mountedRef false
    const isStale = () => {
      if (!mountedRef.current) return true;
      setGettingLocation(false);
      // A default that arrived meanwhile does not beat the tap
      return valueRef.current !== valueAtClick && !replaceableRef.current;
    };

    navigator.geolocation.getCurrentPosition(
      (position) => {
        if (isStale()) return;
        const coords = {
          latitude: position.coords.latitude,
          longitude: position.coords.longitude,
        };
        const nearbyLocation = findNearbyLocation(coords, locations, NEARBY_RADIUS_METERS);
        if (nearbyLocation) {
          change(nearbyLocation.name, nearbyLocation.id);
          return;
        }
        setPendingCoords(coords);
        setNewLocationName("");
        setSaveError(null);
        setShowSaveDialog(true);
      },
      (error) => {
        if (isStale()) return;
        switch (error.code) {
          case error.PERMISSION_DENIED:
            toast.error("Location permission denied. Please enable location access in your browser settings.");
            break;
          case error.POSITION_UNAVAILABLE:
            toast.error("Location information is unavailable.");
            break;
          case error.TIMEOUT:
            toast.error("Location request timed out.");
            break;
          default:
            toast.error("An error occurred while getting your location.");
        }
      },
      {
        enableHighAccuracy: true,
        timeout: 10000,
        maximumAge: 0,
      }
    );
  };

  // Save new location
  const handleSaveLocation = async () => {
    if (!pendingCoords || !newLocationName.trim()) return;

    setSavingLocation(true);
    setSaveError(null);
    try {
      const data = await apiFetch<{ location: SavedLocationData }>("/api/locations", {
        method: "POST",
        body: {
          name: newLocationName.trim(),
          latitude: pendingCoords.latitude,
          longitude: pendingCoords.longitude,
        },
      });
      // Refresh locations list
      await loadLocations();
      // Select the new location
      change(data.location.name, data.location.id);
      setShowSaveDialog(false);
      setPendingCoords(null);
      setNewLocationName("");
    } catch (error) {
      setSaveError(error);
    } finally {
      setSavingLocation(false);
    }
  };

  // Get the selected location object
  const selectedLocation = savedLocationId
    ? locations.find((l) => l.id === savedLocationId)
    : null;

  const search = normalizeForSearch(query.trim());
  const isExact = (l: SavedLocationData) => normalizeForSearch(l.name) === search;
  // Enter takes the first one: the exact name goes before "My <name>"
  const matches = locations
    .filter((l) => normalizeForSearch(l.name).includes(search))
    .sort((a, b) => Number(isExact(b)) - Number(isExact(a)));

  return (
    <>
      <div className={cn("flex gap-2", className)}>
        <Popover
          open={open}
          onOpenChange={(next) => {
            setOpen(next);
            setQuery("");
          }}
        >
          <PopoverTrigger asChild>
            <Button
              type="button"
              variant="outline"
              role="combobox"
              aria-expanded={open}
              className="flex-1 justify-between font-normal"
            >
              <span className={cn("flex items-center gap-2 truncate", !value && "text-muted-foreground")}>
                {selectedLocation && <MapPin className="size-3 text-muted-foreground" />}
                {value || "Select or enter location..."}
              </span>
              <ChevronsUpDown className="ml-2 size-4 shrink-0 opacity-50" />
            </Button>
          </PopoverTrigger>
          <PopoverContent className="w-[300px] p-0" align="start">
            <Command shouldFilter={false}>
              <CommandInput
                placeholder="Enter location name..."
                maxLength={200}
                value={value}
                onValueChange={handleManualInput}
              />
              <CommandList>
                {loading && (
                  <div className="py-6 text-center text-sm text-muted-foreground">
                    Loading locations...
                  </div>
                )}
                <ErrorNote
                  error={loadError}
                  fallback="Failed to load locations"
                  onRetry={() => void loadLocations()}
                  className="m-2"
                />
                {!loading && !loadError && locations.length === 0 && (
                  <CommandEmpty>
                    No saved locations yet.
                    <br />
                    <span className="text-muted-foreground">
                      Tap the pin icon to save your current location.
                    </span>
                  </CommandEmpty>
                )}
                {!loading && matches.length > 0 && (
                  <CommandGroup heading="Saved Locations">
                    {matches.map((location) => (
                      <CommandItem
                        key={location.id}
                        value={location.id}
                        onSelect={() => handleSelectLocation(location)}
                      >
                        <Check
                          className={cn(
                            "mr-2 size-4",
                            savedLocationId === location.id ? "opacity-100" : "opacity-0"
                          )}
                        />
                        <MapPin className="mr-2 size-4 text-muted-foreground" />
                        <span>{location.name}</span>
                      </CommandItem>
                    ))}
                  </CommandGroup>
                )}
                {value && !query && (
                  <CommandGroup heading="">
                    <CommandItem onSelect={handleClear}>
                      <X className="mr-2 size-4" />
                      Clear location
                    </CommandItem>
                  </CommandGroup>
                )}
              </CommandList>
            </Command>
          </PopoverContent>
        </Popover>

        {/* Location Button */}
        <Button
          type="button"
          variant="outline"
          size="icon"
          onClick={getCurrentLocation}
          disabled={gettingLocation}
          title="Use current location"
        >
          {gettingLocation ? (
            <Loader2 className="size-4 animate-spin" />
          ) : (
            <MapPin className="size-4" />
          )}
        </Button>
      </div>

      {/* Save Location Dialog */}
      <Dialog open={showSaveDialog} onOpenChange={setShowSaveDialog}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Save Location</DialogTitle>
            <DialogDescription>
              Give this location a name so you can easily select it next time.
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={(e) => onFormSubmit(handleSaveLocation)(e)} className="grid gap-4">
            <div className="space-y-4 py-4">
              <div className="space-y-2">
                <Label htmlFor="location-name">Location Name</Label>
                <Input
                  id="location-name"
                  maxLength={200}
                  value={newLocationName}
                  onChange={(e) => setNewLocationName(e.target.value)}
                  placeholder="e.g., Home, Game Store, Friend's House"
                  autoFocus
                />
              </div>
              <ErrorNote error={saveError} fallback="Failed to save location" />
            </div>

            <DialogFooter>
              <Button
                type="button"
                variant="ghost"
                onClick={() => {
                  setShowSaveDialog(false);
                  setPendingCoords(null);
                }}
              >
                Cancel
              </Button>
              <Button
                type="submit"
                disabled={!newLocationName.trim() || savingLocation}
              >
                {savingLocation ? (
                  <>
                    <Loader2 className="size-4 mr-2 animate-spin" />
                    Saving...
                  </>
                ) : (
                  "Save Location"
                )}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </>
  );
}
