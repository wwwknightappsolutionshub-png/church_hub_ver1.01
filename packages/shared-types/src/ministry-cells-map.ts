export interface CellMapPinDto {
  id: string;
  name: string;
  location: string | null;
  postcode: string;
  provinceName: string | null;
  memberCount: number;
  leaderName: string | null;
  lat: number;
  lng: number;
}

export interface MinistryCellMapDto {
  pins: CellMapPinDto[];
  skipped: number;
}