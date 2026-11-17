export function resolveDatabaseUrl(): string;
export function resolveDirectDatabaseUrl(): string;
export function pgConfig(connectionString: string): { connectionString: string };
export function looksLikePooler(url: string): boolean;
