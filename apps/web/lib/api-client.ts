export const API_BASE_URL = withApiPrefix(
  process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:3001",
);

function withApiPrefix(value: string) {
  const normalized = value.replace(/\/$/, "");
  return normalized.endsWith("/api") ? normalized : `${normalized}/api`;
}

export class ApiClientError extends Error {
  constructor(
    message: string,
    readonly status?: number,
  ) {
    super(message);
    this.name = "ApiClientError";
  }
}

export async function apiFetch(path: string, init: RequestInit = {}) {
  const url = path.startsWith("http") ? path : `${API_BASE_URL}${path}`;
  try {
    const response = await fetch(url, {
      ...init,
      credentials: "include",
      headers: {
        "Content-Type": "application/json",
        ...init.headers,
      },
    });
    if (!response.ok) {
      throw new ApiClientError(
        await responseMessage(response),
        response.status,
      );
    }
    return response;
  } catch (error) {
    if (error instanceof ApiClientError) throw error;
    throw new ApiClientError(
      "Unable to connect to the journal server. Confirm that the backend is running on port 3001.",
    );
  }
}

export async function apiJson<T>(path: string, init: RequestInit = {}) {
  const response = await apiFetch(path, init);
  return (await response.json()) as T;
}

export function authErrorMessage(error: unknown) {
  if (!(error instanceof ApiClientError)) {
    return "Unable to sign in right now. Please try again shortly.";
  }
  if (!error.status) return error.message;
  if (error.status === 400) return "Please check the form and try again.";
  if (error.status === 401) {
    if (error.message.toLowerCase().includes("verified")) {
      return "Please verify your email address before signing in.";
    }
    return "Email or password is incorrect.";
  }
  if (error.status === 403) {
    if (error.message.toLowerCase().includes("verified")) {
      return "Please verify your email address before signing in.";
    }
    return "Your account is not active. Please contact the editorial office.";
  }
  if (error.status === 429) {
    return "Too many login attempts. Please wait a moment and try again.";
  }
  if (error.status === 503) {
    return (
      error.message ||
      "The journal server is temporarily unavailable. Please try again later."
    );
  }
  return "The server could not complete the sign-in request. Please try again.";
}

async function responseMessage(response: Response) {
  const payload = await response.json().catch(() => undefined);
  if (payload && typeof payload === "object" && "message" in payload) {
    const message = (payload as { message: unknown }).message;
    return Array.isArray(message) ? message.join(" ") : String(message);
  }
  return response.statusText || "Request failed";
}
