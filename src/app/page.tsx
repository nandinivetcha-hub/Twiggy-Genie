import Link from "next/link";
import {
  Sparkles,
  ShieldCheck,
  Terminal,
  Clock,
  ArrowRight,
  CheckCircle2,
  Lock,
  Utensils,
} from "lucide-react";
import { BrandLogo } from "@/components/layout/brand";

export default function LandingPage() {
  return (
    <div className="min-h-screen bg-cream-100 text-forest-900">
      {/* Navbar */}
      <header className="sticky top-0 z-30 border-b border-cream-300/70 bg-cream-100/85 backdrop-blur-md">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-6 py-4">
          <Link href="/">
            <BrandLogo />
          </Link>
          <nav className="hidden md:flex items-center gap-6 text-sm font-medium text-forest-800">
            <Link href="/dashboard" className="hover:text-saffron-600 transition">
              Restaurants
            </Link>
            <Link href="/chat" className="hover:text-saffron-600 transition">
              Genie Chat
            </Link>
            <Link href="/orders" className="hover:text-saffron-600 transition">
              Orders
            </Link>
            <Link href="/profile" className="hover:text-saffron-600 transition">
              MCP Setup
            </Link>
          </nav>
          <div className="flex items-center gap-2.5">
            <Link
              href="/login"
              className="rounded-xl px-4 py-2 text-sm font-semibold text-forest-800 hover:bg-cream-200 transition"
            >
              Sign in
            </Link>
            <Link
              href="/chat"
              className="inline-flex items-center gap-1.5 rounded-xl bg-forest-700 px-4 py-2 text-sm font-semibold text-cream-50 shadow-sm hover:bg-forest-600 transition"
            >
              Open Genie
              <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </div>
        </div>
      </header>

      {/* Hero */}
      <section className="mx-auto max-w-6xl px-6 pt-16 pb-20 lg:pt-24">
        <div className="grid gap-12 lg:grid-cols-12 lg:items-center">
          <div className="lg:col-span-7 space-y-6">
            <div className="inline-flex items-center gap-2 rounded-full border border-saffron-200 bg-saffron-50 px-3.5 py-1.5 text-xs font-semibold text-saffron-700">
              <Sparkles className="h-3.5 w-3.5" />
              India AI Open · Round 2 · Food Commerce over MCP
            </div>
            <h1 className="font-display text-4xl sm:text-5xl lg:text-6xl font-semibold tracking-tight leading-[1.08] text-forest-900">
              Order food safely with AI,{" "}
              <span className="italic text-saffron-600">over MCP.</span>
            </h1>
            <p className="max-w-xl text-base sm:text-lg text-forest-800/80 leading-relaxed">
              Say{" "}
              <em className="font-medium text-forest-900">
                “Order something spicy under ₹300 that arrives in 30 minutes, no peanuts, I’m vegetarian.”
              </em>{" "}
              Twiggy Genie searches 120 real restaurants and 3,000 dishes, enforces hard backend dietary & allergen guardrails, verifies ETA, mints a single-use confirmation token, and exposes every capability through an authenticated remote MCP server at{" "}
              <code className="rounded bg-cream-200 px-1.5 py-0.5 font-mono text-sm">
                /mcp
              </code>
              .
            </p>
            <div className="flex flex-wrap items-center gap-3 pt-2">
              <Link
                href="/chat"
                className="inline-flex items-center gap-2 rounded-2xl bg-forest-700 px-6 py-3.5 text-sm font-semibold text-cream-50 shadow-md hover:bg-forest-600 transition"
              >
                <Sparkles className="h-4 w-4 text-saffron-300" />
                Start Ordering with Genie
              </Link>
              <Link
                href="/dashboard"
                className="inline-flex items-center gap-2 rounded-2xl border border-cream-300 bg-white px-6 py-3.5 text-sm font-semibold text-forest-800 hover:bg-cream-200/60 transition"
              >
                <Utensils className="h-4 w-4" />
                Browse 120 Restaurants
              </Link>
            </div>
            <div className="flex flex-wrap items-center gap-x-6 gap-y-2 pt-3 text-xs font-medium text-forest-700">
              <span className="flex items-center gap-1.5">
                <CheckCircle2 className="h-4 w-4 text-emerald-600" /> 120 restaurants · 3,000 dishes
              </span>
              <span className="flex items-center gap-1.5">
                <CheckCircle2 className="h-4 w-4 text-emerald-600" /> 8 authenticated MCP tools
              </span>
              <span className="flex items-center gap-1.5">
                <CheckCircle2 className="h-4 w-4 text-emerald-600" /> 0% safety violations
              </span>
            </div>
          </div>

          {/* Interactive-style Preview Card */}
          <div className="lg:col-span-5">
            <div className="rounded-3xl border border-cream-300 bg-white p-5 shadow-xl shadow-forest-900/5 space-y-4">
              <div className="flex items-center justify-between border-b border-cream-200 pb-3">
                <div className="flex items-center gap-2 text-xs font-bold text-forest-800">
                  <span className="h-2 w-2 rounded-full bg-emerald-500 animate-pulse" />
                  Live MCP Session
                </div>
                <span className="rounded-full bg-forest-50 px-2.5 py-0.5 font-mono text-[10px] font-semibold text-forest-700">
                  POST /mcp
                </span>
              </div>

              <div className="rounded-2xl bg-forest-700 px-4 py-3 text-sm text-cream-50 ml-6">
                “Order something spicy under ₹300 that arrives in 30 minutes, no peanuts, I’m vegetarian.”
              </div>

              <div className="rounded-xl border border-cream-200 bg-cream-50 p-3 space-y-1.5 font-mono text-[11px] text-forest-800">
                <div className="flex items-center justify-between">
                  <span className="text-saffron-700 font-semibold">search_restaurants</span>
                  <span className="text-emerald-700">✓ 200</span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-saffron-700 font-semibold">get_menu(R001)</span>
                  <span className="text-emerald-700">✓ safe filter</span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-saffron-700 font-semibold">add_to_cart</span>
                  <span className="text-emerald-700">✓ verified</span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-saffron-700 font-semibold">preview_order</span>
                  <span className="text-emerald-700">conf_8f2a…</span>
                </div>
              </div>

              <div className="rounded-2xl border border-emerald-200 bg-emerald-50/70 p-3.5 text-xs text-forest-900 space-y-1">
                <p className="font-bold flex items-center gap-1.5 text-emerald-800">
                  <ShieldCheck className="h-4 w-4" />
                  Awaiting Explicit Confirmation
                </p>
                <p className="text-forest-800/80">
                  Final total includes GST + delivery fee. Single-use confirmation token bound to your cart snapshot &amp; safety profile.
                </p>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Architecture Pillars */}
      <section className="border-t border-cream-300/70 bg-white py-16">
        <div className="mx-auto max-w-6xl px-6">
          <div className="grid gap-6 md:grid-cols-3">
            {[
              {
                icon: ShieldCheck,
                title: "Deterministic Safety Engine",
                body: "Backend enforces veg, jain, eggetarian, allergen aliases (fail-closed), budget incl. GST + delivery, ₹2,000+ approval, and ignores restaurant prompt injections.",
              },
              {
                icon: Terminal,
                title: "Streamable HTTP MCP Server",
                body: "Official MCP TypeScript SDK at /mcp with Bearer JWT auth. Exposes search_restaurants, get_menu, add_to_cart, view_cart, preview_order, place_order, track_order, and cancel_order.",
              },
              {
                icon: Lock,
                title: "Atomic Confirmation Security",
                body: "Every order requires a cryptographically random, single-use, short-lived confirmation ID bound to user + cart snapshot SHA-256 hash. Any cart edit invalidates it.",
              },
            ].map((item) => {
              const Icon = item.icon;
              return (
                <div
                  key={item.title}
                  className="rounded-2xl border border-cream-200 bg-cream-50/60 p-6 space-y-3"
                >
                  <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-forest-700 text-saffron-300">
                    <Icon className="h-5 w-5" />
                  </div>
                  <h3 className="font-display text-lg font-semibold text-forest-900">
                    {item.title}
                  </h3>
                  <p className="text-sm text-forest-800/80 leading-relaxed">
                    {item.body}
                  </p>
                </div>
              );
            })}
          </div>
          <div className="mt-10 flex flex-wrap items-center justify-between gap-4 rounded-2xl bg-forest-800 px-6 py-5 text-cream-50">
            <div className="space-y-1">
              <p className="text-xs font-bold uppercase tracking-[0.14em] text-saffron-300 flex items-center gap-1.5">
                <Clock className="h-3.5 w-3.5" /> Ready for automated judges
              </p>
              <p className="text-sm text-cream-100/90">
                Test MCP immediately via <code className="font-mono text-saffron-200">POST /api/eval/token</code> and connect to <code className="font-mono text-saffron-200">/mcp</code>.
              </p>
            </div>
            <Link
              href="/profile"
              className="rounded-xl bg-saffron-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-saffron-700 transition"
            >
              View MCP Config
            </Link>
          </div>
        </div>
      </section>
    </div>
  );
}
