/**
 * Parse a custom banner URL embedded inside a server description.
 * Syntax: [banner: https://domain.com/path/to/image.png]
 */
export function parseServerBanner(description?: string): string | null {
  if (!description || typeof description !== 'string' || !description.trim()) {
    return null;
  }

  const match = description.match(/\[banner:\s*([^\s\]]+)\s*\]/i);
  if (!match) {
    return null;
  }

  const rawUrl = match[1].trim();

  try {
    const parsed = new URL(rawUrl);
    // Require https for security, CSP compliance, and mixed-content protection
    if (parsed.protocol === 'https:') {
      return rawUrl;
    }
  } catch {
    return null;
  }

  return null;
}
