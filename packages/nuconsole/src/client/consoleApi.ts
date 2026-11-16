import { http, httpErrorToHuman } from '@pterodactyl/sdk';
import type { SdkServer as Server } from '@pterodactyl/sdk';

export function serverUuid(server: Server): string | null {
  const uuid = server.attributes.uuid;
  return typeof uuid === 'string' && uuid.length > 0 ? uuid : null;
}

export function logsPath(uuid: string): string {
  return `/api/client/servers/${encodeURIComponent(uuid)}/logs`;
}

export function parseLogLines(payload: unknown): string[] {
  if (Array.isArray(payload)) {
    return payload.filter((line): line is string => typeof line === 'string');
  }

  if (typeof payload !== 'object' || payload === null) return [];

  const root = payload as Record<string, unknown>;
  const attributes =
    typeof root.attributes === 'object' && root.attributes !== null
      ? (root.attributes as Record<string, unknown>)
      : root;
  const lines = attributes.lines;

  return Array.isArray(lines) ? lines.filter((line): line is string => typeof line === 'string') : [];
}

export async function fetchRecentLogs(uuid: string, lines = 100): Promise<string[]> {
  // The client API caps this request at 100 lines.
  const requested = Math.max(1, Math.min(lines, 100));
  const response = await http.get(logsPath(uuid), { params: { lines: requested } });
  return parseLogLines(response.data);
}

export function httpStatus(error: unknown): number | null {
  if (typeof error !== 'object' || error === null) return null;
  const response = (error as { response?: { status?: unknown } }).response;
  return typeof response?.status === 'number' ? response.status : null;
}

export function logError(error: unknown): string {
  const status = httpStatus(error);

  if (status === 403) {
    return 'Console access is required to read logs.';
  }
  if (status === 404) {
    return 'This server is no longer available.';
  }
  if (status === 502) {
    return 'Wings could not read the console log. The server may be offline.';
  }
  if (status === 429) {
    return 'Too many log requests. Wait a moment and try again.';
  }

  return httpErrorToHuman(error);
}
