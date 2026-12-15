import { ImageResponse } from "next/og";

export async function GET(req: Request) {
  const asked = Number(new URL(req.url).searchParams.get("s")) || 512;
  const s = [180, 192, 512].reduce((a, b) => (Math.abs(b - asked) < Math.abs(a - asked) ? b : a));
  const ring = s * 0.46;
  const border = s * 0.04;
  return new ImageResponse(
    (
      <div
        style={{
          width: s,
          height: s,
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          background: "#8b5cf6",
        }}
      >
        <div style={{ display: "flex", position: "relative", width: ring * 1.6, height: ring }}>
          <div
            style={{
              position: "absolute",
              left: 0,
              top: 0,
              width: ring,
              height: ring,
              borderRadius: "50%",
              background: "#ff4d8d",
              border: `${border}px solid #1b1340`,
            }}
          />
          <div
            style={{
              position: "absolute",
              right: 0,
              top: 0,
              width: ring,
              height: ring,
              borderRadius: "50%",
              background: "#ffc531",
              border: `${border}px solid #1b1340`,
              opacity: 0.95,
            }}
          />
        </div>
      </div>
    ),
    { width: s, height: s, headers: { "Cache-Control": "public, max-age=86400, s-maxage=86400" } },
  );
}
