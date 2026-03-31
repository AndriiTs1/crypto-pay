export type InvoiceBackendData = {
  id: string;
  walletAddress: string;
  cryptoAmount: number;
  fiatAmount: number;
  fiatCurrency: string;
  cryptoCurrency: "USDT" | "USDC";
  status: string;
  network: "TRON" | "ETH";
  expiresAt?: string;
};
