import tailwindcss from "@tailwindcss/vite";
import { tanstackRouter } from "@tanstack/router-plugin/vite";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite-plus";

export default defineConfig({
  server: {
    port: 3001,
    strictPort: true,
  },
  resolve: {
    tsconfigPaths: true,
  },
  build: {
    rolldownOptions: {
      output: {
        // Libraries every page loads get their own chunks, apart from the app's code: they change
        // only when a dependency does, so browsers keep them cached across deploys. `$initial`
        // limits this to what the first page needs; lazy pages keep their libraries.
        codeSplitting: {
          groups: [
            {
              name: "react",
              test: /node_modules[\\/](?:react|react-dom|scheduler)[\\/]/u,
              tags: ["$initial"],
              priority: 2,
            },
            // The post editor loads on its own; ProseMirror, under Tiptap, is most of it.
            {
              name: "prosemirror",
              test: /node_modules[\\/](?:prosemirror-[^\\/]+|orderedmap|rope-sequence|w3c-keyname)[\\/]/u,
              priority: 2,
            },
            {
              name: "vendor",
              test: /node_modules[\\/]/u,
              tags: ["$initial"],
              priority: 1,
            },
          ],
        },
      },
    },
  },
  plugins: [
    tailwindcss(),
    tanstackRouter({ target: "react", autoCodeSplitting: true }),
    react(),
  ],
});
