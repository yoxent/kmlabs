import { type NextRequest } from "next/server";
import { createClient } from "./utils/supabase/middleware";

export async function proxy(request: NextRequest) {
  return createClient(request);
}

export const config = {
  // The pricing API is authorized by the shared access code and is polled.
  // Skip it so session refresh does not add a Supabase round trip to each poll.
  matcher: ["/((?!api|_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)"],
};
