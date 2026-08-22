/**
 * Runtime value helpers shared by configuration and model metadata parsing.
 */

/**
 * Checks whether a value is a non-null, non-array object.
 * @param value - Value to inspect.
 * @returns True for dictionary-like objects.
 */
export function isRecord(value: unknown): value is Record<string, unknown> {
	return typeof value === "object" && value !== null && !Array.isArray(value);
}
