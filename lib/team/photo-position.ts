import type { CSSProperties } from "react";

export type TeamPhotoPosition = {
  x: number;
  y: number;
  zoom: number;
};

export type TeamPhotoPositionFields = {
  photo_position_x: number | null;
  photo_position_y: number | null;
  photo_zoom: number | null;
};

export const DEFAULT_TEAM_PHOTO_POSITION: TeamPhotoPosition = {
  x: 50,
  y: 30,
  zoom: 1
};

export function getTeamPhotoPosition(record: TeamPhotoPositionFields): TeamPhotoPosition | null {
  if (
    record.photo_position_x === null
    || record.photo_position_y === null
    || record.photo_zoom === null
  ) {
    return null;
  }

  return {
    x: record.photo_position_x,
    y: record.photo_position_y,
    zoom: record.photo_zoom
  };
}

export function getTeamPhotoStyle(position: TeamPhotoPosition | null): CSSProperties {
  if (!position) return { objectFit: "contain" };

  return {
    objectFit: "cover",
    objectPosition: `${position.x}% ${position.y}%`,
    transform: `scale(${position.zoom})`,
    transformOrigin: "center center"
  };
}
