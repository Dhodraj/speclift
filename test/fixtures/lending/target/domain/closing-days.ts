/** The closing days a branch does not count as late. A person owns this rule. confidence: C-1 */
export const closedDays = (lateDays: number, weekdaysClosed: number): number => Math.min(lateDays, weekdaysClosed);
