export interface MapRevisionDto {
  revision: string;
  pinCount: number;
  skipped?: number;
}

export interface MapPinCoordinates {
  lat: number;
  lng: number;
}