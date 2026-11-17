/**
 * Public base URL encoded into printed QR codes and copied status links.
 * APP_URL wins (set it to the custom domain); on Vercel we fall back to the
 * production domain so printed sheets never point at localhost.
 */
export function appUrl(): string {
  const explicit = process.env.APP_URL?.replace(/\/+$/, "");
  if (explicit) return explicit;
  const prod = process.env.VERCEL_PROJECT_PRODUCTION_URL;
  if (prod) return `https://${prod}`;
  return "http://localhost:3000";
}
