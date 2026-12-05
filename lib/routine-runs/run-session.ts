/**
 * Whether a chat session is the session of a routine run. The backend links
 * the two through `metadata.job_result_id`; the column arrives as an object
 * or as its JSON string.
 */
export function isRoutineRunSession(metadata: unknown): boolean {
  let value = metadata;
  if (typeof value === "string") {
    try {
      value = JSON.parse(value);
    } catch {
      return false;
    }
  }
  if (!value || typeof value !== "object") return false;
  const id = (value as { job_result_id?: unknown }).job_result_id;
  return (typeof id === "string" && id !== "") || typeof id === "number";
}
