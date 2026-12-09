export type MatchCreateActionState = {
  status: "idle" | "success" | "error";
  message: string;
  matchId?: string;
};

export const initialMatchCreateActionState: MatchCreateActionState = {
  status: "idle",
  message: "",
};
