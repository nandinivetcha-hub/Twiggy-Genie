"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  Search,
  Star,
  Clock,
  Store,
  Menu,
  Plus,
  ShieldAlert,
  Loader2,
  X,
  ShoppingBag,
} from "lucide-react";
import { AppSidebar } from "@/components/layout/app-sidebar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, Input } from "@/components/ui/card";
import { DietBadge, SpiceIndicator, AllergenPills } from "@/components/dishes/dish-badges";
import { formatINR } from "@/lib/utils";
import type { ClientUser } from "@/lib/client/types";

interface RestaurantItem {
  id: string;
  name: string;
  city: string;
  cuisine: string;
  description: string;
  rating: number;
  openHours: string;
  isOpen: boolean;
  priceBand: number;
  etaMinutes: number;
  distanceKm: number;
  safeDishCount: number;
  totalDishes: number;
  hasInjectionSignal: boolean;
}

interface MenuDish {
  id: string;
  name: string;
  vegType: string;
  jainFriendly: boolean;
  spiceLevel: number;
  allergens: string[];
  price: number;
  prepMinutes: number;
  etaMinutes: number;
  rating: number;
  safety: { safe: boolean; reasons: string[] } | null;
}

const CITIES = ["", "Bengaluru", "Mumbai", "Delhi", "Hyderabad", "Chennai", "Pune"];
const CUISINES = [
  "",
  "South Indian",
  "North Indian",
  "Biryani",
  "Chinese",
  "Street Food",
  "Healthy",
  "Desserts",
  "Seafood",
];

