import { WebStandardStreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js";
import { extractBearerToken } from "@/lib/auth/session";
import { getDb } from "@/lib/db";
import { createTwiggyMcpServer } from "@/server/mcp/server";
import { authenticateEvalToken } from "@/server/services/eval-token.service";
import { validateSessionToken } from "@/server/services/auth.service";
import type { SafeUserProfile } from "@/types/domain";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function unauthorizedResponse(message: string): Response {
  return new Response(
    JSON.stringify({
      jsonrpc: "2.0",
      error: {
        code: -32001,
        message,
      },
      id: null,
    }),
    {
      status: 401,
      headers: {
        "Content-Type": "application/json",
        "WWW-Authenticate": 'Bearer realm="twiggy-genie-mcp", error="invalid_token"',
        "Cache-Control": "no-store",
      },
    }
  );
}

async function resolveAuthenticatedMcpUser(
  request: Request
): Promise<SafeUserProfile | null> {
  const bearer = extractBearerToken(request.headers.get("authorization"));
  if (!bearer) return null;

  const evalUser = await authenticateEvalToken(bearer);
  if (evalUser) return evalUser;

  const sessionUser = await validateSessionToken(bearer);
  if (sessionUser) return sessionUser;

  return null;
}

async function handleMcpRequest(request: Request): Promise<Response> {
  const bearer = extractBearerToken(request.headers.get("authorization"));
  if (!bearer) {
    return unauthorizedResponse(
      "Missing Authorization: Bearer <token> header. Request a token from POST /api/eval/token."
    );
  }

  let user: SafeUserProfile | null = null;
  try {
    user = await resolveAuthenticatedMcpUser(request);
  } catch (error) {
    console.error("[Twiggy MCP Auth Error]", error);
    return new Response(
      JSON.stringify({
        jsonrpc: "2.0",
        error: { code: -32603, message: "Authentication service error" },
        id: null,
      }),
      { status: 500, headers: { "Content-Type": "application/json" } }
    );
  }

  if (!user) {
    return unauthorizedResponse("Invalid or expired bearer token.");
  }

  // Stateless Streamable HTTP transport: ideal for Vercel serverless & multi-user isolation.
  // enableJsonResponse: true ensures both standard HTTP JSON clients and official MCP SDK
  // StreamableHTTPClientTransport work reliably without holding long-lived SSE sockets open.
  const transport = new WebStandardStreamableHTTPServerTransport({
    sessionIdGenerator: undefined,
    enableJsonResponse: true,
  });

  const server = createTwiggyMcpServer(user, getDb());

  try {
    await server.connect(transport);
    const response = await transport.handleRequest(request, {
      authInfo: {
        token: "[redacted]",
        clientId: user.id,
        scopes: ["commerce"],
      },
    });
    response.headers.set("Cache-Control", "no-store");
    return response;
  } catch (error) {
    console.error("[Twiggy MCP Transport Error]", error);
    return new Response(
      JSON.stringify({
        jsonrpc: "2.0",
        error: { code: -32603, message: "Failed to handle MCP request" },
        id: null,
      }),
      {
        status: 500,
        headers: {
          "Content-Type": "application/json",
          "Cache-Control": "no-store",
        },
      }
    );
  } finally {
    await transport.close().catch(() => undefined);
    await server.close().catch(() => undefined);
  }
}

export async function POST(request: Request): Promise<Response> {
  return handleMcpRequest(request);
}

export async function GET(): Promise<Response> {
  // In stateless Streamable HTTP mode, unsolicited server-to-client SSE streams are not used.
  return new Response(
    JSON.stringify({
      jsonrpc: "2.0",
      error: {
        code: -32000,
        message: "Method not allowed: stateless Streamable HTTP MCP accepts POST requests.",
      },
      id: null,
    }),
    {
      status: 405,
      headers: {
        "Content-Type": "application/json",
        Allow: "POST, OPTIONS",
      },
    }
  );
}

export async function DELETE(): Promise<Response> {
  return new Response(
    JSON.stringify({
      jsonrpc: "2.0",
      error: {
        code: -32000,
        message: "Method not allowed: stateless MCP server does not store client sessions.",
      },
      id: null,
    }),
    {
      status: 405,
      headers: {
        "Content-Type": "application/json",
        Allow: "POST, OPTIONS",
      },
    }
  );
}

export async function OPTIONS(): Promise<Response> {
  return new Response(null, {
    status: 204,
    headers: {
      Allow: "POST, OPTIONS",
      "Cache-Control": "no-store",
    },
  });
}
