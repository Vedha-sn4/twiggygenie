import { redirect } from "next/navigation";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { ProfileEditorForm } from "@/features/profile/profile-editor-form";
import { getCurrentUserFromSession } from "@/server/middleware/auth-guard";

export const dynamic = "force-dynamic";

export default async function ProfilePage() {
  const user = await getCurrentUserFromSession();
  if (!user) redirect("/login");

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <div>
        <h1 className="font-display text-3xl font-semibold text-brand-text">
          Profile & Safety Preferences
        </h1>
        <p className="mt-1.5 text-sm text-brand-muted">
          Updates are saved securely to PostgreSQL and enforced on future searches, carts, and MCP tool executions.
        </p>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="text-xl">Dietary & delivery settings</CardTitle>
          <CardDescription>
            Account ID: <span className="font-mono text-xs">{user.id}</span>
          </CardDescription>
        </CardHeader>
        <CardContent>
          <ProfileEditorForm initialUser={user} />
        </CardContent>
      </Card>
    </div>
  );
}
