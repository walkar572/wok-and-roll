/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_API_MOCKS?: string;
  /** The public address of the site for the QR code in the footer, e.g. https://wokandroll.example. */
  readonly VITE_PUBLIC_SITE_URL?: string;
}
