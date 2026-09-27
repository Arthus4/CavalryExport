export function updated(value: number, now = Date.now()) {
  const elapsed = Math.max(0, now - value);
  if (elapsed < 60_000) return 'Just now';
  if (elapsed < 3_600_000) return `${Math.floor(elapsed / 60_000)} min ago`;
  if (elapsed < 86_400_000) return `${Math.floor(elapsed / 3_600_000)} h ago`;
  const date = new Date(value),
    today = new Date(now),
    yesterday = new Date(now);
  yesterday.setDate(today.getDate() - 1);
  return date.toDateString() === today.toDateString()
    ? 'Today'
    : date.toDateString() === yesterday.toDateString()
      ? 'Yesterday'
      : date.toLocaleDateString('en-GB', {
          day: 'numeric',
          month: 'short',
          year: date.getFullYear() !== today.getFullYear() ? 'numeric' : undefined,
        });
}

export function fileSize(bytes: number) {
  const unit = bytes >= 1e9 ? 3 : bytes >= 1e6 ? 2 : bytes >= 1e3 ? 1 : 0;
  return (
    new Intl.NumberFormat('en', { maximumFractionDigits: 1 }).format(bytes / 1000 ** unit) +
    ' ' +
    ['B', 'KB', 'MB', 'GB'][unit]
  );
}
