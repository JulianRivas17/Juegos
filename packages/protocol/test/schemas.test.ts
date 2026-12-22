import { describe, expect, it } from "vitest";

import {
  chatSendSchema,
  commandSchema,
  createSessionSchema,
  joinRoomSchema,
  roomOptionsSchema,
} from "../src/index.js";

const command = {
  matchId: "m1",
  commandId: "command-0001",
  expectedVersion: 0,
  action: { type: "buildRoad", edge: "0,0,E" },
};

describe("protocol schemas", () => {
  it("passes game specific fields of an action through", () => {
    expect(commandSchema.parse(command).action).toEqual(command.action);
  });

  it("rejects oversized actions, missing types and an actor in the payload", () => {
    const big = { type: "discard", junk: "x".repeat(3000) };
    expect(commandSchema.safeParse({ ...command, action: big }).success).toBe(false);
    expect(commandSchema.safeParse({ ...command, action: {} }).success).toBe(false);
    expect(commandSchema.safeParse({ ...command, actor: "system" }).success).toBe(false);
    expect(commandSchema.safeParse({ ...command, expectedVersion: -1 }).success).toBe(false);
  });

  it("trims names and chat and refuses control characters and long text", () => {
    expect(createSessionSchema.parse({ nickname: "  Ada  " }).nickname).toBe("Ada");
    expect(createSessionSchema.safeParse({ nickname: "   " }).success).toBe(false);
    expect(createSessionSchema.safeParse({ nickname: "a\u202eb" }).success).toBe(false);
    expect(chatSendSchema.safeParse({ roomId: "r", text: "x".repeat(500) }).success).toBe(true);
    expect(chatSendSchema.safeParse({ roomId: "r", text: "x".repeat(501) }).success).toBe(false);
  });

  it("accepts only the offered turn timers and well formed tokens", () => {
    expect(roomOptionsSchema.safeParse({ turnTimerSeconds: null }).success).toBe(true);
    expect(roomOptionsSchema.safeParse({ turnTimerSeconds: 90 }).success).toBe(true);
    expect(roomOptionsSchema.safeParse({ turnTimerSeconds: 30 }).success).toBe(false);
    expect(joinRoomSchema.safeParse({ inviteToken: "short" }).success).toBe(false);
  });
});
