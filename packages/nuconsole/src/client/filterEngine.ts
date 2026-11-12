export type LogCategory = 'all' | 'chat' | 'warn' | 'error';

/**
 * Classifies a raw log line into a category ('all' | 'chat' | 'warn' | 'error').
 */
export function classifyLine(text: string): LogCategory {
  if (!text) {
    return 'all';
  }

  // 1. Errors and fatal exceptions
  const errorPattern = /(\[.*?\/(?:ERROR|FATAL)\]|\[\s*(?:ERROR|FATAL)\s*\]|\bException in thread\b|^Error:|^FATAL:?|\b(?:SEVERE|CRITICAL)\b)/i;
  if (errorPattern.test(text)) {
    return 'error';
  }

  // 2. Warnings
  const warnPattern = /(\[.*?\/WARN\]|\[\s*WARN\s*\]|\bWARNING\b|\bWARN\b)/i;
  if (warnPattern.test(text)) {
    return 'warn';
  }

  // 3. In-game player chat or player command feedback
  const chatPattern = /(\[Chat\]|(?:^|:\s*)<[A-Za-z0-9_ -]{1,32}>|\[[A-Za-z0-9_]{1,16}:\s+[^\]]+\]|Async Chat Thread)/i;
  if (chatPattern.test(text)) {
    return 'chat';
  }

  return 'all';
}

/**
 * Determines whether a log line in the given category should be displayed under the active filter.
 */
export function shouldDisplayLine(category: LogCategory, activeFilter: string): boolean {
  const filter = (activeFilter || '').trim().toLowerCase();
  if (filter === 'all' || filter === '') {
    return true;
  }
  if (filter === 'chat') {
    return category === 'chat';
  }
  if (filter === 'warn' || filter === 'warnings' || filter === 'warning') {
    return category === 'warn';
  }
  if (filter === 'error' || filter === 'errors') {
    return category === 'error';
  }
  return true;
}
