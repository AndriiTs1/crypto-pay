// src/components/cryptoPay/CryptoPayPaymentClient.tsx
"use client";

import { useState } from "react";
import type { InvoiceData } from "@/lib/invoiceStore";

import { CryptoPayHeader } from "@/components/cryptoPay/CryptoPayHeader";
import { CryptoPayAmountCard } from "@/components/cryptoPay/CryptoPayAmountCard";
import { CryptoPayTimer } from "@/components/cryptoPay/CryptoPayTimer";
import { CryptoPayWalletSection } from "@/components/cryptoPay/CryptoPayWalletSection";
import { CryptoPayStatusWithPolling } from "@/components/cryptoPay/CryptoPayStatusWithPolling";

type Props = {
  initialInvoice: InvoiceData;
};

function readPay(
  inv: InvoiceData
): { address?: string | null; network?: string | null } | null {
  const maybe = inv as unknown as { pay?: unknown };
  const p = maybe.pay;
  if (!p || typeof p !== "object") return null;
  const obj = p as Record<string, unknown>;
  return {
    address: typeof obj.address === "string" ? obj.address : null,
    network: typeof obj.network === "string" ? obj.network : null,
  };
}

function CryptoPayPaymentClientInner({ initialInvoice }: Props) {
  const [invoice, setInvoice] = useState<InvoiceData>(() => initialInvoice);

  const invoiceId = (invoice.invoiceId ?? "").trim();
  const isExpired = invoice.status === "expired";
  const isRejected = invoice.status === "rejected";
  const isConfirmed = invoice.status === "confirmed";
  const isDead = isExpired || isRejected;

  const pay = readPay(invoice);
  const effectiveWalletAddress = (
    pay?.address ??
    invoice.walletAddress ??
    ""
  ).trim();
  const effectiveNetwork = (pay?.network ?? invoice.network ?? "").trim();
  const hasPaymentAddress = Boolean(effectiveWalletAddress);

  const handleInvoiceUpdate = (
    patch: InvoiceData | ((prev: InvoiceData) => InvoiceData)
  ) => {
    if (typeof patch === "function") {
      setInvoice((prev) => patch(prev));
      return;
    }
    setInvoice(patch);
  };

  if (!invoiceId) {
    return (
      <main className="min-h-screen bg-slate-50">
        <div className="mx-auto w-full max-w-xl px-4 py-8 sm:px-6">
          <section className="rounded-2xl border border-slate-200 bg-white shadow-sm p-5">
            <div className="text-sm font-semibold text-slate-900">
              Loading payment…
            </div>
            <div className="mt-1 text-xs text-slate-600">
              Preparing invoice details…
            </div>
            <div className="mt-2 text-[11px] text-slate-500">
              Keep this page open — it updates automatically.
            </div>
          </section>
        </div>
      </main>
    );
  }

  return (
    <main className="min-h-screen bg-slate-50">
      <div className="mx-auto w-full max-w-xl px-4 py-6 sm:px-6 sm:py-10">
        <div className="space-y-4">
          <CryptoPayHeader invoiceId={invoiceId} />

          <CryptoPayStatusWithPolling
            invoiceId={invoiceId}
            initialStatus={invoice.status}
            expiresAt={invoice.expiresAt ?? ""}
            onInvoiceUpdate={handleInvoiceUpdate}
          />

          {isDead && (
            <div className="rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800">
              <div className="font-semibold mb-0.5">Payment expired</div>
              <div>This payment request has expired.</div>
            </div>
          )}

          {isConfirmed && (
            <div className="rounded-2xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800">
              <div className="font-semibold mb-0.5">Payment confirmed</div>
              <div>Redirecting to the success page…</div>
            </div>
          )}

          <CryptoPayAmountCard
            fiatAmount={invoice.fiatAmount}
            fiatCurrency={invoice.fiatCurrency}
            cryptoAmount={invoice.cryptoAmount}
            cryptoCurrency={invoice.cryptoCurrency}
          />

          {!isConfirmed && !isDead && (
            <CryptoPayTimer expiresAt={invoice.expiresAt} />
          )}

          {!hasPaymentAddress ? (
            <section className="rounded-2xl border border-slate-200 bg-white shadow-sm p-5">
              <div className="text-sm font-semibold text-slate-900">
                Payment instructions
              </div>
              <div className="mt-1 text-xs text-slate-600">
                Waiting for payment details (wallet address / network)…
              </div>
              <div className="mt-2 text-[11px] text-slate-500">
                Keep this page open — it updates automatically.
              </div>
            </section>
          ) : (
            <CryptoPayWalletSection
              invoiceId={invoiceId}
              cryptoCurrency={invoice.cryptoCurrency}
              cryptoAmount={invoice.cryptoAmount}
              walletAddress={effectiveWalletAddress}
              network={effectiveNetwork}
            />
          )}
        </div>
      </div>
    </main>
  );
}

export function CryptoPayPaymentClient({ initialInvoice }: Props) {
  const key = (initialInvoice.invoiceId ?? "").trim() || "invoice";
  return (
    <CryptoPayPaymentClientInner key={key} initialInvoice={initialInvoice} />
  );
}
