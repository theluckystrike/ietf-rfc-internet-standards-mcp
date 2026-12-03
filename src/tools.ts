// Tool registry shared by the stdio and Cloudflare Worker entries.
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { z } from 'zod';
import {
  getRfcDetails,
  getWorkingGroupDocs,
  InputError,
  listRecentRfcs,
  REPO,
  searchInternetDrafts,
  searchRfcs,
} from './core.js';
import type { FetchText } from './types.js';

export const VERSION = '1.0.0';

export const META = {
  alias: 'ietf-rfc-internet-standards',
  metaDescription:
    'Live IETF Datatracker MCP server for searching RFCs, inspecting RFC metadata, browsing Internet-Drafts, querying Working Group documents, and tracking recent Internet standards.',
  intro:
    'Live IETF RFC search, standards metadata, Internet-Draft tracking, and Working Group document listings read directly from the IETF Datatracker API.',
};

export const TOOL_INFO = [
  {
    name: 'search_rfcs',
    blurb: 'Search published IETF RFCs by title keyword, standards level, or publication stream.',
  },
  {
    name: 'get_rfc_details',
    blurb: 'Fetch full metadata, abstract, page count, standards track level, and canonical links for any RFC number.',
  },
  {
    name: 'search_internet_drafts',
    blurb: 'Search active and archived IETF Internet-Drafts by title keyword or draft name fragment.',
  },
  {
    name: 'get_working_group_docs',
    blurb: 'List RFCs or Internet-Drafts authored by a specific IETF Working Group such as httpbis, tls, oauth, or quic.',
  },
  {
    name: 'list_recent_rfcs',
    blurb: 'List the latest published IETF RFCs ordered newest first with optional stream or standards level filters.',
  },
];

const RO = { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: true } as const;

const STD_LEVEL_ENUM = z.enum(['std', 'ps', 'bcp', 'inf', 'exp', 'hist', 'ds']);
const STREAM_ENUM = z.enum(['ietf', 'irtf', 'ise', 'iab', 'editorial']);

function ok(data: Record<string, unknown> & { summary: string }) {
  return {
    content: [{ type: 'text' as const, text: `${data.summary}\n\n${JSON.stringify(data, null, 2)}` }],
    structuredContent: data,
  };
}

function fail(e: unknown) {
  const msg = e instanceof Error ? e.message : String(e);
  return {
    isError: true,
    content: [{ type: 'text' as const, text: `${e instanceof InputError ? 'Error' : 'Upstream IETF Datatracker error'}: ${msg}` }],
  };
}

const wrap = <A>(fn: (a: A) => Promise<Record<string, unknown> & { summary: string }>) => async (a: A) => {
  try {
    return ok(await fn(a));
  } catch (e) {
    return fail(e);
  }
};

export function createServer(fetchText: FetchText): McpServer {
  const server = new McpServer({ name: REPO, version: VERSION });

  server.registerTool(
    'search_rfcs',
    {
      title: 'Search published IETF RFCs',
      description:
        'Search published IETF RFCs by title keyword with optional standards level (std, ps, bcp, inf, exp, hist, ds) and stream (ietf, irtf, ise, iab, editorial) filters.',
      inputSchema: {
        query: z.string().min(1).describe('Title search keyword (e.g. "HTTP", "TLS", "OAuth", "QUIC").'),
        std_level: STD_LEVEL_ENUM.optional().describe('Optional standards level filter ("std", "ps", "bcp", "inf", "exp", "hist", "ds").'),
        stream: STREAM_ENUM.optional().describe('Optional publication stream ("ietf", "irtf", "ise", "iab", "editorial").'),
        limit: z.number().int().min(1).max(50).optional().describe('Number of RFCs to return (1 to 50). Default 10.'),
      },
      annotations: { title: 'Search published IETF RFCs', ...RO },
    },
    wrap((a: any) => searchRfcs(fetchText, a))
  );

  server.registerTool(
    'get_rfc_details',
    {
      title: 'Get RFC metadata and abstract',
      description:
        'Fetch full IETF Datatracker metadata for a specific RFC by number (such as "9110", "RFC 9110", or "rfc9110"), including title, abstract, standards level, pages, keywords, and RFC Editor URL.',
      inputSchema: {
        rfc: z.string().min(1).describe('RFC identifier or number (e.g. "9110", "RFC 8446", or "rfc9110").'),
      },
      annotations: { title: 'Get RFC metadata and abstract', ...RO },
    },
    wrap((a: any) => getRfcDetails(fetchText, a))
  );

  server.registerTool(
    'search_internet_drafts',
    {
      title: 'Search IETF Internet-Drafts',
      description:
        'Search IETF Internet-Drafts by title keyword and optional draft name fragment, sorted newest first with revision numbers, expiration timestamps, and abstracts.',
      inputSchema: {
        query: z.string().min(1).describe('Title search keyword (e.g. "oauth", "post-quantum", "http3").'),
        name_contains: z.string().optional().describe('Optional draft filename substring (e.g. "draft-ietf-oauth").'),
        limit: z.number().int().min(1).max(50).optional().describe('Number of drafts to return (1 to 50). Default 10.'),
      },
      annotations: { title: 'Search IETF Internet-Drafts', ...RO },
    },
    wrap((a: any) => searchInternetDrafts(fetchText, a))
  );

  server.registerTool(
    'get_working_group_docs',
    {
      title: 'List IETF Working Group documents',
      description:
        'Retrieve RFCs, Internet-Drafts, or all documents published by an IETF Working Group identified by its acronym (e.g. "httpbis", "tls", "oauth", "quic").',
      inputSchema: {
        group_acronym: z.string().min(1).describe('IETF Working Group acronym (e.g. "httpbis", "tls", "oauth", "dnsop").'),
        doc_type: z.enum(['rfc', 'draft', 'all']).optional().describe('Document type filter: "rfc" (default), "draft", or "all".'),
        limit: z.number().int().min(1).max(50).optional().describe('Number of documents to return (1 to 50). Default 15.'),
      },
      annotations: { title: 'List IETF Working Group documents', ...RO },
    },
    wrap((a: any) => getWorkingGroupDocs(fetchText, a))
  );

  server.registerTool(
    'list_recent_rfcs',
    {
      title: 'List recently published RFCs',
      description:
        'List the most recently published IETF RFCs ordered newest first, with optional filters for publication stream or standards track level.',
      inputSchema: {
        stream: STREAM_ENUM.optional().describe('Optional publication stream ("ietf", "irtf", "ise", "iab", "editorial").'),
        std_level: STD_LEVEL_ENUM.optional().describe('Optional standards level ("std", "ps", "bcp", "inf", "exp", "hist", "ds").'),
        limit: z.number().int().min(1).max(50).optional().describe('Number of recent RFCs to return (1 to 50). Default 10.'),
      },
      annotations: { title: 'List recently published RFCs', ...RO },
    },
    wrap((a: any) => listRecentRfcs(fetchText, a))
  );

  return server;
}
