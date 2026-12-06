// Hedgie Hub reports product usage here (src/lib/analytics/client.ts). REAM has no usage analytics yet, so `track` does
// nothing, but the shared components call it exactly as Hub's do, and will report once this is wired up or shared.
export function track(_event: string, _properties?: Record<string, string | number | boolean | null | undefined>): void {}
