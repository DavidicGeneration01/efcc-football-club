const fallbackMessage = "We could not save the match. Please try again or contact the system administrator.";

export const matchActionErrorMessages = {
  "invalid-match": "Enter valid match details.",
  "invalid-match-opponent": "Enter the opposing team name.",
  "invalid-match-text": "One or more text fields exceed the permitted length.",
  "invalid-match-reference": "Select a valid competition, crest, or video reference.",
  "invalid-match-date": "Enter valid match and publication dates.",
  "invalid-match-score": "Scores must be whole numbers from 0 to 99.",
  "invalid-match-home-away": "Choose whether EFCC is playing at home or away.",
  "invalid-match-status": "Choose a valid match status.",
  "invalid-match-publication": "Choose a valid publication status.",
  "invalid-match-schedule-required": "Set a publication date and time for scheduled content.",
  "invalid-match-schedule-unexpected": "A publication date is only valid for scheduled content.",
  "save-match": fallbackMessage,
  "invalid-competition": "Enter a competition name, slug and valid settings.",
  "save-competition": "We could not save the competition. Please try again or contact the system administrator.",
  "invalid-standing": "Check the standings values. Played must equal wins plus draws plus losses.",
  "save-standing": "We could not save the competition standings. Please try again or contact the system administrator.",
  "standing-mode": "Manual standings are not enabled for that competition.",
  "invalid-score": "Enter valid whole-number scores and a correction reason.",
  "score": "The score could not be updated. Check the scores and correction reason, then try again.",
  "invalid-event": "Check the event details and player information.",
  "event": "The match event could not be recorded. Check the details and try again.",
  "invalid-lineup": "Choose a team and provide a player record or name.",
  "lineup": "The lineup could not be updated. Check player and shirt number uniqueness.",
  "invalid-statistics": "Enter valid match statistics.",
  "statistics": "The match statistics could not be saved. Please try again or contact the system administrator.",
  "invalid-player-statistics": "Choose an EFCC player and enter valid match statistics.",
  "player-statistics": "The player statistics could not be saved. Please try again or contact the system administrator.",
  "invalid-photo": "Choose a published image and supply alternative text.",
  "photo": "The match image could not be linked or removed. Please try again.",
  "invalid-feature": "Choose a valid featured match type.",
  "feature": "The match could not be featured. Publish it and confirm its status first.",
  status: "The match status could not be updated. Check the requested transition and try again.",
} as const;

export type MatchActionErrorCode = keyof typeof matchActionErrorMessages;

const validationErrorCodes: Record<string, MatchActionErrorCode> = {
  "Enter the opposing team name.": "invalid-match-opponent",
  "One or more text fields exceed the permitted length.": "invalid-match-text",
  "Select a valid competition, crest, or video reference.": "invalid-match-reference",
  "Enter valid match and publication dates.": "invalid-match-date",
  "Scores must be whole numbers from 0 to 99.": "invalid-match-score",
  "Choose whether EFCC is playing at home or away.": "invalid-match-home-away",
  "Choose a valid match status.": "invalid-match-status",
  "Choose a valid publication status.": "invalid-match-publication",
  "Set a publication date and time for scheduled content.": "invalid-match-schedule-required",
  "A publication date is only valid for scheduled content.": "invalid-match-schedule-unexpected",
};

function isMatchActionErrorCode(code: string): code is MatchActionErrorCode {
  return Object.prototype.hasOwnProperty.call(matchActionErrorMessages, code);
}

export function matchValidationErrorCode(message: string): MatchActionErrorCode {
  return Object.prototype.hasOwnProperty.call(validationErrorCodes, message)
    ? validationErrorCodes[message]
    : "invalid-match";
}

export function matchErrorUrl(path: string, code: string): string {
  const safeCode = isMatchActionErrorCode(code) ? code : "save-match";
  const query = new URLSearchParams({ error: safeCode });
  return `${path}?${query.toString()}`;
}

export function getMatchActionErrorMessage(code?: string): string | undefined {
  if (!code) return undefined;
  return isMatchActionErrorCode(code) ? matchActionErrorMessages[code] : fallbackMessage;
}

export function getSafeMatchLogCode(error: unknown): string {
  if (!error || typeof error !== "object" || !("code" in error)) return "unknown";
  const code = error.code;
  return typeof code === "string" && /^(?:[A-Z0-9]{5}|PGRST\d{3})$/.test(code)
    ? code
    : "unknown";
}
