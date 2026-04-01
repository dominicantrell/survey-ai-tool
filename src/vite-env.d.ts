/// <reference types="chrome" />
/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_LICENSE_ACTIVATE_ENDPOINT?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
