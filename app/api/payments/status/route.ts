// app/api/payments/status/route.ts
import { NextResponse } from "next/server";
import { getPspEnv } from "@/lib/pspEnv";

export const revalidate = 0;
export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const BUILD_STAMP = "status-route-v3-2026-03-31__UNWRAP_DATA";

type ErrResponse = {
  ok: false;
  buildStamp?: string;
  error: "bad_request" | "config" | "psp_core_error" | "network_error";
  message?: string;
  details?: string;
  pspApiUrl?: string;
  backendStatus?: string;
};

type StatusOkResponse = {
  ok: true;
  buildStamp?: string;
  invoice: unknown;
};

function sliceDetails(v: unknown): string | undefined {
  if (v === null || v === undefined) return undefined;
  const s = typeof v === "string" ? v : JSON.stringify(v);
  return s ? s.slice(0, 2000) : undefined;
}

function getDemoInvoice(invoiceId: string) {
  // demo_{fiatAmount}_{cryptoAmount}_{cryptoCurrency}_{network}_{timestamp}
  const parts = invoiceId.split("_");
  const fiatAmount = parseFloat(parts[1]) || 1399;
  const cryptoAmount = parseFloat(parts[2]) || 1748.75;
  const cryptoCurrency = parts[3] || "USDT";
  const network = parts[4] || "TRON";
  const createdTs = parseInt(parts[5]) || Date.now() - 60_000;

  const CONFIRM_AFTER_MS = 15_000;
  const ageMs = Date.now() - createdTs;
  const isConfirmed = ageMs > CONFIRM_AFTER_MS;

  const created = new Date(createdTs);
  const detectedAt = isConfirmed
    ? new Date(createdTs + CONFIRM_AFTER_MS - 3000).toISOString()
    : null;
  const confirmedAt = isConfirmed
    ? new Date(createdTs + CONFIRM_AFTER_MS).toISOString()
    : null;

  return {
    id: invoiceId,
    status: isConfirmed ? "confirmed" : "waiting",
    txStatus: isConfirmed ? "confirmed" : "pending",
    createdAt: created.toISOString(),
    expiresAt: new Date(createdTs + 30 * 60 * 1000).toISOString(),
    fiatAmount,
    fiatCurrency: "CHF",
    cryptoAmount,
    cryptoCurrency,
    network,
    walletAddress: "TGsaWkrCECZnaqtWPZFSUQzrHzKBhdFQxT",
    txHash: isConfirmed
      ? "8f3a2b1c4d5e6f7a8b9c0d1e2f3a4b5c6d7e8f9a0b1c2d3e4f5"
      : null,
    confirmations: isConfirmed ? 1 : 0,
    requiredConfirmations: 1,
    detectedAt,
    confirmedAt,
    fxRate: 1.2493,
    fxPair: `${cryptoCurrency}/CHF`,
    grossAmount: cryptoAmount,
    feeAmount: parseFloat((cryptoAmount * 0.005).toFixed(2)),
    netAmount: parseFloat((cryptoAmount * 0.995).toFixed(2)),
    feeBps: 50,
    feePayer: "merchant",
    amlStatus: isConfirmed ? "approved" : null,
    riskScore: isConfirmed ? 12 : null,
    decisionStatus: isConfirmed ? "approved" : null,
    decisionReasonCode: isConfirmed ? "LOW_RISK" : null,
    decisionReasonText: isConfirmed
      ? "Transaction passed all AML checks."
      : null,
    decidedAt: isConfirmed
      ? new Date(createdTs + CONFIRM_AFTER_MS + 5000).toISOString()
      : null,
    decidedBy: isConfirmed ? "auto" : null,
    merchantId: "demo_merchant",
  };
}

export async function GET(req: Request) {
  const { searchParams } = new URL(req.url);
  const invoiceId = (searchParams.get("invoiceId") ?? "").trim();

  if (!invoiceId) {
    return NextResponse.json<ErrResponse>(
      {
        ok: false,
        buildStamp: BUILD_STAMP,
        error: "bad_request",
        message: "Missing invoiceId",
      },
      { status: 400 }
    );
  }

  // ── DEMO MODE ──
  if (invoiceId.startsWith("demo_")) {
    return NextResponse.json<StatusOkResponse>(
      { ok: true, buildStamp: BUILD_STAMP, invoice: getDemoInvoice(invoiceId) },
      { status: 200 }
    );
  }
  // ── END DEMO MODE ──

  let env: ReturnType<typeof getPspEnv>;
  try {
    env = getPspEnv();
  } catch (e) {
    return NextResponse.json<ErrResponse>(
      {
        ok: false,
        buildStamp: BUILD_STAMP,
        error: "config",
        message: "Missing PSP env vars",
        details: e instanceof Error ? e.message : String(e),
      },
      { status: 500 }
    );
  }

  const url = `${env.apiUrl}/invoices/${encodeURIComponent(invoiceId)}`;

  try {
    const r = await fetch(url, {
      method: "GET",
      cache: "no-store",
      headers: {
        Accept: "application/json",
        "x-merchant-id": env.merchantId,
        "x-api-key": env.apiKey,
      },
    });

    const contentType = r.headers.get("content-type") ?? "";
    const rawText = await r.text();

    let payload: unknown = rawText;
    if (contentType.includes("application/json")) {
      try {
        payload = JSON.parse(rawText);
      } catch {
        payload = rawText;
      }
    }

    if (!r.ok) {
      return NextResponse.json<ErrResponse>(
        {
          ok: false,
          buildStamp: BUILD_STAMP,
          error: "psp_core_error",
          message: `PSP-Core responded with ${r.status}`,
          backendStatus: `HTTP ${r.status}`,
          details: sliceDetails(payload),
          pspApiUrl: env.apiUrl,
        },
        { status: r.status }
      );
    }

    // ✅ Разворачиваем обёртку { success: true, data: {...} }
    let invoiceOut: unknown = payload;

    if (payload && typeof payload === "object" && !Array.isArray(payload)) {
      const root = payload as Record<string, unknown>;

      // PSP возвращает { success: true, data: { ...invoice } }
      if (
        root.data &&
        typeof root.data === "object" &&
        !Array.isArray(root.data)
      ) {
        invoiceOut = root.data;
      } else if (root.invoice && typeof root.invoice === "object") {
        invoiceOut = root.invoice;
      } else {
        invoiceOut = root;
      }
    }

    // Проверяем expiry
    if (invoiceOut && typeof invoiceOut === "object") {
      const inv = invoiceOut as Record<string, unknown>;
      if (inv.status === "waiting" && typeof inv.expiresAt === "string") {
        const expMs = Date.parse(inv.expiresAt);
        if (Number.isFinite(expMs) && Date.now() > expMs) {
          invoiceOut = { ...inv, status: "expired" };
        }
      }
    }

    const out = NextResponse.json<StatusOkResponse>(
      { ok: true, buildStamp: BUILD_STAMP, invoice: invoiceOut },
      { status: 200 }
    );
    out.headers.set("Cache-Control", "no-store, max-age=0");
    return out;
  } catch (e: unknown) {
    const details =
      e instanceof Error
        ? `${e.name}: ${e.message}`.slice(0, 300)
        : String(e ?? "Unknown error").slice(0, 300);
    return NextResponse.json<ErrResponse>(
      {
        ok: false,
        buildStamp: BUILD_STAMP,
        error: "network_error",
        message: "Failed to reach PSP-Core",
        details,
        pspApiUrl: env.apiUrl,
      },
      { status: 502 }
    );
  }
}
