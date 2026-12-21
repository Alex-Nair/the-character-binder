"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  BookOpen, CircleHelp, CircleUserRound, House, LogIn, MessagesSquare,
  PanelsTopLeft, UserPlus, UserRound, UsersRound,
} from "lucide-react";
import {
  Sidebar, SidebarContent, SidebarFooter, SidebarHeader, SidebarMenu,
  SidebarMenuButton, SidebarMenuItem, SidebarSeparator, useSidebar,
} from "@/components/ui/sidebar";

const groups = [
  [
    { label: "Home", href: "/", icon: House },
    { label: "Characters", href: "/characters", icon: UserRound },
    { label: "Parties", href: "/parties", icon: UsersRound },
    { label: "Blueprints", href: "/blueprints", icon: PanelsTopLeft },
  ],
  [
    { label: "Help", href: "/help", icon: CircleHelp },
    { label: "Q&A", href: "/qna", icon: MessagesSquare },
  ],
];

export function AppSidebar({ username }: { username?: string }) {
  const pathname = usePathname();
  const { setOpenMobile } = useSidebar();
  const closeMenu = () => setOpenMobile(false);
  const button = "flex h-11 items-center justify-center gap-2 rounded-lg text-sm font-semibold transition-colors";

  return (
    <Sidebar>
      <SidebarHeader className="px-6 py-8">
        <Link href="/" onClick={closeMenu} className="flex items-center gap-3 font-bold tracking-tight">
          <BookOpen className="size-8 text-primary" />
          <span className="text-lg leading-5">The Character<br />Binder</span>
        </Link>
      </SidebarHeader>
      <SidebarContent className="px-4">
        <nav aria-label="Main">
          {groups.map((group, index) => (
            <div key={group[0].href}>
              {index > 0 && <SidebarSeparator className="my-5" />}
              <SidebarMenu className="gap-1.5">
                {group.map(({ label, href, icon: Icon }) => (
                  <SidebarMenuItem key={href}>
                    <SidebarMenuButton
                      render={<Link href={href} onClick={closeMenu} />}
                      isActive={pathname === href}
                      aria-current={pathname === href ? "page" : undefined}
                      className="h-12 gap-3.5 rounded-lg px-4 text-base data-active:ring-1 data-active:ring-primary/20 [&_svg]:size-5"
                    >
                      <Icon strokeWidth={1.7} />
                      {label}
                    </SidebarMenuButton>
                  </SidebarMenuItem>
                ))}
              </SidebarMenu>
            </div>
          ))}
        </nav>
      </SidebarContent>
      <SidebarFooter className="gap-3 border-t p-5">
        {username ? (
          <Link href="/account" onClick={closeMenu} className="flex items-center gap-3 rounded-lg p-2 hover:bg-sidebar-accent">
            <CircleUserRound className="size-8 text-primary" />
            <span className="min-w-0 truncate font-semibold">{username}<span className="block text-sm font-normal text-muted-foreground">View Account</span></span>
          </Link>
        ) : (
          <>
            <Link href="/login" onClick={closeMenu} className={button + " border border-input hover:bg-accent"}>
              <LogIn size={18} /> Login
            </Link>
            <Link href="/signup" onClick={closeMenu} className={button + " bg-primary text-primary-foreground hover:bg-cyan-200"}>
              <UserPlus size={18} /> Signup
            </Link>
          </>
        )}
      </SidebarFooter>
    </Sidebar>
  );
}


