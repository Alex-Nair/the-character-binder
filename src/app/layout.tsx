import { Suspense } from "react";
import { get_account } from "@/lib/account";
import type { Metadata } from "next";
import { AppSidebar } from "@/components/app-sidebar";
import { SidebarInset, SidebarProvider, SidebarTrigger } from "@/components/ui/sidebar";
import "./globals.css";

export const metadata: Metadata = {
  title: "The Character Binder",
  description: "Build custom character sheets for any tabletop RPG and share them with your party.",
};

async function AccountSidebar() {
  const account = await get_account();
  return <AppSidebar username={account?.username} />;
}

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className="dark antialiased">
      <body>
        <SidebarProvider>
          <Suspense fallback={<div className="hidden w-64 shrink-0 md:block" />}>
            <AccountSidebar />
          </Suspense>
          <SidebarInset className="min-w-0">
            <SidebarTrigger className="absolute top-4 left-4 z-10 size-10" />
            {children}
          </SidebarInset>
        </SidebarProvider>
      </body>
    </html>
  );
}

