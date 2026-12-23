"use client";

import React from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  MessageSquarePlus,
  Sparkles,
  Store,
  PackageCheck,
  UserCog,
  LogOut,
  Trash2,
  X,
} from "lucide-react";
import { BrandLogo } from "./brand";
import { cn } from "@/lib/utils";
import type { ClientUser } from "@/lib/client/types";

export interface SidebarConversation {
  id: string;
  title: string;
  updatedAt: string;
}

export function AppSidebar({
  user,
  conversations = [],
  activeConversationId,
  onNewChat,
  onSelectConversation,
  onDeleteConversation,
  mobileOpen,
  onCloseMobile,
}: {
  user: ClientUser | null;
  conversations?: SidebarConversation[];
  activeConversationId?: string;
  onNewChat?: () => void;
  onSelectConversation?: (id: string) => void;
  onDeleteConversation?: (id: string) => void;
  mobileOpen?: boolean;
  onCloseMobile?: () => void;
}) {
  const pathname = usePathname();
  const router = useRouter();

  const handleLogout = async () => {
    await fetch("/api/auth/logout", { method: "POST" });
    router.push("/login");
    router.refresh();
  };

  const navItems = [
    { href: "/chat", label: "Genie Chat", icon: Sparkles },
    { href: "/dashboard", label: "Restaurants", icon: Store },
    { href: "/orders", label: "Orders", icon: PackageCheck },
    { href: "/profile", label: "Profile & MCP", icon: UserCog },
  ];

  const inner = (
    <aside className="flex h-full w-64 shrink-0 flex-col border-r border-cream-300/80 bg-cream-50/95">
      {/* Header */}
      <div className="flex items-center justify-between px-4 py-4 border-b border-cream-200">
        <Link href="/chat" onClick={onCloseMobile}>
          <BrandLogo />
        </Link>
        {onCloseMobile && (
          <button
            onClick={onCloseMobile}
            className="lg:hidden rounded-lg p-1.5 text-forest-700 hover:bg-cream-200"
            aria-label="Close sidebar"
          >
            <X className="h-4 w-4" />
          </button>
        )}
      </div>

      {/* New conversation button */}
      <div className="px-3 pt-3 pb-2">
        <button
          onClick={() => {
            if (onNewChat) {
              onNewChat();
            } else {
              router.push("/chat");
            }
            onCloseMobile?.();
          }}
          className="flex w-full items-center justify-center gap-2 rounded-xl bg-forest-700 px-3 py-2.5 text-sm font-semibold text-cream-50 shadow-sm transition hover:bg-forest-600"
        >
          <MessageSquarePlus className="h-4 w-4 text-saffron-300" />
          New Order Chat
        </button>
      </div>

      {/* Nav links */}
      <nav className="px-3 py-2 space-y-0.5">
        {navItems.map((item) => {
          const Icon = item.icon;
          const active = pathname === item.href;
          return (
            <Link
              key={item.href}
              href={item.href}
              onClick={onCloseMobile}
              className={cn(
                "flex items-center gap-2.5 rounded-xl px-3 py-2 text-sm font-medium transition-colors",
                active
                  ? "bg-forest-100 text-forest-900 font-semibold"
                  : "text-forest-700/80 hover:bg-cream-200/80 hover:text-forest-900"
              )}
            >
              <Icon
                className={cn(
                  "h-4 w-4",
                  active ? "text-forest-700" : "text-forest-600/70"
                )}
              />
              {item.label}
            </Link>
          );
        })}
      </nav>

      {/* Chat history */}
      {conversations.length > 0 && (
        <div className="flex-1 overflow-y-auto px-3 pt-3 pb-2">
          <p className="px-2 pb-1.5 text-[10px] font-bold uppercase tracking-[0.14em] text-muted-foreground">
            Recent Chats
          </p>
          <div className="space-y-0.5">
            {conversations.map((conv) => {
              const isSelected = conv.id === activeConversationId;
              return (
                <div
                  key={conv.id}
                  className={cn(
                    "group flex items-center gap-1 rounded-xl px-2.5 py-2 text-xs transition-colors cursor-pointer",
                    isSelected
                      ? "bg-white border border-cream-300 text-forest-900 font-semibold shadow-sm"
                      : "text-forest-800/75 hover:bg-cream-200/70"
                  )}
                  onClick={() => {
                    onSelectConversation?.(conv.id);
                    onCloseMobile?.();
                  }}
                >
                  <span className="flex-1 truncate">{conv.title}</span>
                  {onDeleteConversation && (
                    <button
                      onClick={(e) => {
                        e.stopPropagation();
                        onDeleteConversation(conv.id);
                      }}
                      className="opacity-0 group-hover:opacity-100 p-1 rounded hover:bg-red-50 hover:text-red-600 transition"
                      aria-label="Delete conversation"
                    >
                      <Trash2 className="h-3 w-3" />
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}

      {conversations.length === 0 && <div className="flex-1" />}

      {/* User profile footer */}
      <div className="border-t border-cream-200 p-3">
        {user ? (
          <div className="rounded-xl bg-white border border-cream-200 p-2.5">
            <div className="flex items-center justify-between gap-2">
              <div className="min-w-0">
                <p className="truncate text-xs font-semibold text-forest-900">
                  {user.name}
                </p>
                <p className="truncate text-[11px] text-muted-foreground">
                  {user.preference.diet.toUpperCase()} · {user.preference.city} · ₹
                  {user.preference.defaultBudget}
                </p>
              </div>
              <button
                onClick={handleLogout}
                title="Sign out"
                className="rounded-lg p-1.5 text-forest-700 hover:bg-cream-200 transition"
              >
                <LogOut className="h-3.5 w-3.5" />
              </button>
            </div>
            {user.preference.allergens.length > 0 && (
              <div className="mt-1.5 flex flex-wrap gap-1">
                {user.preference.allergens.map((a) => (
                  <span
                    key={a}
                    className="rounded-full bg-red-50 border border-red-200 px-2 py-0.5 text-[10px] font-medium text-red-700"
                  >
                    No {a.replace("_", " ")}
                  </span>
                ))}
              </div>
            )}
          </div>
        ) : (
          <Link
            href="/login"
            className="flex w-full items-center justify-center rounded-xl border border-forest-200 bg-white px-3 py-2 text-xs font-semibold text-forest-800 hover:bg-forest-50"
          >
            Sign in
          </Link>
        )}
      </div>
    </aside>
  );

  return (
    <>
      <div className="hidden lg:block h-full">{inner}</div>
      {mobileOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div
            className="fixed inset-0 bg-forest-900/40 backdrop-blur-xs"
            onClick={onCloseMobile}
          />
          <div className="relative z-10 h-full shadow-2xl">{inner}</div>
        </div>
      )}
    </>
  );
}
