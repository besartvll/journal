export function allowedOrigins() {
  const configured =
    process.env.CORS_ORIGINS ??
    process.env.FRONTEND_URL ??
    process.env.WEB_APP_URL;
  const origins = (configured ?? "http://localhost:3000")
    .split(",")
    .map((origin) => origin.trim().replace(/\/$/, ""))
    .filter(Boolean);

  if (process.env.NODE_ENV !== "production") {
    origins.push("http://localhost:3000");
  }

  return [...new Set(origins)];
}

export function corsOrigin(allowed: string[]) {
  return (
    origin: string | undefined,
    callback: (error: Error | null, allow?: boolean) => void,
  ) => {
    if (!origin) {
      callback(null, true);
      return;
    }
    const normalized = origin.replace(/\/$/, "");
    if (allowed.includes(normalized)) {
      callback(null, true);
      return;
    }
    callback(new Error("Origin not allowed by CORS"));
  };
}
