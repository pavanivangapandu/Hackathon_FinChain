import type { LoanStatus, RiskCategory, UserRole } from '../types.ts';

export function formatINR(amount: number): string {
  return '₹' + Math.round(amount).toLocaleString('en-IN');
}

export function formatDateTime(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return date.toLocaleString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function formatDateOnly(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return date.toLocaleDateString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}

export function shortHash(hash: string, prefixLen = 10, suffixLen = 6): string {
  if (!hash) return '—';
  if (hash.length <= prefixLen + suffixLen + 2) return hash;
  return `${hash.slice(0, prefixLen)}…${hash.slice(-suffixLen)}`;
}

export function formatStatusLabel(status: LoanStatus): string {
  const labels: Record<LoanStatus, string> = {
    pending: 'Pending Review',
    under_review: 'Under Review',
    approved: 'Approved',
    rejected: 'Rejected',
    disbursed: 'Disbursed',
    repaying: 'Repaying',
    completed: 'Completed',
  };
  return labels[status] ?? status;
}

export function statusTextColor(status: LoanStatus): string {
  switch (status) {
    case 'approved':
    case 'disbursed':
    case 'completed':
      return 'text-teal-700';
    case 'repaying':
      return 'text-purple-700';
    case 'rejected':
      return 'text-red-700';
    case 'pending':
    case 'under_review':
    default:
      return 'text-amber-700';
  }
}

export function riskTextColor(category: RiskCategory): string {
  switch (category) {
    case 'Low':
      return 'text-teal-700';
    case 'Medium':
      return 'text-amber-700';
    case 'High':
      return 'text-red-700';
  }
}

export function roleDisplayName(role: UserRole): string {
  switch (role) {
    case 'borrower':
      return 'Borrower';
    case 'lender':
      return 'Lender';
    case 'auditor':
      return 'Auditor';
  }
}

export function formatEmploymentLabel(emp: string): string {
  const map: Record<string, string> = {
    salaried: 'Salaried',
    self_employed: 'Self-Employed',
    business_owner: 'Business Owner',
    freelancer: 'Freelancer',
  };
  return map[emp] ?? emp;
}

export function formatHistoryLabel(hist: string): string {
  const map: Record<string, string> = {
    excellent: 'Excellent',
    good: 'Good',
    average: 'Average',
    poor: 'Poor',
    no_history: 'No Prior History',
  };
  return map[hist] ?? hist;
}

let sessionExpiredHandler: ((message: string) => void) | null = null;

export function setSessionExpiredHandler(handler: ((message: string) => void) | null): void {
  sessionExpiredHandler = handler;
}

export async function apiRequest<T>(
  path: string,
  options: {
    method?: 'GET' | 'POST';
    token?: string | null;
    body?: unknown;
  } = {}
): Promise<T> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
  };
  if (options.token) {
    headers.Authorization = `Bearer ${options.token}`;
  }

  const res = await fetch(path, {
    method: options.method ?? 'GET',
    headers,
    body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
  });

  const data = (await res.json().catch(() => ({}))) as T & { error?: string };
  if (res.status === 401 && options.token && sessionExpiredHandler) {
    sessionExpiredHandler(data.error || 'Your session expired. Please sign in again.');
  }
  if (!res.ok) {
    throw new Error(data.error || `Request failed (${res.status})`);
  }
  return data;
}
