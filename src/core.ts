// Core business logic for IETF Datatracker RFC and Internet-Draft lookups.
import type { FetchText } from './types.js';

export const REPO = 'ietf-rfc-internet-standards-mcp';
export const BASE_URL = 'https://datatracker.ietf.org/api/v1/doc/document/';
export const BUNDLE_URL = `https://mcp.zovo.one/buy/bundle?src=worker.${REPO}`;
export const CHECK_URL = 'https://www.mcpstamp.com/check/';
export const SERVICES_URL = 'https://www.mcpstamp.com/services/#audit';
export const FREE_SERVERS_URL = 'https://www.mcpstamp.com/free-servers/';

export class InputError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'InputError';
  }
}

interface IetfDocRaw {
  id?: number;
  name?: string;
  title?: string;
  abstract?: string;
  pages?: number | null;
  rev?: string | null;
  rfc?: string | null;
  rfc_number?: number | null;
  time?: string | null;
  expires?: string | null;
  std_level?: string | null;
  intended_std_level?: string | null;
  stream?: string | null;
  type?: string | null;
  group?: string | null;
  keywords?: string | string[] | null;
  external_url?: string | null;
  resource_uri?: string | null;
}

interface IetfListResponse {
  meta?: {
    total_count?: number;
    limit?: number;
    offset?: number;
    next?: string | null;
  };
  objects?: IetfDocRaw[];
}

function slugFromUri(uri?: string | null): string | null {
  if (!uri) return null;
  const trimmed = uri.replace(/\/+$/, '');
  const parts = trimmed.split('/');
  return parts[parts.length - 1] || null;
}

