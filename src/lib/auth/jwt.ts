import { SignJWT, jwtVerify } from "jose";

export const AUTH_COOKIE_NAME = "twiggy_token";

export interface JwtPayloadData {
  sub: string; // userId
  email: string;
  isEvalUser?: boolean;
}

function getJwtSecretBytes(): Uint8Array {
  const secret = process.env.JWT_SECRET;
  if (!secret || secret.length < 16) {
    throw new Error(
      "JWT_SECRET environment variable must be set (at least 16 characters)."
    );
  }
  return new TextEncoder().encode(secret);
}

export async function signAuthToken(payload: JwtPayloadData): Promise<string> {
  const expiresIn = process.env.JWT_EXPIRES_IN ?? "7d";
  return await new SignJWT({
    email: payload.email,
    isEvalUser: Boolean(payload.isEvalUser),
  })
    .setProtectedHeader({ alg: "HS256" })
    .setSubject(payload.sub)
    .setIssuedAt()
    .setExpirationTime(expiresIn)
    .sign(getJwtSecretBytes());
}

export async function verifyAuthToken(token: string): Promise<JwtPayloadData> {
  const { payload } = await jwtVerify(token, getJwtSecretBytes(), {
    algorithms: ["HS256"],
  });
  if (!payload.sub || typeof payload.sub !== "string") {
    throw new Error("Invalid token: missing subject");
  }
  return {
    sub: payload.sub,
    email: typeof payload.email === "string" ? payload.email : "",
    isEvalUser: Boolean(payload.isEvalUser),
  };
}

export function extractBearerToken(authHeader?: string | null): string | null {
  if (!authHeader) return null;
  const parts = authHeader.trim().split(/\s+/);
  if (parts.length !== 2) return null;
  if (parts[0].toLowerCase() !== "bearer") return null;
  const token = parts[1].trim();
  return token.length > 0 ? token : null;
}

export function parseCookieValue(
  cookieHeader: string | null | undefined,
  name: string
): string | null {
  if (!cookieHeader) return null;
  const pairs = cookieHeader.split(";");
  for (const pair of pairs) {
    const idx = pair.indexOf("=");
    if (idx === -1) continue;
    const key = pair.slice(0, idx).trim();
    if (key === name) {
      return decodeURIComponent(pair.slice(idx + 1).trim());
    }
  }
  return null;
}
