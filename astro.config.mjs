import { fileURLToPath } from "node:url";
import { defineConfig } from "astro/config";
import shirones from "shirones";

const colors = "@material/material-color-utilities";

export default defineConfig({
  // Bundle the theme's color library so Vite resolves its extensionless imports.
  vite: {
    resolve: { alias: { [colors]: fileURLToPath(import.meta.resolve(colors)) } },
  },
  integrations: [
    {
      name: "k3rn-styles",
      hooks: {
        "astro:config:setup"({ injectScript }) {
          injectScript("page-ssr", 'import "/src/blog.css"; import "/src/community.css"; import "/src/live-posts.css";');
          injectScript("page", 'import "/src/community.js"; import "/src/archive.js";');
        },
      },
    },
    shirones({
      excludeRoutes: [
        "/albums", "/albums/[id]", "/anime", "/compass", "/devices",
        "/friends", "/games", "/llms.txt", "/llms-full.txt", "/moments",
        "/projects", "/series", "/series/[slug]", "/skills", "/timeline",
      ],
    }),
  ],
});
