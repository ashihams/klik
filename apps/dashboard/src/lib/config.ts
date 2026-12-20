/**
 * Public contact details come from Vite env (apps/dashboard/.env.local), never
 * from code. Unset values render as "coming soon" instead of a made-up number.
 */
export const DEMO_LINE: string | undefined = import.meta.env.VITE_DEMO_LINE || undefined;
export const CONTACT_EMAIL: string | undefined = import.meta.env.VITE_CONTACT_EMAIL || undefined;
export const REPO_URL = "https://github.com/ashihams/klik";
