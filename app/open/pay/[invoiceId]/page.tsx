// app/open/pay/[invoiceId]/page.tsx
import { headers } from "next/headers";
import type { Metadata } from "next";
import { CryptoPayPaymentClient } from "@/components/cryptoPay/CryptoPayPaymentClient";
import type { InvoiceData } from "@/lib/invoiceStore";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type PageProps = {
  params: Promise<{ invoiceId?: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

type TxStatus = "pending" | "detected" | "confirmed";

type StatusApiOk = {
  ok: true;
  invoice: unknown;
};

function normalizeParam(v: string | string[] | undefined) {
  if (!v) return "";
  return Array.isArray(v) ? String(v[0] ?? "") : String(v);
}

function isStatusApiOk(x: unknown): x is StatusApiOk {
  if (!x || typeof x !== "object") return false;
  const o = x as { ok?: unknown; invoice?: unknown };
  return o.ok === true && o.invoice != null;
}

function normalizeTxStatus(v?: unknown): TxStatus {
  const s = String(v ?? "pending")
    .trim()
    .toLowerCase();
  if (s === "confirmed") return "confirmed";
  if (s === "detected") return "detected";
  return "pending";
}

function strOrUndef(v?: unknown): string | undefined {
  if (typeof v !== "string") return undefined;
  const s = v.trim();
  return s.length ? s : undefined;
}

function numOrUndef(v?: unknown): number | undefined {
  if (typeof v === "number" && Number.isFinite(v)) return v;
  if (typeof v === "string") {
    const n = Number(v.replace(",", "."));
    return Number.isFinite(n) ? n : undefined;
  }
  return undefined;
}

function asObject(v: unknown): Record<string, unknown> {
  return v && typeof v === "object" ? (v as Record<string, unknown>) : {};
}

async function fetchInvoiceSnapshot(
  invoiceId: string
): Promise<unknown | null> {
  if (!invoiceId) return null;

  const h = await headers();
  const host = h.get("x-forwarded-host") || h.get("host");
  const proto = h.get("x-forwarded-proto") || "http";

  // IMPORTANT: fallback should match local dev port
  const baseUrl = host ? `${proto}://${host}` : "http://localhost:3002";

  const url = `${baseUrl}/api/payments/status?invoiceId=${encodeURIComponent(
    invoiceId
  )}`;

  const res = await fetch(url, { cache: "no-store" });
  if (!res.ok) return null;

  const data = (await res.json().catch(() => null)) as unknown;
  if (!isStatusApiOk(data)) return null;

  console.log("📦 raw invoice from API:", data.invoice);

  return data.invoice ?? null;
}

export async function generateMetadata({
  params,
}: PageProps): Promise<Metadata> {
  const p = await params;
  const invoiceId = String(p?.invoiceId ?? "").trim();
  return { title: invoiceId ? `Crypto Pay • ${invoiceId}` : "Crypto Pay" };
}

function NotFoundUI({ invoiceId }: { invoiceId?: string }) {
  return (
    <main className="min-h-screen bg-slate-50">
      <div className="max-w-xl mx-auto px-4 py-10">
        <div className="rounded-2xl border border-rose-200 bg-rose-50 shadow-sm p-5">
          <div className="text-sm font-semibold text-rose-900">
            Invoice not found
          </div>
          <div className="mt-1 text-xs text-rose-800">
            The payment link is invalid or expired. Please go back to the store
            and create a new payment.
          </div>
          {invoiceId ? (
            <div className="mt-2 text-[11px] text-rose-700 font-mono break-all">
              invoiceId: {invoiceId}
            </div>
          ) : null}
        </div>
      </div>
    </main>
  );
}

export default async function PaymentPage({ params, searchParams }: PageProps) {
  const p = await params;
  const sp = await searchParams;

  const invoiceIdFromPath = String(p?.invoiceId ?? "").trim();
  const invoiceIdFromQuery = normalizeParam(sp.invoiceId).trim();
  const finalInvoiceId = invoiceIdFromPath || invoiceIdFromQuery;

  if (!finalInvoiceId) return <NotFoundUI />;

  const raw = await fetchInvoiceSnapshot(finalInvoiceId);
  if (!raw) return <NotFoundUI invoiceId={finalInvoiceId} />;

  const inv = asObject(raw);
  const pay = asObject(inv.pay);

  console.log("Raw invoice data:", inv);
  console.log("Pay payload:", pay);

  const initialInvoice: InvoiceData = {
    invoiceId: strOrUndef(inv.id) || finalInvoiceId,
    status: (strOrUndef(inv.status) ?? "waiting") as InvoiceData["status"],
    txStatus: normalizeTxStatus(inv.txStatus),

    paymentUrl: strOrUndef(inv.paymentUrl) || "",
    merchantId: strOrUndef(inv.merchantId) || "",

    createdAt: strOrUndef(inv.createdAt) || "",
    expiresAt: strOrUndef(inv.expiresAt) || "",

    fiatAmount: (() => {
      const n = numOrUndef(inv.fiatAmount);
      return typeof n === "number" ? n : 0;
    })(),
    fiatCurrency: strOrUndef(inv.fiatCurrency) || "CHF",

    cryptoAmount: (() => {
      const n = numOrUndef(pay.amount) ?? numOrUndef(inv.cryptoAmount);
      return typeof n === "number" ? n : 0;
    })(),
    cryptoCurrency:
      strOrUndef(inv.cryptoCurrency) ?? strOrUndef(pay.currency) ?? "USDT",

    network: strOrUndef(inv.network) ?? strOrUndef(pay.network) ?? "TRON",

    grossAmount: numOrUndef(inv.grossAmount) ?? 0,
    feeAmount: numOrUndef(inv.feeAmount) ?? 0,
    netAmount: numOrUndef(inv.netAmount) ?? 0,
    feeBps: numOrUndef(inv.feeBps) ?? 0,

    fxRate: numOrUndef(inv.fxRate) ?? 0,
    fxPair: strOrUndef(inv.fxPair) || "",

    txHash: strOrUndef(inv.txHash) || "",
    walletAddress:
      strOrUndef(pay.address) ?? strOrUndef(inv.walletAddress) ?? "",

    confirmations: numOrUndef(inv.confirmations) ?? 0,
    requiredConfirmations: numOrUndef(inv.requiredConfirmations) ?? 0,

    detectedAt: strOrUndef(inv.detectedAt) || "",
    confirmedAt: strOrUndef(inv.confirmedAt) || "",

    riskScore: numOrUndef(inv.riskScore) ?? 0,

    assetRiskScore: numOrUndef(inv.assetRiskScore) ?? 0,

    decisionReasonCode: strOrUndef(inv.decisionReasonCode) || "",
    decisionReasonText: strOrUndef(inv.decisionReasonText) || "",
    decidedAt: strOrUndef(inv.decidedAt) || "",
    decidedBy: strOrUndef(inv.decidedBy) || "",
  };

  return <CryptoPayPaymentClient initialInvoice={initialInvoice} />;
}
