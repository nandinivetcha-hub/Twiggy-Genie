"use client";

import React, { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Loader2, Sparkles } from "lucide-react";
import { BrandLogo } from "@/components/layout/brand";
import { Button } from "@/components/ui/button";
import { Card, Input } from "@/components/ui/card";

export default function LoginPage() {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    setLoading(true);
    try {
      const res = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, password }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data?.error?.message ?? "Login failed");
        return;
      }
      router.push("/chat");
      router.refresh();
    } catch {
      setError("Network error. Please try again.");
    } finally {
      setLoading(false);
    }
  };

  const fillDemo = () => {
    setEmail("demo@twiggygenie.in");
    setPassword("TwiggyDemo123!");
  };

  return (
    <div className="min-h-screen flex flex-col items-center justify-center bg-cream-100 px-4 py-12">
      <div className="mb-6">
        <Link href="/">
          <BrandLogo />
        </Link>
      </div>

      <Card className="w-full max-w-md p-7 space-y-6">
        <div className="space-y-1 text-center">
          <h1 className="font-display text-2xl font-semibold text-forest-900">
            Welcome back
          </h1>
          <p className="text-sm text-muted-foreground">
            Sign in to order with your saved dietary &amp; allergen guardrails.
          </p>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="space-y-1.5">
            <label className="text-xs font-semibold text-forest-800">Email</label>
            <Input
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="you@example.com"
            />
          </div>

          <div className="space-y-1.5">
            <label className="text-xs font-semibold text-forest-800">
              Password
            </label>
            <Input
              type="password"
              required
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="••••••••"
            />
          </div>

          {error && (
            <p className="rounded-xl bg-red-50 border border-red-200 px-3 py-2 text-xs text-red-700 font-medium">
              {error}
            </p>
          )}

          <Button type="submit" className="w-full" disabled={loading}>
            {loading ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" />
                Signing in...
              </>
            ) : (
              "Sign in"
            )}
          </Button>
        </form>

        <div className="rounded-xl border border-saffron-200 bg-saffron-50/70 p-3 flex items-center justify-between gap-2">
          <div className="text-[11px] text-forest-800">
            <p className="font-semibold flex items-center gap-1">
              <Sparkles className="h-3 w-3 text-saffron-600" />
              Try Demo Account
            </p>
            <p className="text-muted-foreground font-mono text-[10px]">
              demo@twiggygenie.in · Veg · No peanut
            </p>
          </div>
          <Button type="button" variant="accent" size="sm" onClick={fillDemo}>
            Auto-fill
          </Button>
        </div>

        <p className="text-center text-xs text-muted-foreground">
          New to Twiggy Genie?{" "}
          <Link
            href="/signup"
            className="font-semibold text-forest-800 hover:text-saffron-600 underline underline-offset-2"
          >
            Create an account
          </Link>
        </p>
      </Card>
    </div>
  );
}
