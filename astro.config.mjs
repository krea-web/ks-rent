// @ts-check
import { defineConfig } from "astro/config";
import react from "@astrojs/react";
import tailwind from "@astrojs/tailwind";
import sitemap from "@astrojs/sitemap";
import compress from "astro-compress";
import path from "node:path";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));

const SITE_URL = "https://www.ksrentsardinia.com";

// Pagine che Vercel rimanda altrove (redirect esatti in vercel.json): fuori
// dalla sitemap, sennò Google trova un 308 dove si aspetta un 200. Caso vero:
// /noleggio-auto-santa-teresa-gallura, ancora in seo_locations su Supabase.
const REDIRECTED_PATHS = new Set(
  (JSON.parse(readFileSync(path.join(__dirname, "vercel.json"), "utf8")).redirects ?? [])
    .map((r) => r.source)
    .filter((s) => !/[:*(]/.test(s))
    .map((s) => s.replace(/\/$/, "")),
);

export default defineConfig({
  site: SITE_URL,
  output: "static",
  trailingSlash: "never",
  i18n: {
    defaultLocale: "it",
    locales: ["it", "en", "de", "fr"],
    routing: {
      prefixDefaultLocale: false, // IT senza prefisso
      redirectToDefaultLocale: false,
    },
  },
  build: {
    inlineStylesheets: "auto",
  },
  integrations: [
    react(),
    tailwind({
      applyBaseStyles: false,
      configFile: "./tailwind.config.ts",
    }),
    sitemap({
      // NB: NESSUN blocco i18n qui. @astrojs/sitemap con i18n genera gli
      // alternate hreflang per sostituzione MECCANICA del prefisso lingua
      // (es. /noleggio-auto-X → /de/noleggio-auto-X), ignorando gli slug
      // localizzati reali (/de/autovermietung-X) e le pagine non tradotte.
      // Risultato: centinaia di alternate verso 404. Gli hreflang CORRETTI
      // sono già emessi in <head> da BaseLayout via getAlternateLinks(),
      // che conosce gli slug veri e le traduzioni effettivamente pubblicate.
      // La sitemap elenca quindi solo i <loc> reali delle pagine buildate.
      filter: (page) =>
        !page.includes("/admin") &&
        !page.includes("/login") &&
        !/\/(en|de|fr)\/404\/?$/.test(page) &&
        !/\/404\/?$/.test(page) &&
        !REDIRECTED_PATHS.has(new URL(page).pathname.replace(/\/$/, "")),
      serialize: (item) => {
        const url = item.url.replace(/\/$/, "") || `${SITE_URL}/`;
        let priority = 0.7;
        let changefreq = "monthly";
        if (url === SITE_URL || url === `${SITE_URL}/`) {
          priority = 1.0;
          changefreq = "weekly";
        } else if (
          url.endsWith("/prenotaora") ||
          url.endsWith("/flotta") ||
          url.endsWith("/tariffe") ||
          url.endsWith("/chisiamo") ||
          url.endsWith("/noleggio-auto-olbia") ||
          url.includes("/noleggio-auto-aeroporto-olbia") ||
          url.includes("/noleggio-auto-porto-olbia") ||
          url.includes("/noleggio-auto-costa-smeralda") ||
          url.includes("/noleggio-auto-senza-carta-di-credito-olbia")
        ) {
          priority = 0.9;
          changefreq = url.endsWith("/prenotaora") || url.endsWith("/flotta") || url.endsWith("/tariffe") ? "weekly" : "monthly";
        } else if (url.includes("/noleggio-auto-")) {
          priority = 0.8;
        } else if (url.includes("/flotta/confronta")) {
          priority = 0.75;
          changefreq = "monthly";
        } else if (url.includes("/flotta/")) {
          priority = 0.85;
          changefreq = "monthly";
        } else if (url.includes("/guide")) {
          priority = 0.7;
          changefreq = "monthly";
        }
        return {
          ...item,
          url,
          changefreq,
          priority,
          lastmod: new Date().toISOString().split("T")[0],
        };
      },
    }),
    compress({
      // ATTENZIONE - NON rialzare questi flag senza rileggere questo commento.
      // I default di astro-compress sono tarati su HTML statico e corrompono il
      // markup SSR delle isole React, facendo fallire l'idratazione
      // (#418 -> #423 -> #425: React scarta l'albero del server e ri-renderizza
      // tutto lato client; per l'utente i click non fanno nulla finche' non ha
      // finito). Quattro default incompatibili, tutti verificati sul sito:
      //
      //  1. removeComments   -> cancella i `<!-- -->` che React SSR inserisce fra
      //                         due nodi di testo adiacenti. Senza quei marcatori
      //                         React trova un nodo unico dove ne attende due.
      //  2. collapseWhitespace -> elimina i nodi di testo di soli spazi resi da
      //                         React (es. `{" "}`). conservativeCollapse li
      //                         riduce a un singolo spazio senza mai rimuoverli,
      //                         quindi comprime ancora ma resta fedele al render.
      //  3. minifyCSS        -> riscrive il contenuto dei `<style>` inline resi
      //                         dalle isole (FAQSection, TrustMarquee,
      //                         GoldKeywordsMarquee): il testo non combacia piu'.
      //  4. sortClassName    -> riordina le classi dentro `class`, che React
      //                         confronta stringa per stringa.
      //
      // Restano attivi: minifyJS, removeAttributeQuotes, sortAttributes,
      // removeRedundantAttributes... (non toccano il DOM che React confronta).
      HTML: {
        "html-minifier-terser": {
          // removeComments resta attivo (i commenti di sviluppo non vanno
          // spediti a ogni visitatore), ma la allow-list preserva i commenti
          // che React SSR usa come marcatori: `<!-- -->` fra due nodi di testo
          // adiacenti (regex /^\s*$/) e `<!--$-->` / `<!--$!-->` / `<!--/$-->`
          // dei confini Suspense (gia' coperti dai default, qui ripetuti perche'
          // passare l'array lo sostituisce invece di estenderlo).
          removeComments: true,
          ignoreCustomComments: [
            /^\s*$/,
            /^\s*#/,
            /.*\$.*/,
            /^\s*\[/,
            /^\s*\]/,
            /^\s*!/,
            /^\s*\//,
            /^\s*astro:.*/,
            /^\s*astro:end/,
          ],
          collapseWhitespace: true,
          conservativeCollapse: true,
          minifyCSS: false,
          sortClassName: false,
          // I <style> inline resi dalle isole vanno lasciati byte per byte come
          // li scrive React: anche il solo rientro iniziale, se compresso,
          // cambia il nodo di testo e rompe l'idratazione. ignoreCustomFragments
          // li mette da parte durante la minificazione e li ripristina identici.
          ignoreCustomFragments: [/<style[\s\S]*?<\/style>/gi],
        },
      },
      CSS: true,
      JavaScript: true,
      SVG: true,
      Image: false,
    }),
  ],
  vite: {
    resolve: {
      alias: {
        "@": path.resolve(__dirname, "./src"),
        // Shim framer-motion: drop-in replacement che renderizza
        // <motion.X> come <X> puri, eliminando ~100 KB di JS animation
        // dal bundle. Vedi src/lib/framer-motion-shim.tsx.
        "framer-motion": path.resolve(__dirname, "./src/lib/framer-motion-shim.tsx"),
      },
    },
    ssr: {
      noExternal: ["isomorphic-dompurify"],
    },
  },
});
