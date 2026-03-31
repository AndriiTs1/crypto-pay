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
  const now = new Date();
  const created = new Date(now.getTime() - 5 * 60 * 1000);
  return {
    id: invoiceId,
    status: "confirmed",
    txStatus: "confirmed",
    createdAt: created.toISOString(),
    expiresAt: new Date(created.getTime() + 30 * 60 * 1000).toISOString(),
    fiatAmount: 1399.0,
    fiatCurrency: "CHF",
    cryptoAmount: 1748.75,
    cryptoCurrency: "USDT",
    network: "TRON",
    walletAddress: "TGsaWkrCECZnaqtWPZFSUQzrHzKBhdFQxT",
    txHash: "8f3a2b1c4d5e6f7a8b9c0d1e2f3a4b5c6d7e8f9a0b1c2d3e4f5",
    confirmations: 1,
    requiredConfirmations: 1,
    detectedAt: new Date(now.getTime() - 2 * 60 * 1000).toISOString(),
    confirmedAt: new Date(now.getTime() - 1 * 60 * 1000).toISOString(),
    fxRate: 1.2493,
    fxPair: "USDT/CHF",
    grossAmount: 1748.75,
    feeAmount: 8.74,
    netAmount: 1740.01,
    feeBps: 50,
    feePayer: "merchant",
    amlStatus: "approved",
    riskScore: 12,
    decisionStatus: "approved",
    decisionReasonCode: "LOW_RISK",
    decisionReasonText: "Transaction passed all AML checks.",
    decidedAt: new Date(now.getTime() - 45 * 1000).toISOString(),
    decidedBy: "auto",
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
