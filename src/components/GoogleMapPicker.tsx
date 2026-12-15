import { useEffect, useMemo, useRef, useState } from "react";

import { Input } from "@/components/ui/input";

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
// Places API (New): AutocompleteSuggestion + Place.fetchFields (the legacy Autocomplete is no longer enabled).
type NewPlace = {
  fetchFields(options: { fields: string[] }): Promise<unknown>;
  formattedAddress?: string | null;
  displayName?: string | null;
  location?: GoogleLatLng | null;
};
type PlacePrediction = { text: { text: string }; toPlace(): NewPlace };
type SessionToken = object;
type PlacesLibrary = {
  AutocompleteSessionToken: new () => SessionToken;
  AutocompleteSuggestion: {
    fetchAutocompleteSuggestions(request: Record<string, unknown>): Promise<{
      suggestions: { placePrediction: PlacePrediction | null }[];
    }>;
  };
};
type GoogleMaps = {
  maps: {
    Map: new (
      element: HTMLElement,
      options: { center: LatLng; zoom: number; disableDefaultUI: boolean; zoomControl: boolean },
    ) => GoogleMap;
    Marker: new (options: { map: GoogleMap; draggable: boolean }) => GoogleMarker;
    importLibrary(name: "places"): Promise<PlacesLibrary>;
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
  regionCode,
}: {
  apiKey?: string;
  value: LatLng | null;
  onChange: (value: LatLng) => void;
  onAddressSelect?: (address: string) => void;
  defaultCenter: LatLng;
  /** ISO country code to bias search results to (e.g. "SV"). */
  regionCode?: string;
}) {
  const { t } = useI18n();
  const containerRef = useRef<HTMLDivElement | null>(null);
  const placesRef = useRef<PlacesLibrary | null>(null);
  const tokenRef = useRef<SessionToken | null>(null);
  const [query, setQuery] = useState("");
  const [suggestions, setSuggestions] = useState<PlacePrediction[]>([]);
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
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
        if (valueRef.current) {
          marker.setPosition(valueRef.current);
          map.setCenter(valueRef.current);
          map.setZoom(17);
        }

        map.addListener("click", (e) => {
          if (e.latLng) onChangeRef.current({ lat: e.latLng.lat(), lng: e.latLng.lng() });
        });
        marker.addListener("dragend", (e) => {
          if (e.latLng) onChangeRef.current({ lat: e.latLng.lat(), lng: e.latLng.lng() });
        });

        g.maps
          .importLibrary("places")
          .then((places) => {
            if (isMounted) placesRef.current = places;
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

  // Debounced Places (New) autocomplete, biased to the default center without hiding other results.
  useEffect(() => {
    const places = placesRef.current;
    const text = query.trim();
    if (!places || text.length < 3) {
      setSuggestions([]);
      return;
    }
    let cancelled = false;
    const timer = window.setTimeout(async () => {
      try {
        tokenRef.current ??= new places.AutocompleteSessionToken();
        const { suggestions: found } = await places.AutocompleteSuggestion.fetchAutocompleteSuggestions({
          input: text,
          sessionToken: tokenRef.current,
          locationBias: { center: defaultCenter, radius: 50000 },
          ...(regionCode ? { region: regionCode.toLowerCase() } : {}),
        });
        if (cancelled) return;
        setSuggestions(found.flatMap((x) => (x.placePrediction ? [x.placePrediction] : [])));
        setActive(-1);
      } catch {
        if (!cancelled) setSuggestions([]);
      }
    }, 250);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [query]);

  const selectPrediction = async (prediction: PlacePrediction) => {
    setOpen(false);
    setSuggestions([]);
    setQuery(prediction.text.text);
    tokenRef.current = null; // a session ends once a place is fetched
    try {
      const place = prediction.toPlace();
      await place.fetchFields({ fields: ["formattedAddress", "displayName", "location"] });
      const loc = place.location;
      if (!loc) return;
      onChangeRef.current({ lat: loc.lat(), lng: loc.lng() });
      const address = place.formattedAddress ?? place.displayName;
      if (address) onAddressRef.current?.(address);
    } catch {
      setError(t("map.failedLoad"));
    }
  };

  const onSearchKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      if (!suggestions.length) return;
      const step = e.key === "ArrowDown" ? 1 : -1;
      setActive((i) => (i + step + suggestions.length) % suggestions.length);
      setOpen(true);
    } else if (e.key === "Enter") {
      e.preventDefault(); // never submit the surrounding form from the search box
      const pick = suggestions[active] ?? suggestions[0];
      if (open && pick) void selectPrediction(pick);
    } else if (e.key === "Escape") {
      setOpen(false);
    }
  };

  // Keep the latest value/center in refs so the map (built asynchronously) can pick them up.
  const valueRef = useRef(value);
  const centerRef = useRef(defaultCenter);
  useEffect(() => {
    valueRef.current = value;
    centerRef.current = defaultCenter;
  });

  // Changing the country recentres the map, unless a point is already chosen.
  useEffect(() => {
    if (!mapRef.current || valueRef.current) return;
    mapRef.current.setCenter(defaultCenter);
  }, [defaultCenter.lat, defaultCenter.lng]); // eslint-disable-line react-hooks/exhaustive-deps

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
    <div className="flex h-full flex-col gap-3">
      <div className="relative">
        <Input
          label={t("map.search")}
          placeholder={t("map.searchPlaceholder")}
          autoComplete="off"
          value={query}
          onChange={(e) => {
            setQuery(e.target.value);
            setOpen(true);
          }}
          onFocus={() => setOpen(true)}
          onBlur={() => setOpen(false)}
          onKeyDown={onSearchKeyDown}
        />
        {open && suggestions.length ? (
          <ul
            role="listbox"
            className="absolute z-50 mt-1 max-h-64 w-full overflow-auto rounded-lg border border-input bg-gates-surface py-1 shadow-lg"
          >
            {suggestions.map((p, i) => (
              <li
                key={p.text.text + i}
                role="option"
                aria-selected={i === active}
                // mousedown (not click) so the input's blur doesn't close the list first
                onMouseDown={(e) => {
                  e.preventDefault();
                  void selectPrediction(p);
                }}
                onMouseEnter={() => setActive(i)}
                className={`cursor-pointer px-4 py-2 text-sm ${i === active ? "bg-muted" : ""}`}
              >
                {p.text.text}
              </li>
            ))}
          </ul>
        ) : null}
      </div>
      <div ref={containerRef} className="min-h-[260px] w-full flex-1 overflow-hidden rounded-lg border border-input" />
      {error ? <div className="text-xs text-destructive">{error}</div> : null}
    </div>
  );
}
