export type LineupSaveActionState =
  | { status: "idle"; message: "" }
  | { status: "success"; message: string }
  | { status: "error"; message: string };

export const initialLineupSaveActionState: LineupSaveActionState = {
  status: "idle",
  message: "",
};
