import { mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname } from "node:path";
import { defineConfig, loadEnv, type Plugin } from "vite";
import react from "@vitejs/plugin-react";
import path from "path";

import { createInstanceConfig } from "./src/config/instanceConfig";
import {
  applyPwaMetadataToHtml,
  createPwaManifest,
  createPwaMetadata,
  type PwaMetadata,
} from "./src/config/pwaMetadata";

function createPwaMetadataPlugin(metadata: PwaMetadata): Plugin {
  const sourceManifestPath = path.resolve(__dirname, "public/manifest.json");
  const outputManifestPath = path.resolve(__dirname, "dist/public/manifest.json");

  return {
    name: "instance-pwa-metadata",
    transformIndexHtml(html) {
      return applyPwaMetadataToHtml(html, metadata);
    },
    async closeBundle() {
      const baseManifest = JSON.parse(
        await readFile(sourceManifestPath, "utf8"),
      ) as Record<string, unknown>;
      const manifest = createPwaManifest(baseManifest, metadata);

      await mkdir(dirname(outputManifestPath), { recursive: true });
      await writeFile(
        outputManifestPath,
        `${JSON.stringify(manifest, null, 2)}\n`,
        "utf8",
      );
    },
  };
}

// https://vitejs.dev/config/
export default defineConfig(({ mode }) => {
  const env = { ...loadEnv(mode, __dirname, "VITE_"), ...process.env };
  const pwaMetadata = createPwaMetadata(createInstanceConfig(env));

  return {
  plugins: [react(), createPwaMetadataPlugin(pwaMetadata)],
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "./src"),
      "@shared": path.resolve(__dirname, "./shared"),
      "@assets": path.resolve(__dirname, "./src/assets"),
    },
  },
  server: {
    host: true,
    port: 5173,
    strictPort: true,
    allowedHosts: [/.replit\.dev$/],
    // hmr config removed — was set for Replit, breaks local dev
    proxy: {
      "/api": {
        target: "http://localhost:5000",
        changeOrigin: true,
      },
    },
  },
  build: {
    outDir: "dist/public",
    sourcemap: false, // Disable sourcemaps in production for better performance
    cssMinify: true,
    cssCodeSplit: true,
    minify: "esbuild", // Use esbuild instead of terser (faster)
    target: "es2020", // Target ES2020 for optional chaining support
    rollupOptions: {
      output: {
        // Conservative code splitting - let Vite handle chunking automatically
        // This prevents deployment issues while maintaining lazy loading benefits
        manualChunks: undefined,

        // Keep file naming for cache busting
        entryFileNames: `assets/[name]-[hash].js`,
        chunkFileNames: `assets/[name]-[hash].js`,
        assetFileNames: `assets/[name]-[hash].[ext]`,
      },
    },

    // ESBuild configuration - keep it simple to avoid module issues
    // esbuildOptions: {
    //   minify: true,
    //   treeShaking: true
    // },

    // Chunk size warnings
    chunkSizeWarningLimit: 1000, // Warn for chunks > 1MB

    // Asset optimization
    assetsInlineLimit: 4096, // Inline assets smaller than 4KB

  
    // Disable experimental features that might cause issues
    // experimentalRenderBuiltUrl: (filename: string) => {
    //   return { js: `/${filename}?v=${Date.now()}` };
    // }
  },

  // Define global constants for build optimization
  define: {
    __DEV__: JSON.stringify(process.env.NODE_ENV === 'development'),
    __VERSION__: JSON.stringify(process.env.npm_package_version || '1.0.0')
  },

  // CSS optimizations
  css: {
    devSourcemap: false,
    preprocessorOptions: {
      // Enable PostCSS optimizations
    }
  },

  // Optimizations for dependencies
  optimizeDeps: {
    include: [
      "react",
      "react-dom",
      "react-dom/client",
      "@radix-ui/react-dialog",
      "@radix-ui/react-select"
    ],
    exclude: [
      // Exclude large dependencies from pre-bundling for better chunking
      // NOTE: recharts and scheduler must NOT be excluded — they use CJS (lodash/module.exports)
      // and Vite must pre-bundle them to ESM, otherwise the browser crashes with
      // "module is not defined" or "does not provide an export named 'default'".
      "jspdf",
      "html2canvas",
      "xlsx",
      "date-fns",
      "framer-motion",
      "lucide-react",
    ],
    // Force optimization of scheduler
    esbuildOptions: {
      target: 'es2020'
    }
  }
  };
});
