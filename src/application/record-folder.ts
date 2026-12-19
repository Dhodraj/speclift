/** The record's folder. A port keeps everything it records in one folder beside the app, named after the framework (ADR-0008). */
export const RECORD_DIR = 'speclift';

/** Whether a `package.json` is this package's. A copy pinned inside a port is never the app (ADR-0006, R-93, ADR-0008). */
export const isThisPackage = (manifest: string): boolean => /"name"\s*:\s*"speclift"/.test(manifest);
