# ietf-rfc-internet-standards-mcp

Live IETF RFC search, standards track metadata, Internet-Draft tracking, and Working Group document queries from the IETF Datatracker API (`datatracker.ietf.org`) over Model Context Protocol (MCP). Protocol engineers, security architects, and compliance reviewers can look up Internet standards with zero API keys and zero sign-up. It works right away.

## Hosted endpoint

Point any Streamable HTTP MCP client at the free hosted Cloudflare Worker endpoint.

```text
https://ietf-rfc-internet-standards-mcp.lipmichal.workers.dev/mcp
```

## Available tools

| Tool | Purpose |
| --- | --- |
| `search_rfcs` | Search published IETF RFCs by title keyword, standards level, or publication stream |
| `get_rfc_details` | Fetch full metadata, abstract, page count, keywords, and RFC Editor links for any RFC number |
| `search_internet_drafts` | Search IETF Internet-Drafts by title keyword or draft name substring sorted newest first |
| `get_working_group_docs` | List RFCs, drafts, or all documents published by an IETF Working Group such as httpbis, tls, or oauth |
| `list_recent_rfcs` | Retrieve the most recently published RFCs with optional stream or standards level filters |

## Client configuration

Add the remote URL to Claude Desktop, Cursor, or VS Code MCP settings.

```json
{
  "mcpServers": {
    "ietf-rfc-internet-standards": {
      "url": "https://ietf-rfc-internet-standards-mcp.lipmichal.workers.dev/mcp"
    }
  }
}
```

## Run locally over stdio

You can also run this server locally on Node 20 or newer over stdio.

```bash
npm install
npm run build
npm start
```

## Compliance and reliability

Every upstream call to `datatracker.ietf.org` sends a clear `User-Agent` header (`mcpstamp-ietf/1.0 (mailto:hello@mcpstamp.com)`). Cloudflare edge caching applies strictly to HTTP 2xx answers, so transient upstream errors don't get stuck in cache. All five tools declare read-only, non-destructive, idempotent, open-world annotations, and the Worker negotiates protocol version `2026-07-28` cleanly to `2025-11-25`.

## More MCP Servers and Readiness Check

This server belongs to the public MCP directory maintained by MCPStamp and Zovo.

- [Free live-data MCP directory](https://www.mcpstamp.com/free-servers/) with hosted keyless endpoints and client setup guides.
- [Free MCP readiness checker](https://www.mcpstamp.com/check/) to score any MCP server for Claude, ChatGPT, and registry submission.
- [MCP Readiness Audit ($490)](https://www.mcpstamp.com/services/#audit) for teams shipping a production server who want a hands-on security, schema, and store review.
- [Zovo Pro MCP Bundle ($39 one-time)](https://mcp.zovo.one/buy/bundle?src=gh.ietf-rfc-internet-standards-mcp) with hosted commercial servers and priority endpoints.
