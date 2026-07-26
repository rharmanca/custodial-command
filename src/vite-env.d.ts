interface ImportMetaEnv {
  readonly VITE_APP_NAME?: string;
  readonly VITE_ORGANIZATION_NAME?: string;
  readonly VITE_APP_HEADER?: string;
  readonly VITE_SCHOOL_LABEL?: string;
  readonly VITE_SCHOOLS_JSON?: string;
  readonly VITE_FEATURED_SCHOOLS?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
