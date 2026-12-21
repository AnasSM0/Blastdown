const players: FakePlayer[] = [];
const mockPreload = jest.fn(() => Promise.resolve());
const mockClearPreloadedSource = jest.fn(() => Promise.resolve());
const mockSetIsAudioActiveAsync = jest.fn((_enabled: boolean): Promise<void> => Promise.resolve());
const mockSetAudioModeAsync = jest.fn(() => Promise.resolve());

type FakePlayer = {
  playing: boolean;
  loop: boolean;
  volume: number;
  shouldCorrectPitch: boolean;
  play: jest.Mock;
  pause: jest.Mock;
  seekTo: jest.Mock;
  setPlaybackRate: jest.Mock;
  remove: jest.Mock;
};

function fakePlayer(): FakePlayer {
  const player: FakePlayer = {
    playing: false,
    loop: false,
    volume: 1,
    shouldCorrectPitch: true,
    play: jest.fn(() => {
      player.playing = true;
    }),
    pause: jest.fn(() => {
      player.playing = false;
    }),
    seekTo: jest.fn(() => Promise.resolve()),
    setPlaybackRate: jest.fn(),
    remove: jest.fn(),
  };
  players.push(player);
  return player;
}

const mockCreateAudioPlayer = jest.fn(() => fakePlayer());

async function settleAudio(): Promise<void> {
  // Flush the finite mode/activation promise chain without advancing timers.
  for (let step = 0; step < 24; step += 1) await Promise.resolve();
}

function deferred() {
  let resolve!: () => void;
  let reject!: (error: Error) => void;
  const promise = new Promise<void>((accept, fail) => {
    resolve = accept;
    reject = fail;
  });
  return { promise, resolve, reject };
}

jest.mock("expo-audio", () => ({
  createAudioPlayer: mockCreateAudioPlayer,
  preload: mockPreload,
  clearPreloadedSource: mockClearPreloadedSource,
  setIsAudioActiveAsync: mockSetIsAudioActiveAsync,
  setAudioModeAsync: mockSetAudioModeAsync,
}));

/* eslint-disable @typescript-eslint/no-require-imports */
const { EXPLOSION_DUCK_MS, MAX_SFX_VOICES, createExpoAudioService } =
  require("../../src/services/audio/ExpoAudioService") as typeof import("../../src/services/audio/ExpoAudioService");
const { GAMEPLAY_MUSIC_MANIFEST, SFX_AUDIO_MANIFEST } =
  require("../../src/config/audioManifest") as typeof import("../../src/config/audioManifest");
/* eslint-enable @typescript-eslint/no-require-imports */

