import { describe, expect, it } from 'vitest';
import {
  getRfcDetails,
  getWorkingGroupDocs,
  InputError,
  listRecentRfcs,
  normalizeRfcIdentifier,
  searchInternetDrafts,
  searchRfcs,
} from '../src/core.js';
import worker, { normalizeProtocolVersion } from '../src/worker.js';
import { LATEST_PROTOCOL_VERSION } from '@modelcontextprotocol/sdk/types.js';
import type { FetchText } from '../src/types.js';

const MOCK_RFC = {
  id: 130912,
  name: 'rfc9110',
  rfc: '9110',
  rfc_number: 9110,
  title: 'HTTP Semantics',
  abstract: 'The Hypertext Transfer Protocol (HTTP) is a stateless application-level protocol.',
  pages: 194,
  rev: '',
  time: '2022-06-06T12:00:00Z',
  expires: null,
  std_level: '/api/v1/name/stdlevelname/std/',
  stream: '/api/v1/name/streamname/ietf/',
  type: '/api/v1/name/doctypename/rfc/',
  keywords: "['HTTP', 'HTTP semantics']",
};

const MOCK_DRAFT = {
  id: 160001,
  name: 'draft-ietf-oauth-v2-1',
  rfc: null,
  rfc_number: null,
  title: 'The OAuth 2.1 Authorization Framework',
  abstract: 'OAuth 2.1 consolidates the OAuth 2.0 specification and best current practices.',
  pages: 82,
  rev: '12',
  time: '2026-11-20T10:00:00Z',
  expires: '2027-05-24T10:00:00Z',
  intended_std_level: '/api/v1/name/stdlevelname/ps/',
  stream: '/api/v1/name/streamname/ietf/',
  type: '/api/v1/name/doctypename/draft/',
  keywords: '[]',
};

const mockFetch: FetchText = async (url) => {
  if (url.includes('/rfc9110/?format=json')) return JSON.stringify(MOCK_RFC);
  if (url.includes('type=draft')) {
    return JSON.stringify({ meta: { total_count: 1 }, objects: [MOCK_DRAFT] });
  }
  return JSON.stringify({ meta: { total_count: 1 }, objects: [MOCK_RFC] });
};

describe('ietf-rfc-internet-standards-mcp', () => {
  it('normalizes RFC identifiers', () => {
    expect(normalizeRfcIdentifier('9110')).toBe('rfc9110');
    expect(normalizeRfcIdentifier('RFC 9110')).toBe('rfc9110');
    expect(normalizeRfcIdentifier('rfc009110')).toBe('rfc9110');
  });

  it('rejects invalid RFC numbers', () => {
    expect(() => normalizeRfcIdentifier('abc')).toThrow(InputError);
  });

  it('searches RFCs with filters', async () => {
    let seenUrl = '';
    const res = await searchRfcs(
      async (u) => {
        seenUrl = u;
        return mockFetch(u);
      },
      { query: 'HTTP', std_level: 'std', stream: 'ietf', limit: 5 }
    );
    expect(seenUrl).toContain('title__icontains=HTTP');
    expect(seenUrl).toContain('std_level=std');
    expect(seenUrl).toContain('stream=ietf');
    expect(res.rfcs[0].rfc_number).toBe(9110);
    expect(res.rfcs[0].std_level).toBe('std');
  });

  it('rejects blank search_rfcs query', async () => {
    await expect(searchRfcs(mockFetch, { query: '   ' })).rejects.toThrow(InputError);
  });

  it('fetches RFC details with canonical URLs and keywords', async () => {
    const res = await getRfcDetails(mockFetch, { rfc: 'RFC 9110' });
    expect(res.rfc_number).toBe(9110);
    expect(res.keywords).toEqual(['HTTP', 'HTTP semantics']);
    expect(res.rfc_editor_url).toBe('https://www.rfc-editor.org/rfc/rfc9110.html');
  });

  it('searches Internet-Drafts with optional name filter', async () => {
    let seenUrl = '';
    const res = await searchInternetDrafts(
      async (u) => {
        seenUrl = u;
        return mockFetch(u);
      },
      { query: 'OAuth', name_contains: 'draft-ietf-oauth' }
    );
    expect(seenUrl).toContain('type=draft');
    expect(seenUrl).toContain('name__icontains=draft-ietf-oauth');
    expect(res.drafts[0].rev).toBe('12');
    expect(res.drafts[0].std_level).toBe('ps');
  });

  it('lists Working Group documents and validates acronyms', async () => {
    const res = await getWorkingGroupDocs(mockFetch, { group_acronym: 'httpbis', doc_type: 'rfc' });
    expect(res.group_acronym).toBe('httpbis');
    expect(res.documents).toHaveLength(1);
    await expect(getWorkingGroupDocs(mockFetch, { group_acronym: 'bad group!' })).rejects.toThrow(InputError);
  });

  it('lists recent RFCs ordered by -id', async () => {
    let seenUrl = '';
    const res = await listRecentRfcs(
      async (u) => {
        seenUrl = u;
        return mockFetch(u);
      },
      { limit: 3 }
    );
    expect(seenUrl).toContain('order_by=-id');
    expect(res.returned).toBe(1);
  });

  it('normalizes future MCP protocol versions', () => {
    const req = new Request('https://example.com/mcp', {
      method: 'POST',
      headers: { 'MCP-Protocol-Version': '2026-07-28' },
    });
    const norm = normalizeProtocolVersion(req);
    expect(norm.headers.get('mcp-protocol-version')).toBe(LATEST_PROTOCOL_VERSION);
  });

  it('serves /health and rejects GET /mcp with 405', async () => {
    const h = await worker.fetch(new Request('https://example.com/health'));
    expect(h.status).toBe(200);
    const body = (await h.json()) as { ok: boolean; name: string };
    expect(body.ok).toBe(true);
    expect(body.name).toBe('ietf-rfc-internet-standards-mcp');

    const m = await worker.fetch(new Request('https://example.com/mcp'));
    expect(m.status).toBe(405);
  });

  it('handles MCP initialize and tools/list over Worker fetch', async () => {
    const initRes = await worker.fetch(
      new Request('https://example.com/mcp', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json, text/event-stream',
          'MCP-Protocol-Version': '2026-07-28',
        },
        body: JSON.stringify({
          jsonrpc: '2.0',
          id: 1,
          method: 'initialize',
          params: { protocolVersion: '2026-07-28', capabilities: {}, clientInfo: { name: 'test', version: '1.0' } },
        }),
      })
    );
    expect(initRes.status).toBe(200);

    const listRes = await worker.fetch(
      new Request('https://example.com/mcp', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json, text/event-stream',
          'MCP-Protocol-Version': '2026-07-28',
        },
        body: JSON.stringify({ jsonrpc: '2.0', id: 2, method: 'tools/list', params: {} }),
      })
    );
    expect(listRes.status).toBe(200);
    const json = (await listRes.json()) as { result: { tools: Array<{ name: string; annotations?: { readOnlyHint?: boolean } }> } };
    expect(json.result.tools.map((t) => t.name)).toEqual([
      'search_rfcs',
      'get_rfc_details',
      'search_internet_drafts',
      'get_working_group_docs',
      'list_recent_rfcs',
    ]);
    for (const t of json.result.tools) {
      expect(t.annotations?.readOnlyHint).toBe(true);
    }
  });
});
