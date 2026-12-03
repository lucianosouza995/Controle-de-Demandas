export function formatDateBr(iso: string | null | undefined): string {
  if (!iso || !/^\d{4}-\d{2}-\d{2}/.test(iso.trim())) return '—';
  const [y, m, d] = iso.trim().slice(0, 10).split('-');
  return `${d}/${m}/${y}`;
}

export function formatDateTimeBr(str: string | null | undefined): string {
  if (!str) return '—';
  const clean = str.trim();
  const match = clean.match(/^(\d{4})-(\d{2})-(\d{2})[ T](\d{2}:\d{2})/);
  if (match) {
    return `${match[3]}/${match[2]}/${match[1]} ${match[4]}`;
  }
  return formatDateBr(clean);
}

export function getDeadlineInfo(deadlineIso: string | null | undefined): {
  daysRemaining: number;
  status: 'ok' | 'warning' | 'overdue' | 'none';
  label: string;
} {
  if (!deadlineIso || !/^\d{4}-\d{2}-\d{2}/.test(deadlineIso.trim())) {
    return { daysRemaining: 0, status: 'none', label: 'Sem prazo' };
  }
  const [y, m, d] = deadlineIso.trim().slice(0, 10).split('-').map(Number);
  const now = new Date();
  const targetUtc = Date.UTC(y, m - 1, d);
  const todayUtc = Date.UTC(now.getFullYear(), now.getMonth(), now.getDate());
  const diff = Math.round((targetUtc - todayUtc) / (1000 * 60 * 60 * 24));

  if (diff < 0) {
    const abs = Math.abs(diff);
    return {
      daysRemaining: diff,
      status: 'overdue',
      label: abs === 1 ? 'Vencido há 1 dia' : `Vencido há ${abs} dias`,
    };
  }
  if (diff === 0) {
    return { daysRemaining: 0, status: 'warning', label: 'Vence hoje' };
  }
  if (diff <= 2) {
    return {
      daysRemaining: diff,
      status: 'warning',
      label: diff === 1 ? 'Vence amanhã' : `Restam ${diff} dias`,
    };
  }
  return { daysRemaining: diff, status: 'ok', label: `Restam ${diff} dias` };
}

export async function copyTextToClipboard(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard && window.isSecureContext) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // fallback below
  }
  try {
    const textarea = document.createElement('textarea');
    textarea.value = text;
    textarea.style.position = 'fixed';
    textarea.style.opacity = '0';
    document.body.appendChild(textarea);
    textarea.focus();
    textarea.select();
    const ok = document.execCommand('copy');
    document.body.removeChild(textarea);
    return ok;
  } catch {
    return false;
  }
}

export function todayIso(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}
