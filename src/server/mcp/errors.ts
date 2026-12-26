import { ZodError } from "zod";
import type { CallToolResult } from "@modelcontextprotocol/sdk/types.js";
import { AppError } from "@/server/errors";

export function toMcpSuccess<T extends Record<string, unknown>>(
  data: T
): CallToolResult {
  return {
    content: [
      {
        type: "text",
        text: JSON.stringify(data),
      },
    ],
    structuredContent: data,
  };
}

export function toMcpError(error: unknown): {
  result: CallToolResult;
  code: string;
  safeMessage: string;
} {
  if (error instanceof ZodError) {
    const firstIssue = error.issues[0];
    const safeMessage = firstIssue
      ? `Invalid input at '${firstIssue.path.join(".") || "arguments"}': ${firstIssue.message}`
      : "Invalid tool arguments";
    const payload = {
      error: safeMessage,
      code: "VALIDATION_ERROR",
      issues: error.issues.map((i) => ({
        path: i.path.join("."),
        message: i.message,
      })),
    };
    return {
      code: "VALIDATION_ERROR",
      safeMessage,
      result: {
        isError: true,
        content: [{ type: "text", text: JSON.stringify(payload) }],
      },
    };
  }

  if (error instanceof AppError) {
    const payload = {
      error: error.message,
      code: error.code,
      ...(error.details ? { details: error.details } : {}),
    };
    return {
      code: error.code,
      safeMessage: error.message,
      result: {
        isError: true,
        content: [{ type: "text", text: JSON.stringify(payload) }],
      },
    };
  }

  console.error("[Twiggy MCP Tool Error]", error);
  const safeMessage = "An internal error occurred while executing this tool.";
  return {
    code: "INTERNAL_ERROR",
    safeMessage,
    result: {
      isError: true,
      content: [
        {
          type: "text",
          text: JSON.stringify({ error: safeMessage, code: "INTERNAL_ERROR" }),
        },
      ],
    },
  };
}