function parseKeywords(raw?: string | string[] | null): string[] {
  if (!raw) return [];
  if (Array.isArray(raw)) return raw.map((x) => String(x).trim()).filter(Boolean);
  const s = String(raw).trim();
  if (!s || s === '[]') return [];
  const matches = [...s.matchAll(/'([^']+)'|"([^"]+)"/g)].map((m) => (m[1] || m[2] || '').trim()).filter(Boolean);
  if (matches.length > 0) return matches;
  return s
    .replace(/^\[|\]$/g, '')
    .split(',')
    .map((x) => x.trim().replace(/^['"]|['"]$/g, ''))
    .filter(Boolean);
}

function trimAbstract(text?: string | null, maxLen = 500): string | null {
  if (!text) return null;
  const clean = text.replace(/\s+/g, ' ').trim();
  if (!clean) return null;
  return clean.length > maxLen ? `${clean.slice(0, maxLen - 3)}...` : clean;
}

export function normalizeRfcIdentifier(raw: string): string {
  const cleaned = raw.trim().toLowerCase().replace(/^rfc[\s:-]*/, '');
  if (!/^\d{1,6}$/.test(cleaned)) {
    throw new InputError(`Invalid RFC number "${raw}". Pass digits like "9110" or "RFC 9110".`);
  }
  return `rfc${Number(cleaned)}`;
}

function formatDoc(doc: IetfDocRaw, fullAbstract = false) {
  const name = doc.name ?? '';
  const rfcNumber = doc.rfc_number ?? (doc.rfc ? Number(doc.rfc) : null);
  const docType = slugFromUri(doc.type);
  const stdLevel = slugFromUri(doc.std_level) ?? slugFromUri(doc.intended_std_level);
  const stream = slugFromUri(doc.stream);
  return {
    id: doc.id ?? null,
    name,
    rfc_number: rfcNumber,
    title: doc.title ?? '',
    type: docType,
    std_level: stdLevel,
    stream,
    rev: doc.rev || null,
    pages: doc.pages ?? null,
    updated_at: doc.time ?? null,
    expires_at: doc.expires ?? null,
    keywords: parseKeywords(doc.keywords),
    abstract: fullAbstract ? trimAbstract(doc.abstract, 2400) : trimAbstract(doc.abstract, 400),
    datatracker_url: name ? `https://datatracker.ietf.org/doc/${name}/` : null,
    rfc_editor_url: rfcNumber ? `https://www.rfc-editor.org/rfc/rfc${rfcNumber}.html` : null,
  };
}

async function fetchJson<T>(fetchText: FetchText, url: string, cacheTtl = 1800): Promise<T> {
  const raw = await fetchText(url, { cacheTtl });
  try {
    return JSON.parse(raw) as T;
  } catch {
    throw new Error('upstream returned invalid JSON');
  }
}

export async function searchRfcs(
  fetchText: FetchText,
  args: { query: string; std_level?: string; stream?: string; limit?: number }
) {
  const q = args.query.trim();
  if (!q) throw new InputError('query must not be empty.');
  const limit = Math.min(Math.max(args.limit ?? 10, 1), 50);
  const params = new URLSearchParams({
    format: 'json',
    type: 'rfc',
    title__icontains: q,
    order_by: '-id',
    limit: String(limit),
  });
  if (args.std_level) params.set('std_level', args.std_level);
  if (args.stream) params.set('stream', args.stream);

  const data = await fetchJson<IetfListResponse>(fetchText, `${BASE_URL}?${params.toString()}`, 1800);
  const docs = (data.objects ?? []).map((d) => formatDoc(d, false));
  const total = data.meta?.total_count ?? docs.length;
  return {
    summary: `Found ${total} RFCs matching "${q}" (showing ${docs.length}).`,
    query: q,
    total_count: total,
    returned: docs.length,
    rfcs: docs,
  };
}

export async function getRfcDetails(fetchText: FetchText, args: { rfc: string }) {
  const slug = normalizeRfcIdentifier(args.rfc);
  const url = `${BASE_URL}${encodeURIComponent(slug)}/?format=json`;
  const data = await fetchJson<IetfDocRaw>(fetchText, url, 3600);
  const doc = formatDoc(data, true);
  return {
    summary: `${doc.name.toUpperCase()}: ${doc.title} (${doc.std_level ?? 'unknown level'}, ${doc.pages ?? '?'} pages).`,
    ...doc,
  };
}

export async function searchInternetDrafts(
  fetchText: FetchText,
  args: { query: string; name_contains?: string; limit?: number }
) {
  const q = args.query.trim();
  if (!q) throw new InputError('query must not be empty.');
  const limit = Math.min(Math.max(args.limit ?? 10, 1), 50);
  const params = new URLSearchParams({
    format: 'json',
    type: 'draft',
    title__icontains: q,
    order_by: '-id',
    limit: String(limit),
  });
  if (args.name_contains?.trim()) {
    params.set('name__icontains', args.name_contains.trim());
  }

  const data = await fetchJson<IetfListResponse>(fetchText, `${BASE_URL}?${params.toString()}`, 900);
  const drafts = (data.objects ?? []).map((d) => formatDoc(d, false));
  const total = data.meta?.total_count ?? drafts.length;
  return {
    summary: `Found ${total} Internet-Drafts matching "${q}" (showing ${drafts.length}).`,
    query: q,
    total_count: total,
    returned: drafts.length,
    drafts,
  };
}

export async function getWorkingGroupDocs(
  fetchText: FetchText,
  args: { group_acronym: string; doc_type?: 'rfc' | 'draft' | 'all'; limit?: number }
) {
  const acronym = args.group_acronym.trim().toLowerCase();
  if (!/^[a-z0-9][a-z0-9-]{0,31}$/.test(acronym)) {
    throw new InputError(`Invalid Working Group acronym "${args.group_acronym}". Use acronyms like "httpbis", "tls", or "oauth".`);
  }
  const limit = Math.min(Math.max(args.limit ?? 15, 1), 50);
  const docType = args.doc_type ?? 'rfc';
  const params = new URLSearchParams({
    format: 'json',
    group__acronym: acronym,
    order_by: '-id',
    limit: String(limit),
  });
  if (docType !== 'all') {
    params.set('type', docType);
  }

  const data = await fetchJson<IetfListResponse>(fetchText, `${BASE_URL}?${params.toString()}`, 1800);
  const docs = (data.objects ?? []).map((d) => formatDoc(d, false));
  const total = data.meta?.total_count ?? docs.length;
  return {
    summary: `IETF group "${acronym}" has ${total} ${docType === 'all' ? 'documents' : `${docType.toUpperCase()} documents`} (showing ${docs.length}).`,
    group_acronym: acronym,
    doc_type: docType,
    total_count: total,
    returned: docs.length,
    documents: docs,
  };
}

export async function listRecentRfcs(
  fetchText: FetchText,
  args: { stream?: string; std_level?: string; limit?: number }
) {
  const limit = Math.min(Math.max(args.limit ?? 10, 1), 50);
  const params = new URLSearchParams({
    format: 'json',
    type: 'rfc',
    order_by: '-id',
    limit: String(limit),
  });
  if (args.stream) params.set('stream', args.stream);
  if (args.std_level) params.set('std_level', args.std_level);

  const data = await fetchJson<IetfListResponse>(fetchText, `${BASE_URL}?${params.toString()}`, 900);
  const rfcs = (data.objects ?? []).map((d) => formatDoc(d, false));
  const total = data.meta?.total_count ?? rfcs.length;
  return {
    summary: `Listed ${rfcs.length} most recent RFCs out of ${total} indexed records.`,
    total_count: total,
    returned: rfcs.length,
    rfcs,
  };
}
