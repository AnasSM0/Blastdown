/* eslint-disable import/first */
/**
 * Device playtest finding 11 (planner item D8, 2027-01-01): a link to a path
 * the game does not have showed Expo's "Unmatched Route" page with a Sitemap
 * link, and `blastdown://dev-effects` opened the developer screen in a test
 * build. Any unknown link, the sitemap and the developer screen outside a
 * development build now go Home.
 */
import { render } from "@testing-library/react-native";

const mockReplace = jest.fn();
jest.mock("expo-router", () => ({
  useRouter: () => ({ replace: mockReplace, push: jest.fn(), back: jest.fn() }),
}));

import NotFound from "../../app/+not-found";
import Sitemap from "../../app/_sitemap";

beforeEach(() => mockReplace.mockClear());

describe("D8: links to nowhere go Home", () => {
  it("an unknown path goes Home and shows nothing", async () => {
    const view = await render(<NotFound />);
    expect(mockReplace).toHaveBeenCalledWith("/");
    expect(view.toJSON()).toBeNull();
  });

  it("the sitemap goes Home and shows nothing", async () => {
    const view = await render(<Sitemap />);
    expect(mockReplace).toHaveBeenCalledWith("/");
    expect(view.toJSON()).toBeNull();
  });

  it("the developer screen goes Home outside a development build", async () => {
    const globals = globalThis as { __DEV__?: boolean };
    const wasDev = globals.__DEV__;
    globals.__DEV__ = false;
    try {
      let DevEffects: () => unknown = () => null;
      // eslint-disable-next-line @typescript-eslint/no-require-imports
      const react = require("react");
      jest.isolateModules(() => {
        // The route is evaluated fresh (it decides at module scope), sharing
        // this test's React and router.
        jest.doMock("react", () => react);
        // eslint-disable-next-line @typescript-eslint/no-require-imports
        DevEffects = require("../../app/dev-effects").default;
      });
      const Screen = DevEffects as () => null;
      const view = await render(<Screen />);
      expect(mockReplace).toHaveBeenCalledWith("/");
      expect(view.toJSON()).toBeNull();
    } finally {
      globals.__DEV__ = wasDev;
    }
  });
});
