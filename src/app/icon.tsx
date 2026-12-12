import { ImageResponse } from "next/og";
import { APP_NAME } from "@/lib/brand";

export const size = { width: 64, height: 64 };
export const contentType = "image/png";

export default function Icon() {
  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          background: "#0b0d10",
          color: "#6ee7b7",
          fontSize: 44,
          fontWeight: 700,
          borderRadius: 14,
        }}
      >
        {APP_NAME.charAt(0)}
      </div>
    ),
    size,
  );
}
