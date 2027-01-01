import { GoHome } from "../src/components/GoHome";

/** Replaces Expo's built-in sitemap, which lists every route: a link to it
 *  goes Home (device playtest finding 11). */
export default function SitemapRoute() {
  return <GoHome />;
}
