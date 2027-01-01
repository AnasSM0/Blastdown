import { GoHome } from "../src/components/GoHome";

/** Any link to a path the game does not have (`blastdown://foo/bar`) goes
 *  Home, instead of Expo's own "Unmatched Route" page with its sitemap link
 *  (device playtest finding 11). */
export default function NotFoundRoute() {
  return <GoHome />;
}
