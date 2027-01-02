// Shared by server responses and client fallbacks when a response is lost.
// An interrupted write may already have committed. Do not encourage blind replay.
export const messages = {
  retry: "Something went wrong. Please try again.",
  sheet: "We couldn't confirm the save. Check the latest sheet before trying again.",
  library: "We couldn't confirm this change. Check your characters or blueprints before trying again.",
  transfer: "We couldn't confirm this change. Check the source and destination sheets before trying again.",
  party: "We couldn't confirm this change. Check your parties before trying again.",
  account: "We couldn't confirm this change. Check your account before trying again.",
} as const;
