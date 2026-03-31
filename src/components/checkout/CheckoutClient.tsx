// src/components/checkout/CheckoutClient.tsx
"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";

type InvoiceResponse = {
  ok?: boolean;
  invoiceId?: string;
  error?: string;
  message?: string;
};

export default function CheckoutClient() {
  const router = useRouter();

  const [amount, setAmount] = useState<number>(0);
  const [currency, setCurrency] = useState<string>("CHF");
  const [token, setToken] = useState<"USDT" | "USDC">("USDT");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    try {
      const raw = sessionStorage.getItem("cp_cart_amount");
      const cur = sessionStorage.getItem("cp_cart_currency");
      const parsed = raw ? Number(raw) : 0;
      if (Number.isFinite(parsed) && parsed > 0) setAmount(parsed);
      if (cur) setCurrency(cur);
    } catch {
      // ignore
    }
  }, []);

  const network = token === "USDT" ? "TRON" : "ETH";

  async function handleCreateInvoice() {
    if (!amount || amount <= 0) {
      setError("Cart amount is missing. Go back and add at least one product.");
      return;
    }

    setLoading(true);
    setError(null);

    try {
      const res = await fetch("/api/payments/create", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          amount,
          currency,
          asset: token,
          network,
          description: "checkout demo",
        }),
      });

      const data: InvoiceResponse = await res.json();

      if (!res.ok || !data?.invoiceId) {
        setError(data?.message ?? data?.error ?? "Failed to create invoice");
        return;
      }

      try {
        sessionStorage.removeItem("cp_cart_amount");
        sessionStorage.removeItem("cp_cart_currency");
      } catch {
        // ignore
      }

      router.push(`/open/pay/${encodeURIComponent(data.invoiceId)}`);
    } catch (err: unknown) {
      setError(
        err instanceof Error ? err.message : "Unexpected error while creating invoice."
      );
    } finally {
      setLoading(false);
    }
  }

  return (
    <main className="min-h-screen bg-slate-50">
      <div className="max-w-xl mx-auto px-4 py-10 lg:py-12">
        <header className="mb-8">
          <button
            type="button"
            onClick={() => router.push("/")}
            className="inline-flex items-center gap-1 text-xs text-slate-500 hover:text-slate-800 transition"
          >
            <span className="text-sm">←</span>
            <span>Back to store</span>
          </button>

          <h1 className="mt-3 text-2xl lg:text-3xl font-semibold tracking-tight text-slate-900">
            Checkout
          </h1>
          <p className="mt-1 text-sm text-slate-500 max-w-lg">
            Review your order and continue to Crypto Pay — a crypto-friendly
            payment flow handled by a regulated Swiss partner.
          </p>
        </header>

        <div className="space-y-6">
          <section className="rounded-2xl border border-slate-200 bg-white shadow-sm px-5 py-4 space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold text-slate-900">Order summary</h2>
              <span className="text-xs text-slate-500">Demo checkout</span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-sm text-slate-500">Total amount</span>
              <span className="text-lg font-semibold text-slate-900">
                {amount > 0 ? amount.toFixed(2) : "—"} {currency}
              </span>
            </div>
            <p className="text-xs text-slate-400">
              This is a demo environment. Taxes, shipping and discounts are not applied.
            </p>
          </section>

          <section className="rounded-2xl border border-slate-200 bg-white shadow-sm px-5 py-4 space-y-3">
            <div>
              <h2 className="text-sm font-semibold text-slate-900">Pay with stablecoin</h2>
              <p className="mt-1 text-xs text-slate-500">
                Choose your preferred stablecoin. The exact crypto amount and wallet
                address will be shown on the next page.
              </p>
            </div>

            <div className="flex items-center justify-between">
              <span className="text-xs text-slate-500">Stablecoin</span>
              <div className="inline-flex rounded-full bg-slate-100 p-1 text-[11px]">
                <button
                  type="button"
                  onClick={() => setToken("USDT")}
                  className={`px-3 py-1.5 rounded-full transition ${
                    token === "USDT" ? "bg-white shadow-sm text-slate-900" : "text-slate-500"
                  }`}
                >
                  USDT · TRON
                </button>
                <button
                  type="button"
                  onClick={() => setToken("USDC")}
                  className={`px-3 py-1.5 rounded-full transition ${
                    token === "USDC" ? "bg-white shadow-sm text-slate-900" : "text-slate-500"
                  }`}
                >
                  USDC · ETH
                </button>
              </div>
            </div>

            <p className="text-[11px] text-slate-400">
              {token === "USDT"
                ? "USDT on TRON network (TRC-20) — fast and low fees."
                : "USDC on Ethereum network (ERC-20)."}
            </p>
          </section>

          {error && (
            <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
              {error}
            </div>
          )}

          {amount <= 0 && !error && (
            <div className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-700">
              No items in cart. Go back and add products first.
            </div>
          )}

          <section className="flex flex-col gap-2">
            <button
              type="button"
              onClick={handleCreateInvoice}
              disabled={loading || amount <= 0}
              className="inline-flex items-center justify-center rounded-full bg-black text-white px-4 py-3 text-sm font-medium hover:bg-slate-900 disabled:opacity-60 disabled:cursor-not-allowed transition"
            >
              {loading ? "Creating invoice…" : "Continue to Crypto Pay →"}
            </button>
            <p className="text-[11px] text-center text-slate-400 leading-relaxed">
              By clicking continue, a demo invoice will be created and you will
              be redirected to a Crypto Pay payment page. No real payment will
              be processed in this demo.
            </p>
          </section>
        </div>
      </div>
    </main>
  );
}
