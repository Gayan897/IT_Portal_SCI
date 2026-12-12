/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_API_URL?: string;
  readonly VITE_SOCKET_URL?: string;
  readonly VITE_PORTAL_MODE?: string;
  readonly VITE_DESK_URL?: string;
  readonly VITE_ADMIN_URL?: string;
  readonly VITE_HOD_URL?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
