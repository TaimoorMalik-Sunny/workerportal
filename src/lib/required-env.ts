/** Require deployment configuration without silently falling back to another environment. */
export function requiredEnv(value: string | undefined, name: string): string {
  if (!value?.trim()) throw new Error('Missing environment variable: ' + name);
  return value;
}
