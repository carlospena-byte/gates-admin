import { useEffect, useMemo, useRef, useState } from "react";

import { useI18n } from "@/i18n/useI18n";

type LatLng = { lat: number; lng: number };

type GoogleLatLng = { lat(): number; lng(): number };
type GoogleMapClickEvent = { latLng?: GoogleLatLng | null };
type GoogleMap = {
  setCenter(center: LatLng): void;
  setZoom(zoom: number): void;
  addListener(eventName: "click", handler: (event: GoogleMapClickEvent) => void): void;
};
type GoogleMarker = {
  setPosition(position: LatLng): void;
  addListener(eventName: "dragend", handler: (event: GoogleMapClickEvent) => void): void;
};
// Places API (New): PlaceAutocompleteElement + Place.fetchFields (the legacy Autocomplete is no longer enabled).
type NewPlace = {
  fetchFields(options: { fields: string[] }): Promise<unknown>;
  formattedAddress?: string | null;
  displayName?: string | null;
  location?: GoogleLatLng | null;
};
type PlaceSelectEvent = Event & { placePrediction: { toPlace(): NewPlace } };
type PlaceAutocompleteElement = HTMLElement;
type GoogleMaps = {
  maps: {
    Map: new (
      element: HTMLElement,
      options: { center: LatLng; zoom: number; disableDefaultUI: boolean; zoomControl: boolean },
    ) => GoogleMap;
    Marker: new (options: { map: GoogleMap; draggable: boolean }) => GoogleMarker;
    importLibrary(name: "places"): Promise<{
      PlaceAutocompleteElement: new (options?: Record<string, unknown>) => PlaceAutocompleteElement;
    }>;
  };
};

declare global {
  interface Window {
    google?: GoogleMaps;
  }
}

let mapsPromise: Promise<GoogleMaps> | null = null;

// importLibrary is only defined once Google's loader finishes, which can be after the script's
// "load" event, so wait for the `callback` it invokes instead.
function loadGoogleMaps(apiKey: string) {
  if (typeof window === "undefined") return Promise.reject(new Error("No window."));
  if (window.google?.maps?.importLibrary) return Promise.resolve(window.google);
  if (mapsPromise) return mapsPromise;

  mapsPromise = new Promise<GoogleMaps>((resolve, reject) => {
    const fail = () => {
      mapsPromise = null;
      document.querySelector('script[data-google-maps="1"]')?.remove();
      reject(new Error("Failed to load Google Maps script."));
    };
    const w = window as unknown as { __gmapsReady?: () => void };
    w.__gmapsReady = () => {
      if (window.google?.maps?.importLibrary) resolve(window.google);
      else fail();
    };
    const script = document.createElement("script");
    script.dataset.googleMaps = "1";
    script.async = true;
    script.src = `https://maps.googleapis.com/maps/api/js?key=${encodeURIComponent(apiKey)}&loading=async&v=weekly&callback=__gmapsReady`;
    script.onerror = fail;
    document.head.appendChild(script);
  });
  return mapsPromise;
}

/**
 * Map with a draggable pin and a search box (Places Autocomplete). Picking a result moves the pin
 * and reports its address through onAddressSelect; clicking the map or dragging the pin updates the point.
 */
export function GoogleMapPicker({
  apiKey,
  value,
  onChange,
  onAddressSelect,
  defaultCenter,
}: {
  apiKey?: string;
  value: LatLng | null;
  onChange: (value: LatLng) => void;
  onAddressSelect?: (address: string) => void;
  defaultCenter: LatLng;
}) {
  const { t } = useI18n();
  const containerRef = useRef<HTMLDivElement | null>(null);
  const searchRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<GoogleMap | null>(null);
  const markerRef = useRef<GoogleMarker | null>(null);
  const [error, setError] = useState<string>("");

  // Handlers live in refs so the map is built once, not on every render.
  const onChangeRef = useRef(onChange);
  const onAddressRef = useRef(onAddressSelect);
  useEffect(() => {
    onChangeRef.current = onChange;
    onAddressRef.current = onAddressSelect;
  });

  const missingApiKeyError = useMemo(() => (!apiKey ? t("map.missingApiKey") : ""), [apiKey, t]);

  useEffect(() => {
    if (!apiKey || !containerRef.current) return;
    let isMounted = true;

    loadGoogleMaps(apiKey)
      .then((g) => {
        if (!isMounted || mapRef.current) return;
        setError("");

        const map = new g.maps.Map(containerRef.current!, {
          center: defaultCenter,
          zoom: 12,
          disableDefaultUI: true,
          zoomControl: true,
        });
        const marker = new g.maps.Marker({ map, draggable: true });
        mapRef.current = map;
        markerRef.current = marker;

        map.addListener("click", (e) => {
          if (e.latLng) onChangeRef.current({ lat: e.latLng.lat(), lng: e.latLng.lng() });
        });
        marker.addListener("dragend", (e) => {
          if (e.latLng) onChangeRef.current({ lat: e.latLng.lat(), lng: e.latLng.lng() });
        });

        g.maps
          .importLibrary("places")
          .then(({ PlaceAutocompleteElement }) => {
            if (!isMounted || !searchRef.current || searchRef.current.childElementCount) return;
            const el = new PlaceAutocompleteElement();
            el.style.width = "100%";
            searchRef.current.appendChild(el);
            el.addEventListener("gmp-select", async (ev) => {
              const place = (ev as PlaceSelectEvent).placePrediction.toPlace();
              await place.fetchFields({ fields: ["formattedAddress", "displayName", "location"] });
              const loc = place.location;
              if (!loc) return;
              onChangeRef.current({ lat: loc.lat(), lng: loc.lng() });
              const address = place.formattedAddress ?? place.displayName;
              if (address) onAddressRef.current?.(address);
            });
          })
          .catch(() => {
            if (isMounted) setError(t("map.failedLoad"));
          });
      })
      .catch((e) => {
        if (!isMounted) return;
        setError(
          e instanceof Error && e.message === "Failed to load Google Maps script."
            ? t("map.failedLoadScript")
            : e instanceof Error
              ? e.message
              : t("map.failedLoad"),
        );
      });

    return () => {
      isMounted = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [apiKey]);

  // Keep the pin and view in sync with the value.
  useEffect(() => {
    if (!value || !mapRef.current || !markerRef.current) return;
    markerRef.current.setPosition(value);
    mapRef.current.setCenter(value);
    mapRef.current.setZoom(17);
  }, [value]);

  if (!apiKey) {
    return <div className="text-xs text-muted-foreground">{missingApiKeyError}</div>;
  }

  return (
    <div className="space-y-2">
      <div className="space-y-1">
        <div className="text-sm font-medium">{t("map.search")}</div>
        <div ref={searchRef} />
      </div>
      <div ref={containerRef} className="h-[300px] w-full overflow-hidden rounded-md border" />
      {error ? <div className="text-xs text-destructive">{error}</div> : null}
    </div>
  );
}
