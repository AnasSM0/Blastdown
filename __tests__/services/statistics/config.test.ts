import { STATISTICS } from "../../../src/config/statistics";

describe("where statistics go", () => {
  // The privacy text promises servers in the European Union.
  it("is PostHog's EU address, with a project key", () => {
    expect(STATISTICS.host).toBe("https://eu.i.posthog.com");
    expect(STATISTICS.projectKey).toMatch(/^phc_[A-Za-z0-9]{40,}$/);
  });
});
