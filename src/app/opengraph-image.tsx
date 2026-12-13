import { ImageResponse } from "next/og";
import { APP_NAME } from "@/lib/brand";

// Link preview card. Static on purpose: it states the idea, not a live number.
export const alt = `${APP_NAME}: how much of your Solana wallet could you actually sell?`;
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

export default function OpengraphImage() {
  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          justifyContent: "space-between",
          background: "#0b0d10",
          color: "#f4f5f6",
          padding: 72,
        }}
      >
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
          <div style={{ display: "flex", fontSize: 34, fontWeight: 600, color: "#6ee7b7" }}>{APP_NAME}</div>
          <div style={{ display: "flex", fontSize: 24, color: "#9aa0a6" }}>Data by Coingecko API</div>
        </div>
        <div style={{ display: "flex", flexDirection: "column" }}>
          <div style={{ display: "flex", fontSize: 64, fontWeight: 600, lineHeight: 1.1 }}>How much of your Solana wallet</div>
          <div style={{ display: "flex", fontSize: 64, fontWeight: 600, lineHeight: 1.1 }}>could you actually sell?</div>
        </div>
        <div style={{ display: "flex" }}>
          <div style={{ display: "flex", gap: 64 }}>
            <div style={{ display: "flex", flexDirection: "column" }}>
              <div style={{ display: "flex", fontSize: 26, color: "#9aa0a6" }}>Paper value</div>
              <div style={{ display: "flex", fontSize: 34, fontWeight: 600 }}>last traded price × balance</div>
            </div>
            <div style={{ display: "flex", flexDirection: "column" }}>
              <div style={{ display: "flex", fontSize: 26, color: "#9aa0a6" }}>Sellable now (est.)</div>
              <div style={{ display: "flex", fontSize: 34, fontWeight: 600, color: "#6ee7b7" }}>what the market could pay</div>
            </div>
          </div>
        </div>
      </div>
    ),
    size,
  );
}
