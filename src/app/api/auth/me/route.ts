import { getSessionContext } from "@/lib/auth";
import { authStateDTO } from "@/lib/auth-state";
import { jsonError, ok, handleError } from "@/lib/api";

export async function GET() {
  try {
    const context = await getSessionContext();
    if (!context) return jsonError("برای دسترسی باید وارد شوید.", 401);
    return ok(await authStateDTO(context));
  } catch (error) {
    return handleError(error);
  }
}
