export const JOB_TYPE_LABEL: Record<string, string> = { capital: "Capital", repair: "Repair", turn: "Unit turn", other: "Other" };

/** The key for a cost line that belongs to no job. */
export const NO_JOB = "none";

export const jobTypeLabel = (type: string) => (type === NO_JOB ? "No job" : (JOB_TYPE_LABEL[type] ?? type));