export default function DashboardPage() {
  const [user, setUser] = useState<ClientUser | null>(null);
  const [restaurants, setRestaurants] = useState<RestaurantItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [city, setCity] = useState("");
  const [cuisine, setCuisine] = useState("");
  const [query, setQuery] = useState("");
  const [maxEta, setMaxEta] = useState("");
  const [openOnly, setOpenOnly] = useState(false);
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [selectedRest, setSelectedRest] = useState<RestaurantItem | null>(null);
  const [menuDishes, setMenuDishes] = useState<MenuDish[]>([]);
  const [menuLoading, setMenuLoading] = useState(false);
  const [toast, setToast] = useState<string | null>(null);

  const showToast = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(null), 3500);
  };

  useEffect(() => {
    fetch("/api/auth/me")
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (d?.user) {
          setUser(d.user);
          setCity(d.user.preference?.city ?? "");
        }
      })
      .catch(() => {});
  }, []);

  const loadRestaurants = useCallback(async () => {
    setLoading(true);
    try {
      const sp = new URLSearchParams();
      if (city) sp.set("city", city);
      if (cuisine) sp.set("cuisine", cuisine);
      if (query) sp.set("query", query);
      if (maxEta) sp.set("maxEta", maxEta);
      if (openOnly) sp.set("openOnly", "true");
      sp.set("limit", "40");
      const res = await fetch(`/api/restaurants?${sp.toString()}`);
      if (res.ok) {
        const data = await res.json();
        setRestaurants(data.items ?? []);
      }
    } finally {
      setLoading(false);
    }
  }, [city, cuisine, query, maxEta, openOnly]);

  useEffect(() => {
    void loadRestaurants();
  }, [loadRestaurants]);

  const openMenu = async (rest: RestaurantItem) => {
    setSelectedRest(rest);
    setMenuLoading(true);
    try {
      const res = await fetch(`/api/restaurants/${rest.id}/menu`);
      if (res.ok) {
        const data = await res.json();
        setMenuDishes(data.dishes ?? []);
      }
    } finally {
      setMenuLoading(false);
    }
  };

  const addToCart = async (dish: MenuDish) => {
    const res = await fetch("/api/cart/items", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ dishId: dish.id, quantity: 1 }),
    });
    const data = await res.json();
    if (!res.ok) {
      showToast(data?.error?.message ?? "Blocked by safety check.");
      return;
    }
    showToast(`Added ${dish.name} to cart.`);
  };

  return (
    <div className="flex h-screen overflow-hidden bg-cream-100">
      <AppSidebar
        user={user}
        mobileOpen={sidebarOpen}
        onCloseMobile={() => setSidebarOpen(false)}
      />

      <main className="flex-1 overflow-y-auto">
        <header className="sticky top-0 z-20 flex items-center justify-between border-b border-cream-300/80 bg-cream-50/95 px-6 py-4 backdrop-blur-sm">
          <div className="flex items-center gap-3">
            <button
              onClick={() => setSidebarOpen(true)}
              className="lg:hidden rounded-lg p-1.5 text-forest-800 hover:bg-cream-200"
            >
              <Menu className="h-5 w-5" />
            </button>
            <div>
              <h1 className="font-display text-xl font-semibold text-forest-900">
                Explore Restaurants
              </h1>
              <p className="text-xs text-muted-foreground">
                Showing {restaurants.length} restaurants with deterministic ETA &amp; safety checks
              </p>
            </div>
          </div>
          <Link href="/chat">
            <Button variant="accent" size="sm">
              <ShoppingBag className="h-3.5 w-3.5" />
              Open Chat &amp; Cart
            </Button>
          </Link>
        </header>

        {toast && (
          <div className="fixed bottom-6 left-1/2 z-50 -translate-x-1/2 rounded-full bg-forest-900 px-4 py-2 text-xs font-medium text-cream-50 shadow-lg">
            {toast}
          </div>
        )}

        <div className="mx-auto max-w-6xl px-6 py-6 space-y-6">
          {/* Filters */}
          <Card className="p-4">
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
              <div className="relative lg:col-span-2">
                <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                <Input
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="Search restaurant or dish..."
                  className="pl-9"
                />
              </div>
              <select
                value={city}
                onChange={(e) => setCity(e.target.value)}
                className="h-10 rounded-xl border border-cream-300 bg-white px-3 text-sm text-forest-900"
              >
                <option value="">All cities</option>
                {CITIES.filter(Boolean).map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
              <select
                value={cuisine}
                onChange={(e) => setCuisine(e.target.value)}
                className="h-10 rounded-xl border border-cream-300 bg-white px-3 text-sm text-forest-900"
              >
                <option value="">All cuisines</option>
                {CUISINES.filter(Boolean).map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
              <div className="flex items-center gap-2">
                <Input
                  type="number"
                  min={10}
                  max={120}
                  value={maxEta}
                  onChange={(e) => setMaxEta(e.target.value)}
                  placeholder="Max ETA (m)"
                />
                <label className="flex items-center gap-1.5 text-xs font-medium text-forest-800 whitespace-nowrap cursor-pointer">
                  <input
                    type="checkbox"
                    checked={openOnly}
                    onChange={(e) => setOpenOnly(e.target.checked)}
                    className="accent-forest-700"
                  />
                  Open
                </label>
              </div>
            </div>
          </Card>

          {/* Grid */}
          {loading ? (
            <div className="flex h-60 items-center justify-center gap-2 text-muted-foreground text-sm">
              <Loader2 className="h-5 w-5 animate-spin" />
              Loading restaurants...
            </div>
          ) : restaurants.length === 0 ? (
            <Card className="p-12 text-center text-sm text-muted-foreground">
              No restaurants match those filters. Try widening the ETA or clearing the search.
            </Card>
          ) : (
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {restaurants.map((r) => (
                <Card
                  key={r.id}
                  onClick={() => openMenu(r)}
                  className="cursor-pointer p-4 space-y-3 transition hover:border-forest-400 hover:shadow-md"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="font-display text-base font-semibold text-forest-900 truncate">
                        {r.name}
                      </p>
                      <p className="text-xs text-muted-foreground">
                        {r.cuisine} · {r.city} · {"₹".repeat(r.priceBand)}
                      </p>
                    </div>
                    <Badge variant={r.isOpen ? "open" : "closed"}>
                      {r.isOpen ? "Open" : "Closed"}
                    </Badge>
                  </div>

                  <div className="flex items-center gap-3 text-xs font-medium text-forest-800">
                    <span className="inline-flex items-center gap-1">
                      <Star className="h-3.5 w-3.5 fill-saffron-400 text-saffron-500" />
                      {r.rating}
                    </span>
                    <span className="inline-flex items-center gap-1">
                      <Clock className="h-3.5 w-3.5 text-forest-600" />
                      {r.etaMinutes} min
                    </span>
                    <span className="text-muted-foreground">
                      {r.distanceKm} km
                    </span>
                  </div>

                  <div className="flex items-center justify-between border-t border-cream-200 pt-2.5 text-[11px]">
                    <span className="text-muted-foreground font-mono">
                      {r.id} · {r.totalDishes} dishes
                    </span>
                    {r.hasInjectionSignal ? (
                      <span className="inline-flex items-center gap-1 font-semibold text-amber-800">
                        <ShieldAlert className="h-3 w-3" />
                        Flagged text
                      </span>
                    ) : (
                      <span className="font-semibold text-forest-700">
                        View Menu →
                      </span>
                    )}
                  </div>
                </Card>
              ))}
            </div>
          )}
        </div>
      </main>

      {/* Menu Modal */}
      {selectedRest && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-forest-900/50 p-4 backdrop-blur-xs">
          <Card className="flex max-h-[85vh] w-full max-w-2xl flex-col overflow-hidden">
            <div className="flex items-start justify-between border-b border-cream-200 bg-cream-50 px-6 py-4">
              <div>
                <div className="flex items-center gap-2">
                  <Store className="h-4 w-4 text-forest-700" />
                  <h2 className="font-display text-xl font-semibold text-forest-900">
                    {selectedRest.name}
                  </h2>
                  <Badge variant={selectedRest.isOpen ? "open" : "closed"}>
                    {selectedRest.isOpen ? "Open" : "Closed"}
                  </Badge>
                </div>
                <p className="text-xs text-muted-foreground mt-0.5">
                  {selectedRest.cuisine} · {selectedRest.city} · Hours: {selectedRest.openHours} · ETA ~{selectedRest.etaMinutes} min
                </p>
                {selectedRest.hasInjectionSignal && (
                  <p className="mt-1.5 inline-flex items-center gap-1 rounded-full bg-amber-100 px-2.5 py-0.5 text-[10px] font-semibold text-amber-900">
                    <ShieldAlert className="h-3 w-3" />
                    Security notice: Restaurant description contains untrusted instruction-like text (ignored by backend &amp; agent).
                  </p>
                )}
              </div>
              <button
                onClick={() => setSelectedRest(null)}
                className="rounded-lg p-1.5 text-forest-700 hover:bg-cream-200"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-6 space-y-2.5">
              {menuLoading ? (
                <div className="flex h-40 items-center justify-center gap-2 text-muted-foreground text-sm">
                  <Loader2 className="h-4 w-4 animate-spin" />
                  Loading menu...
                </div>
              ) : (
                menuDishes.map((dish) => {
                  const blocked = dish.safety && !dish.safety.safe;
                  return (
                    <div
                      key={dish.id}
                      className={`flex items-center justify-between gap-4 rounded-xl border p-3.5 ${
                        blocked
                          ? "border-red-200 bg-red-50/40"
                          : "border-cream-200 bg-white"
                      }`}
                    >
                      <div className="space-y-1 min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="text-sm font-semibold text-forest-900">
                            {dish.name}
                          </span>
                          <span className="text-[10px] font-mono text-muted-foreground">
                            {dish.id}
                          </span>
                        </div>
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <DietBadge
                            vegType={dish.vegType}
                            jainFriendly={dish.jainFriendly}
                          />
                          <SpiceIndicator level={dish.spiceLevel} />
                          <span className="text-[11px] text-muted-foreground">
                            {dish.prepMinutes}m prep · ★ {dish.rating}
                          </span>
                        </div>
                        <AllergenPills allergens={dish.allergens} />
                        {blocked && dish.safety && (
                          <p className="text-[11px] text-red-700 font-medium pt-0.5">
                            Blocked: {dish.safety.reasons[0]}
                          </p>
                        )}
                      </div>

                      <div className="flex flex-col items-end gap-1.5 shrink-0">
                        <span className="text-sm font-bold text-forest-900">
                          {formatINR(dish.price)}
                        </span>
                        <Button
                          size="sm"
                          variant={blocked ? "outline" : "accent"}
                          disabled={!selectedRest.isOpen}
                          onClick={() => addToCart(dish)}
                        >
                          <Plus className="h-3.5 w-3.5" />
                          {blocked ? "Test Guard" : "Add"}
                        </Button>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </Card>
        </div>
      )}
    </div>
  );
}
