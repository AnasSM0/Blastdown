// jest.mock calls are hoisted above these imports.
import { REMINDER_BODY, REMINDER_TITLE } from "../../../src/config/daily";
import { createExpoReminderService } from "../../../src/services/reminder/ExpoReminderService";

const mockCalls: string[] = [];
const mockScheduled: unknown[] = [];
let mockPermission = { granted: false, canAskAgain: true };
let mockAsked = { granted: true, canAskAgain: true };

jest.mock("react-native", () => ({ Platform: { OS: "android" } }));
jest.mock("expo-notifications", () => ({
  AndroidImportance: { DEFAULT: 5 },
  SchedulableTriggerInputTypes: { DATE: "date" },
  getPermissionsAsync: jest.fn(async () => mockPermission),
  requestPermissionsAsync: jest.fn(async () => {
    mockCalls.push("request");
    return mockAsked;
  }),
  setNotificationChannelAsync: jest.fn(async (id: string, channel: { name: string }) => {
    mockCalls.push(`channel:${id}:${channel.name}`);
    return null;
  }),
  cancelAllScheduledNotificationsAsync: jest.fn(async () => {
    mockCalls.push("cancelAll");
  }),
  scheduleNotificationAsync: jest.fn(async (request: unknown) => {
    mockCalls.push("schedule");
    mockScheduled.push(request);
    return "id";
  }),
  addNotificationResponseReceivedListener: jest.fn(() => ({ remove: jest.fn() })),
}));

beforeEach(() => {
  mockCalls.length = 0;
  mockScheduled.length = 0;
  mockPermission = { granted: false, canAskAgain: true };
  mockAsked = { granted: true, canAskAgain: true };
});

describe("ExpoReminderService", () => {
  it("cancels every earlier reminder before scheduling, on the Daily reminder channel", async () => {
    const service = createExpoReminderService();
    await service.replaceAll([1_000_000, 2_000_000]);
    expect(mockCalls).toEqual([
      "cancelAll",
      "channel:daily-reminder:Daily reminder",
      "schedule",
      "schedule",
    ]);
    expect(mockScheduled[0]).toEqual({
      content: { title: REMINDER_TITLE, body: REMINDER_BODY },
      trigger: { type: "date", date: 1_000_000, channelId: "daily-reminder" },
    });
  });

  it("with no times only cancels", async () => {
    await createExpoReminderService().replaceAll([]);
    expect(mockCalls).toEqual(["cancelAll"]);
  });

  it("makes the channel, asks once and reports a refusal", async () => {
    mockAsked = { granted: false, canAskAgain: false };
    await expect(createExpoReminderService().requestPermission()).resolves.toBe(false);
    // Android 13 shows the prompt only once a channel exists.
    expect(mockCalls).toEqual(["channel:daily-reminder:Daily reminder", "request"]);
  });

  it("does not ask again when permission is already granted", async () => {
    mockPermission = { granted: true, canAskAgain: true };
    await expect(createExpoReminderService().requestPermission()).resolves.toBe(true);
    expect(mockCalls).toEqual([]);
  });
});
