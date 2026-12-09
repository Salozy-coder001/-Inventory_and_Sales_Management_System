export function formatNaira(amount) {
  const num = Number(amount || 0);
  return `₦${Math.round(num).toLocaleString('en-NG')}`;
}

export function formatCompactNaira(amount) {
  const num = Number(amount || 0);
  if (num >= 1_000_000) {
    return `₦${(num / 1_000_000).toFixed(2)}M`;
  }
  if (num >= 1_000) {
    return `₦${(num / 1_000).toFixed(0)}K`;
  }
  return `₦${Math.round(num).toLocaleString('en-NG')}`;
}

export function formatDateTime(value) {
  if (!value) return '—';
  const normalized = value.includes('T') ? value : value.replace(' ', 'T');
  const d = new Date(normalized);
  if (Number.isNaN(d.getTime())) return value;
  return d.toLocaleString('en-NG', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function formatShortDate(value) {
  if (!value) return '—';
  const normalized = value.includes('T') ? value : value.replace(' ', 'T');
  const d = new Date(normalized);
  if (Number.isNaN(d.getTime())) return value;
  return d.toLocaleDateString('en-NG', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  });
}