describe("ExpoAudioService", () => {
  beforeEach(() => {
    players.length = 0;
    jest.clearAllMocks();
    mockSetIsAudioActiveAsync.mockReset().mockResolvedValue(undefined);
    mockSetAudioModeAsync.mockReset().mockResolvedValue(undefined);
    jest.useFakeTimers();
    jest.setSystemTime(1_000_000);
  });

  afterEach(() => {
    jest.clearAllTimers();
    jest.useRealTimers();
  });

  it("preloads the manifest once and releases every owned resource", async () => {
    const service = createExpoAudioService();
    expect(mockPreload).not.toHaveBeenCalled();
    expect(mockSetAudioModeAsync).not.toHaveBeenCalled();
    service.preload();
    service.preload();
    await settleAudio();

    const manifestSize = Object.keys(SFX_AUDIO_MANIFEST).length + 1;
    expect(mockPreload).toHaveBeenCalledTimes(manifestSize);
    expect(mockSetAudioModeAsync).toHaveBeenCalledTimes(1);
    // Android drops every play() while the ringer is on vibrate or silent unless
    // this is set. The media volume and the in-app switches still apply.
    expect(mockSetAudioModeAsync).toHaveBeenCalledWith({ playsInSilentMode: true });
    service.play({ identity: "pickup-1", cue: "piecePickup" });
    service.startMusic();
    await settleAudio();
    service.release();
    await Promise.resolve();

    expect(players.every((player) => player.remove.mock.calls.length === 1)).toBe(true);
    expect(mockClearPreloadedSource).toHaveBeenCalledTimes(manifestSize);
  });

  it("deduplicates event identities and applies the combo semitone rate", async () => {
    const service = createExpoAudioService();
    service.play({ identity: "s1:t1", cue: "clearSingle", semitones: 4 });
    await settleAudio();
    service.play({ identity: "s1:t1", cue: "clearSingle", semitones: 4 });

    expect(mockCreateAudioPlayer).toHaveBeenCalledTimes(1);
    expect(players[0].play).toHaveBeenCalledTimes(1);
    expect(players[0].shouldCorrectPitch).toBe(false);
    expect(players[0].setPlaybackRate).toHaveBeenCalledWith(2 ** (4 / 12));
  });

  it("keeps simultaneous voices bounded and lets higher priority evict lower priority", async () => {
    const service = createExpoAudioService();
    const cues = ["uiTap", "piecePickup", "validPlacement", "invalidPlacement"] as const;
    cues.forEach((cue, index) => service.play({ identity: `i${index}`, cue }));
    await settleAudio();
    expect(players.filter((player) => player.playing)).toHaveLength(MAX_SFX_VOICES);

    service.play({ identity: "clear", cue: "clearSingle" });

    expect(players.filter((player) => player.playing)).toHaveLength(MAX_SFX_VOICES);
    expect(players[0].pause).toHaveBeenCalledTimes(1);
  });

  it("never asks the phone what is playing, which would stall the game while effects draw", async () => {
    const service = createExpoAudioService();
    service.play({ identity: "tap", cue: "uiTap" });
    service.play({ identity: "clear", cue: "clearSingle" });
    await settleAudio();
    const asked = jest.fn(() => true);
    players.forEach((player) => Object.defineProperty(player, "playing", { get: asked, set() {} }));

    jest.advanceTimersByTime(SFX_AUDIO_MANIFEST.button.lengthMs + 20);
    service.play({ identity: "boom", cue: "explosion" });

    expect(asked).not.toHaveBeenCalled();
    // The tap is long over, the clear is still heard and makes room.
    expect(players[0].pause).not.toHaveBeenCalled();
    expect(players[1].pause).toHaveBeenCalledTimes(1);
  });

  it("suppresses sound immediately when disabled", () => {
    const service = createExpoAudioService();
    service.configure({ soundEnabled: false, musicEnabled: false });
    service.play({ identity: "off", cue: "explosion" });
    service.startMusic();

    expect(mockCreateAudioPlayer).not.toHaveBeenCalled();
  });

  it("makes explosion dominant, ducks music briefly, and restores safely", async () => {
    const service = createExpoAudioService();
    service.startMusic();
    await settleAudio();
    const music = players[0];
    service.play({ identity: "placement", cue: "validPlacement" });
    const placement = players[1];

    service.play({ identity: "explosion", cue: "explosion" });

    expect(placement.pause).toHaveBeenCalled();
    expect(music.volume).toBeLessThan(GAMEPLAY_MUSIC_MANIFEST.defaultVolume);
    jest.advanceTimersByTime(EXPLOSION_DUCK_MS);
    expect(music.volume).toBe(GAMEPLAY_MUSIC_MANIFEST.defaultVolume);
  });

  it("keeps one music player across repeated starts and resumes", async () => {
    const service = createExpoAudioService();
    service.startMusic();
    service.startMusic();
    await settleAudio();
    const music = players[0];

    service.pauseMusic();
    service.resumeMusic();
    service.startMusic();

    expect(players).toHaveLength(1);
    expect(music.loop).toBe(true);
    expect(music.play).toHaveBeenCalledTimes(2);
  });

  it("bounds a rapid burst and suppresses same-asset retriggers", async () => {
    const service = createExpoAudioService();
    service.play({ identity: "placement-1", cue: "validPlacement" });
    service.play({ identity: "placement-2", cue: "validPlacement" });
    await settleAudio();
    expect(players).toHaveLength(1);
    expect(players[0].play).toHaveBeenCalledTimes(1);

    jest.advanceTimersByTime(SFX_AUDIO_MANIFEST.placement.minimumRetriggerMs);
    service.play({ identity: "placement-3", cue: "validPlacement" });
    (["clearSingle", "clearDouble", "clearTriple"] as const).forEach((cue, index) => {
      service.play({ identity: `clear-${index}`, cue });
    });

    expect(players.filter((player) => player.playing)).toHaveLength(MAX_SFX_VOICES);
    expect(players).toHaveLength(MAX_SFX_VOICES);
  });

  it("suspends players on interruption and resumes without duplicating them", async () => {
    const service = createExpoAudioService();
    service.startMusic();
    service.play({ identity: "p1", cue: "validPlacement" });
    await settleAudio();
    const allocated = players.length;

    service.suspend();
    service.resume();
    await settleAudio();

    expect(mockSetIsAudioActiveAsync.mock.calls).toEqual([[true], [false], [true]]);
    expect(players).toHaveLength(allocated);
  });

  it("contains native provider failures", async () => {
    mockCreateAudioPlayer.mockImplementationOnce(() => {
      throw new Error("native audio unavailable");
    });
    const service = createExpoAudioService();

    expect(() => service.play({ identity: "safe", cue: "validPlacement" })).not.toThrow();
    await settleAudio();
  });

  it("waits for audio mode and explicit activation before initial playback", async () => {
    const mode = deferred();
    mockSetAudioModeAsync.mockImplementationOnce(() => mode.promise);
    const service = createExpoAudioService();
    service.preload();
    service.startMusic();
    service.play({ identity: "startup", cue: "piecePickup" });
    await settleAudio();
    expect(mockSetIsAudioActiveAsync).not.toHaveBeenCalled();
    expect(players.every((player) => player.play.mock.calls.length === 0)).toBe(true);

    mode.resolve();
    await settleAudio();
    expect(mockSetIsAudioActiveAsync.mock.calls).toEqual([[true]]);
    expect(players).toHaveLength(2);
    expect(players.every((player) => player.play.mock.calls.length === 1)).toBe(true);
    service.release();
  });

  it("serializes pending suspension/reactivation and delays music and SFX until ready", async () => {
    const service = createExpoAudioService();
    service.startMusic();
    await settleAudio();
    const music = players[0];
    const off = deferred();
    const on = deferred();
    mockSetIsAudioActiveAsync
      .mockImplementationOnce(() => off.promise)
      .mockImplementationOnce(() => on.promise);
    service.suspend();
    service.resume();
    service.startMusic();
    service.startMusic();
    service.play({ identity: "resume", cue: "validPlacement" });
    await settleAudio();
    expect(mockSetIsAudioActiveAsync.mock.calls).toEqual([[true], [false]]);
    expect(music.play).toHaveBeenCalledTimes(1);

    off.resolve();
    await settleAudio();
    expect(mockSetIsAudioActiveAsync.mock.calls).toEqual([[true], [false], [true]]);
    expect(players).toHaveLength(1);
    on.resolve();
    await settleAudio();
    expect(music.play).toHaveBeenCalledTimes(2);
    expect(players).toHaveLength(2);
    expect(players[1].play).toHaveBeenCalledTimes(1);
    service.release();
  });

  it.each(["mute", "stop", "release"] as const)(
    "cancels pending playback on %s without delayed sound",
    async (action) => {
      const on = deferred();
      mockSetIsAudioActiveAsync.mockImplementationOnce(() => on.promise);
      const service = createExpoAudioService();
      service.startMusic();
      service.play({ identity: "cancel", cue: "validPlacement" });
      await settleAudio();
      if (action === "mute") service.configure({ soundEnabled: false, musicEnabled: false });
      if (action === "stop") service.stopAll();
      if (action === "release") service.release();
      on.resolve();
      await settleAudio();
      expect(players).toHaveLength(1);
      expect(players[0].play).not.toHaveBeenCalled();
      service.release();
    },
  );

  it("discards playback queued for an interrupted foreground generation", async () => {
    const service = createExpoAudioService();
    service.startMusic();
    await settleAudio();
    const off = deferred();
    mockSetIsAudioActiveAsync.mockImplementationOnce(() => off.promise);
    service.suspend();
    service.resume();
    service.startMusic();
    service.play({ identity: "stale", cue: "piecePickup" });
    service.suspend();
    service.resume();
    service.startMusic();
    service.play({ identity: "current", cue: "validPlacement" });
    off.resolve();
    await settleAudio();
    expect(players).toHaveLength(2);
    expect(players[0].play).toHaveBeenCalledTimes(2);
    expect(players[1].play).toHaveBeenCalledTimes(1);
    expect(mockSetIsAudioActiveAsync.mock.calls).toEqual([
      [true],
      [false],
      [true],
      [false],
      [true],
    ]);
    service.release();
  });

  it("can retry a rejected activation without caching music as playing", async () => {
    const on = deferred();
    mockSetIsAudioActiveAsync.mockImplementationOnce(() => on.promise);
    const service = createExpoAudioService();
    service.startMusic();
    await settleAudio();
    on.reject(new Error("native activation rejected"));
    await settleAudio();
    expect(players[0].play).not.toHaveBeenCalled();
    service.startMusic();
    await settleAudio();
    expect(players).toHaveLength(1);
    expect(players[0].play).toHaveBeenCalledTimes(1);
    service.release();
  });

  it("does not cache a synchronous failed music play as success", async () => {
    const service = createExpoAudioService();
    service.startMusic();
    players[0].play.mockImplementationOnce(() => {
      throw new Error("native play failed");
    });
    await settleAudio();
    service.startMusic();
    expect(players[0].play).toHaveBeenCalledTimes(2);
    service.release();
  });
});
