export interface LatLng {
  lat: number;
  lng: number;
}

export interface PlaceBias {
  city?: string;
  area?: string;
  position?: LatLng;
}

export interface PlaceSummary {
  placeId: string;
  name: string;
  distanceM: number | null;
  rating: number | null;
  openNow: boolean | null;
  address: string;
  position?: LatLng;
}

export interface PlaceDetails extends PlaceSummary {
  phone: string | null;
}

export interface RouteStep {
  instruction: string;
  distanceM: number;
}

export interface RouteResult {
  distanceM: number;
  durationSec: number;
  steps: RouteStep[];
  polyline: LatLng[];
}

export interface RouteMatrixCell {
  distanceM: number | null;
  durationSec: number | null;
}

export interface MapsProvider {
  searchPlaces(query: string, bias?: PlaceBias): Promise<PlaceSummary[]>;
  getPlace(placeId: string): Promise<PlaceDetails | undefined>;
  geocode(text: string, bias?: PlaceBias): Promise<PlaceSummary[]>;
  route(origin: LatLng, destination: LatLng): Promise<RouteResult>;
  routeMatrix(origins: LatLng[], destinations: LatLng[]): Promise<RouteMatrixCell[][]>;
}
