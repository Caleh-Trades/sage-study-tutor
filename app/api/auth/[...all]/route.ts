import { toNextJsHandler } from "better-auth/next-js";
import { accountsConfigured } from "@/lib/auth-config";
import { getAuth } from "@/lib/auth";
import { ensureDbReady } from "@/lib/db";

const unavailable = () =>
  Response.json(
    { message: "Accounts are not available on this deployment yet." },
    { status: 503 },
  );

async function handle(request: Request) {
  if (!accountsConfigured()) {
    if (request.method === "GET") return Response.json(null);
    return unavailable();
  }
  await ensureDbReady();
  const handler = toNextJsHandler(getAuth());
  if (request.method === "GET") return handler.GET(request);
  if (request.method === "POST") return handler.POST(request);
  return Response.json({ message: "Method not allowed." }, { status: 405 });
}

export const GET = handle;
export const POST = handle;
