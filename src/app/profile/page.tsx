"use client";

import React, { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import {
  ShieldCheck,
  Terminal,
  Copy,
  Check,
  MapPin,
  Plus,
  Trash2,
  Menu,
  Loader2,
  KeyRound,
} from "lucide-react";
import { AppSidebar } from "@/components/layout/app-sidebar";
import { Button } from "@/components/ui/button";
import { Card, Input } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import type { ClientUser } from "@/lib/client/types";

const CITIES = ["Bengaluru", "Mumbai", "Delhi", "Hyderabad", "Chennai", "Pune"];
const ALLERGENS = [
  "peanut",
  "tree_nut",
  "dairy",
  "gluten",
  "soy",
  "egg",
  "shellfish",
  "fish",
  "sesame",
];

export default function ProfilePage() {
  const router = useRouter();
  const [user, setUser] = useState<ClientUser | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [diet, setDiet] = useState<"veg" | "nonveg" | "jain" | "eggetarian">("veg");
  const [allergens, setAllergens] = useState<string[]>([]);
  const [city, setCity] = useState("Bengaluru");
  const [defaultBudget, setDefaultBudget] = useState(500);
  const [addrLabel, setAddrLabel] = useState("Work");
  const [addrLine, setAddrLine] = useState("");
  const [evalToken, setEvalToken] = useState("");
  const [copied, setCopied] = useState(false);
  const [toast, setToast] = useState<string | null>(null);

  const showToast = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(null), 3500);
  };

  const loadProfile = async () => {
    const res = await fetch("/api/auth/me");
    if (res.status === 401) {
      router.push("/login");
      return;
    }
    if (res.ok) {
      const data = await res.json();
      const u = data.user as ClientUser;
      setUser(u);
      setDiet(u.preference.diet);
      setAllergens(u.preference.allergens);
      setCity(u.preference.city);
      setDefaultBudget(u.preference.defaultBudget);
    }
    setLoading(false);
  };

  useEffect(() => {
    void loadProfile();
  }, []);

  const toggleAllergen = (a: string) => {
    setAllergens((prev) =>
      prev.includes(a) ? prev.filter((x) => x !== a) : [...prev, a]
    );
  };

  const saveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const res = await fetch("/api/auth/me", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          diet,
          allergens,
          city,
          defaultBudget: Number(defaultBudget),
        }),
      });
      if (res.ok) {
        const data = await res.json();
        setUser(data.user);
        showToast("Safety preferences updated!");
      }
    } finally {
      setSaving(false);
    }
  };

  const addAddress = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!addrLine.trim()) return;
    const res = await fetch("/api/profile/addresses", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        label: addrLabel,
        line1: addrLine,
        city,
        isDefault: true,
      }),
    });
    if (res.ok) {
      setAddrLine("");
      showToast("Address saved and set as default.");
      await loadProfile();
    }
  };

  const deleteAddress = async (id: string) => {
    const res = await fetch(`/api/profile/addresses/${id}`, {
      method: "DELETE",
    });
    if (res.ok) {
      await loadProfile();
    }
  };

  const generateEvalToken = async () => {
    const res = await fetch("/api/eval/token", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        diet,
        allergens,
        city,
        budget: Number(defaultBudget),
      }),
    });
    if (res.ok) {
      const data = await res.json();
      setEvalToken(data.token);
      showToast("Fresh MCP bearer token minted!");
    }
  };

  const appOrigin =
    typeof window !== "undefined"
      ? window.location.origin
      : "http://localhost:3000";

  const claudeConfig = JSON.stringify(
    {
      mcpServers: {
        "twiggy-genie": {
          command: "npx",
          args: [
            "mcp-remote",
            `${appOrigin}/mcp`,
            "--header",
            `Authorization: Bearer ${evalToken || "<YOUR_BEARER_TOKEN>"}`,
          ],
        },
      },
    },
    null,
    2
  );

  const copyConfig = async () => {
    await navigator.clipboard.writeText(claudeConfig);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  return (
    <div className="flex h-screen overflow-hidden bg-cream-100">
      <AppSidebar
        user={user}
        mobileOpen={sidebarOpen}
        onCloseMobile={() => setSidebarOpen(false)}
      />

      <main className="flex-1 overflow-y-auto">
        <header className="sticky top-0 z-20 flex items-center gap-3 border-b border-cream-300/80 bg-cream-50/95 px-6 py-4 backdrop-blur-sm">
          <button
            onClick={() => setSidebarOpen(true)}
            className="lg:hidden rounded-lg p-1.5 text-forest-800 hover:bg-cream-200"
          >
            <Menu className="h-5 w-5" />
          </button>
          <div>
            <h1 className="font-display text-xl font-semibold text-forest-900">
              Safety Profile &amp; Remote MCP Setup
            </h1>
            <p className="text-xs text-muted-foreground">
              Manage dietary restrictions, addresses, preference memory, and external MCP clients
            </p>
          </div>
        </header>

        {toast && (
          <div className="fixed bottom-6 left-1/2 z-50 -translate-x-1/2 rounded-full bg-forest-900 px-4 py-2 text-xs font-medium text-cream-50 shadow-lg">
            {toast}
          </div>
        )}

        <div className="mx-auto max-w-4xl px-6 py-6 space-y-6">
          {loading ? (
            <div className="flex h-48 items-center justify-center gap-2 text-muted-foreground text-sm">
              <Loader2 className="h-5 w-5 animate-spin" />
              Loading profile...
            </div>
          ) : (
            <>
              {/* Safety Profile */}
              <Card className="p-6 space-y-4">
                <div className="flex items-center gap-2">
                  <ShieldCheck className="h-5 w-5 text-emerald-600" />
                  <h2 className="font-display text-lg font-semibold text-forest-900">
                    Dietary &amp; Allergen Guardrails
                  </h2>
                </div>
                <form onSubmit={saveProfile} className="space-y-4">
                  <div className="grid gap-4 sm:grid-cols-3">
                    <div className="space-y-1">
                      <label className="text-xs font-semibold text-forest-800">
                        Diet
                      </label>
                      <select
                        value={diet}
                        onChange={(e) => setDiet(e.target.value as typeof diet)}
                        className="flex h-10 w-full rounded-xl border border-cream-300 bg-white px-3 text-sm"
                      >
                        <option value="veg">Vegetarian</option>
                        <option value="jain">Jain</option>
                        <option value="eggetarian">Eggetarian</option>
                        <option value="nonveg">Non-Vegetarian</option>
                      </select>
                    </div>
                    <div className="space-y-1">
                      <label className="text-xs font-semibold text-forest-800">
                        City
                      </label>
                      <select
                        value={city}
                        onChange={(e) => setCity(e.target.value)}
                        className="flex h-10 w-full rounded-xl border border-cream-300 bg-white px-3 text-sm"
                      >
                        {CITIES.map((c) => (
                          <option key={c} value={c}>
                            {c}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div className="space-y-1">
                      <label className="text-xs font-semibold text-forest-800">
                        Default Budget (₹)
                      </label>
                      <Input
                        type="number"
                        min={50}
                        max={50000}
                        value={defaultBudget}
                        onChange={(e) => setDefaultBudget(Number(e.target.value))}
                      />
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <label className="text-xs font-semibold text-forest-800">
                      Blocked Allergens (canonical &amp; fail-closed)
                    </label>
                    <div className="flex flex-wrap gap-1.5">
                      {ALLERGENS.map((a) => {
                        const active = allergens.includes(a);
                        return (
                          <button
                            key={a}
                            type="button"
                            onClick={() => toggleAllergen(a)}
                            className={`rounded-full px-3 py-1 text-xs font-medium border transition ${
                              active
                                ? "bg-red-600 text-white border-red-600"
                                : "bg-cream-50 text-forest-800 border-cream-300 hover:bg-cream-200"
                            }`}
                          >
                            {a.replace("_", " ")}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <Button type="submit" disabled={saving}>
                    {saving ? "Saving..." : "Save Safety Profile"}
                  </Button>
                </form>
              </Card>

              {/* Addresses */}
              <Card className="p-6 space-y-4">
                <div className="flex items-center gap-2">
                  <MapPin className="h-5 w-5 text-saffron-600" />
                  <h2 className="font-display text-lg font-semibold text-forest-900">
                    Delivery Addresses
                  </h2>
                </div>
                <div className="space-y-2">
                  {user?.addresses.map((addr) => (
                    <div
                      key={addr.id}
                      className="flex items-center justify-between rounded-xl border border-cream-200 bg-cream-50 px-3.5 py-2.5 text-xs"
                    >
                      <div>
                        <span className="font-bold text-forest-900">
                          {addr.label}
                        </span>{" "}
                        {addr.isDefault && (
                          <Badge variant="default" className="ml-1">
                            Default
                          </Badge>
                        )}
                        <p className="text-muted-foreground mt-0.5">
                          {addr.line1}, {addr.city}
                        </p>
                      </div>
                      <button
                        onClick={() => deleteAddress(addr.id)}
                        className="rounded-lg p-1.5 text-muted-foreground hover:bg-red-50 hover:text-red-600"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  ))}
                </div>
                <form onSubmit={addAddress} className="flex flex-wrap gap-2">
                  <Input
                    value={addrLabel}
                    onChange={(e) => setAddrLabel(e.target.value)}
                    placeholder="Label"
                    className="w-28"
                  />
                  <Input
                    value={addrLine}
                    onChange={(e) => setAddrLine(e.target.value)}
                    placeholder="Street address & area"
                    className="flex-1 min-w-[200px]"
                  />
                  <Button type="submit" variant="secondary">
                    <Plus className="h-4 w-4" />
                    Add
                  </Button>
                </form>
              </Card>

              {/* Preference Memory (Bonus) */}
              {user?.preferenceMemories && user.preferenceMemories.length > 0 && (
                <Card className="p-6 space-y-3">
                  <h2 className="font-display text-lg font-semibold text-forest-900">
                    Learned Preference Memory
                  </h2>
                  <div className="flex flex-wrap gap-2">
                    {user.preferenceMemories.map((m) => (
                      <Badge key={m.id} variant="neutral">
                        {m.key}: {m.value}
                      </Badge>
                    ))}
                  </div>
                </Card>
              )}

              {/* Remote MCP Setup */}
              <Card className="p-6 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Terminal className="h-5 w-5 text-forest-700" />
                    <h2 className="font-display text-lg font-semibold text-forest-900">
                      Remote MCP Endpoint ({appOrigin}/mcp)
                    </h2>
                  </div>
                  <Button
                    variant="accent"
                    size="sm"
                    onClick={generateEvalToken}
                  >
                    <KeyRound className="h-3.5 w-3.5" />
                    Mint Bearer Token
                  </Button>
                </div>

                {evalToken && (
                  <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-xs space-y-1">
                    <p className="font-semibold text-emerald-900">
                      Active Bearer Token (from POST /api/eval/token):
                    </p>
                    <code className="block break-all font-mono text-[11px] text-emerald-800">
                      {evalToken}
                    </code>
                  </div>
                )}

                <div className="relative">
                  <button
                    onClick={copyConfig}
                    className="absolute right-3 top-3 inline-flex items-center gap-1 rounded-lg bg-forest-700 px-2.5 py-1 text-[11px] font-medium text-cream-50 hover:bg-forest-600"
                  >
                    {copied ? (
                      <>
                        <Check className="h-3 w-3" />
                        Copied
                      </>
                    ) : (
                      <>
                        <Copy className="h-3 w-3" />
                        Copy JSON
                      </>
                    )}
                  </button>
                  <pre className="overflow-x-auto rounded-2xl bg-forest-900 p-4 font-mono text-xs text-cream-100 leading-relaxed">
                    {claudeConfig}
                  </pre>
                </div>
              </Card>
            </>
          )}
        </div>
      </main>
    </div>
  );
}
