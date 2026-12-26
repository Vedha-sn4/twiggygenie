import { redirect } from "next/navigation";
import { CustomerNavbar } from "@/components/layout/customer-navbar";
import { Footer } from "@/components/layout/footer";
import { getCurrentUserFromSession } from "@/server/middleware/auth-guard";

export const dynamic = "force-dynamic";

export default async function CustomerLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const user = await getCurrentUserFromSession();
  if (!user) {
    redirect("/login");
  }

  return (
    <div className="min-h-screen flex flex-col bg-brand-bg">
      <CustomerNavbar userName={user.name} />
      <main className="mx-auto w-full max-w-7xl flex-1 px-4 py-8 sm:px-6 lg:px-8">
        {children}
      </main>
      <Footer />
    </div>
  );
}
