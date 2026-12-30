"use client";

import { useState, useEffect, useCallback } from "react";
import { Trash2, Edit, MapPinPlus, MapPin } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Dialog,
  DialogBody,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { onFormSubmit } from "@/lib/utils";
import { MapPicker } from "@/components/MapPicker";
import type { SavedLocationData } from "@/types/play";
import { ErrorNote } from "@/components/ErrorNote";
import { useConfirm } from "@/components/useConfirm";
import { apiFetch, settleEach } from "@/lib/api-client";
import { toastError } from "@/lib/toast-error";
import { useRowSelection } from "@/lib/hooks";
import { ListMenu, ListRow } from "../ListRow";
import { MainAction, SettingsPage } from "../SettingsPage";

export function LocationsSection() {
  const [locations, setLocations] = useState<SavedLocationData[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<unknown>(null);
  const [showLocationModal, setShowLocationModal] = useState(false);
  const [editingLocation, setEditingLocation] = useState<SavedLocationData | null>(null);
  const [formData, setFormData] = useState({
    name: "",
    latitude: null as number | null,
    longitude: null as number | null,
  });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<unknown>("");
  const [confirm, confirmDialog] = useConfirm();
  const [bulkRunning, setBulkRunning] = useState(false);

  // Row selection for bulk actions
  const {
    selectedCount,
    toggleItem,
    toggleAll,
    clearSelection,
    setSelection,
    isSelected,
    selectedItems,
  } = useRowSelection({
    items: locations,
    getItemId: (location) => location.id,
  });

  const fetchLocations = useCallback(
    () =>
      apiFetch<{ locations: SavedLocationData[] }>("/api/locations")
        .then((data) => {
          setLocations(data.locations);
          setLoadError(null);
        })
        .catch(setLoadError)
        .finally(() => setLoading(false)),
    []
  );

  useEffect(() => {
    fetchLocations();
  }, [fetchLocations]);

  const handleOpenModal = (location?: SavedLocationData) => {
    if (location) {
      setEditingLocation(location);
      setFormData({
        name: location.name,
        latitude: location.latitude,
        longitude: location.longitude,
      });
    } else {
      setEditingLocation(null);
      setFormData({ name: "", latitude: null, longitude: null });
    }
    setError("");
    setShowLocationModal(true);
  };

  const handleSave = async () => {
    if (!formData.name.trim()) {
      setError("Name is required");
      return;
    }

    if (formData.latitude === null || formData.longitude === null) {
      setError("Please select a location on the map");
      return;
    }

    setSaving(true);
    setError("");

    try {
      const body = {
        name: formData.name,
        latitude: formData.latitude,
        longitude: formData.longitude,
      };
      if (editingLocation) {
        await apiFetch(`/api/locations/${editingLocation.id}`, { method: "PATCH", body });
      } else {
        await apiFetch("/api/locations", { method: "POST", body });
      }

      await fetchLocations();
      setShowLocationModal(false);
    } catch (error) {
      setError(error);
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (locationId: string) => {
    const confirmed = await confirm({
      title: "Delete location?",
      description: "Are you sure you want to delete this location?",
      confirmLabel: "Delete",
      destructive: true,
    });
    if (!confirmed) return;

    try {
      await apiFetch(`/api/locations/${locationId}`, { method: "DELETE" });
      await fetchLocations();
    } catch (error) {
      toastError(error, "Failed to delete location");
    }
  };

  // Bulk actions
  const handleBulkDelete = async () => {
    const confirmed = await confirm({
      title: "Delete locations?",
      description: `Are you sure you want to delete ${selectedCount} location(s)?`,
      confirmLabel: "Delete",
      destructive: true,
    });
    if (!confirmed) return;

    setBulkRunning(true);
    const { failed, error } = await settleEach(selectedItems, (location) =>
      apiFetch(`/api/locations/${location.id}`, { method: "DELETE" })
    );
    // What failed stays selected, for a retry
    setSelection(failed.map((location) => location.id));
    if (failed.length) toastError(error, `${failed.length} of ${selectedItems.length} failed`);
    await fetchLocations();
    setBulkRunning(false);
  };

  const handleLocationSelect = (lat: number, lng: number) => {
    setFormData((prev) => ({
      ...prev,
      latitude: lat,
      longitude: lng,
    }));
  };

  const description = "Saved places to choose when you log a play.";

  if (loading || loadError) {
    return (
      <SettingsPage title="Locations" description={description}>
        {loading ? (
          <p className="py-12 text-center text-muted-foreground">Loading locations...</p>
        ) : (
          <ErrorNote
            error={loadError}
            fallback="Failed to load locations"
            onRetry={() => {
              setLoading(true);
              fetchLocations();
            }}
          />
        )}
      </SettingsPage>
    );
  }

  return (
    <SettingsPage
      title="Locations"
      count={locations.length}
      description={description}
      selection={{
        count: selectedCount,
        total: locations.length,
        disabled: bulkRunning,
        onToggleAll: toggleAll,
        onClear: clearSelection,
        actions: (
          <Button
            variant="outline"
            size="sm"
            className="text-destructive hover:text-destructive max-sm:w-10"
            aria-label="Delete Selected"
            onClick={handleBulkDelete}
            disabled={bulkRunning}
          >
            <Trash2 className="size-4" />
            <span className="max-sm:hidden">Delete Selected</span>
          </Button>
        ),
      }}
      actions={
        <>
          <MainAction icon={MapPinPlus} label="Add location" onClick={() => handleOpenModal()} />
          {locations.length > 0 && (
            <ListMenu onSelectAll={() => setSelection(locations.map((l) => l.id))} disabled={bulkRunning} />
          )}
        </>
      }
    >
      {locations.map((location) => (
        <ListRow
          key={location.id}
          leading={
            <span className="grid size-8 place-items-center rounded-full bg-muted text-muted-foreground">
              <MapPin className="size-4" />
            </span>
          }
          name={<span className="truncate">{location.name}</span>}
          details={
            <p className="truncate">
              {location.latitude.toFixed(4)}, {location.longitude.toFixed(4)}
            </p>
          }
          select={{
            label: `Select ${location.name}`,
            checked: isSelected(location.id),
            selecting: selectedCount > 0,
            disabled: bulkRunning,
            onToggle: () => toggleItem(location.id),
          }}
          menuLabel={`Actions for ${location.name}`}
          actions={(Item, Separator) => (
            <>
              <Item onClick={() => handleOpenModal(location)}>
                <Edit className="size-4" />
                Edit
              </Item>
              <Separator />
              <Item
                className="text-destructive focus:text-destructive"
                onClick={() => handleDelete(location.id)}
              >
                <Trash2 className="size-4" />
                Delete
              </Item>
            </>
          )}
        />
      ))}
      {locations.length === 0 && (
        <p className="border-t py-8 text-center text-sm text-muted-foreground">
          No locations saved yet. Add your first location to get started.
        </p>
      )}

      {/* Location Modal */}
      <Dialog open={showLocationModal} onOpenChange={setShowLocationModal}>
        <DialogContent fullOnPhone className="sm:max-w-2xl max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>
              {editingLocation ? "Edit Location" : "Add Location"}
            </DialogTitle>
            <DialogDescription>
              {editingLocation
                ? "Update the location name or position"
                : "Add a new location by clicking on the map or using your current location"}
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={onFormSubmit(handleSave)} className="grid gap-4">
            <DialogBody>
              <div className="space-y-4">
                <div className="space-y-2">
                  <Label htmlFor="locationName">Name *</Label>
                  <Input
                    id="locationName"
                    maxLength={200}
                    type="text"
                    value={formData.name}
                    onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                    placeholder="e.g., Home, Game Store, Coffee Shop"
                  />
                </div>

                <div className="space-y-2">
                  <Label>Location *</Label>
                  <MapPicker
                    latitude={formData.latitude}
                    longitude={formData.longitude}
                    onLocationSelect={handleLocationSelect}
                    height="350px"
                  />
                </div>

                <ErrorNote error={error} fallback="Failed to save location" />
              </div>
            </DialogBody>
            <DialogFooter>
              <Button type="button" variant="ghost" onClick={() => setShowLocationModal(false)}>
                Cancel
              </Button>
              <Button type="submit" disabled={saving}>
                {saving ? "Saving..." : editingLocation ? "Update" : "Create"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {confirmDialog}
    </SettingsPage>
  );
}
