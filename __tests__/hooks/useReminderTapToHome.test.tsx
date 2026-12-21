/* eslint-disable import/first */
import { renderHook } from "@testing-library/react-native";

const mockNavigate = jest.fn();
jest.mock("expo-router", () => ({ useRouter: () => ({ navigate: mockNavigate }) }));

// jest.mock calls are hoisted above these imports.
import { useReminderTapToHome } from "../../src/hooks/useReminderTapToHome";
import type { ReminderService } from "../../src/services/reminder/ReminderService";

function tappable() {
  let listener: (() => void) | null = null;
  const removed = jest.fn();
  const service: ReminderService = {
    requestPermission: async () => true,
    replaceAll: async () => undefined,
    onOpened: (next) => {
      listener = next;
      return removed;
    },
  };
  return { service, tap: () => listener?.(), removed };
}

describe("useReminderTapToHome", () => {
  beforeEach(() => mockNavigate.mockClear());

  it("goes to Home when a reminder is tapped", async () => {
    const { service, tap } = tappable();
    await renderHook(() => useReminderTapToHome(service));
    tap();
    expect(mockNavigate).toHaveBeenCalledWith("/");
  });

  it("stops listening when unmounted", async () => {
    const { service, removed } = tappable();
    const view = await renderHook(() => useReminderTapToHome(service));
    await view.unmount();
    expect(removed).toHaveBeenCalledTimes(1);
  });

  it("does nothing with a service that cannot be tapped", async () => {
    await renderHook(() =>
      useReminderTapToHome({ requestPermission: async () => false, replaceAll: async () => {} }),
    );
    expect(mockNavigate).not.toHaveBeenCalled();
  });
});
