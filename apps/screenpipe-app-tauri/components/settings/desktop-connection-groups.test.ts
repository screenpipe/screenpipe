// screenpipe — AI that knows everything you've seen, said, or heard
// https://screenpipe.com

import { expect, it } from "vitest";
import { desktopConnectionGroups } from "./desktop-connection-groups";

const tile = (id: string, connected = false) => ({ id, connected });

it("shows only supported destinations available on the platform", () => {
  const groups = desktopConnectionGroups([
    tile("cursor"), tile("claude", true), tile("google-calendar"), tile("obsidian"),
    tile("muse"), tile("chatgpt-dots"), tile("chatgpt"), tile("pi-extensions", true),
    tile("gmail"), tile("skills"), tile("custom-mcp"),
  ], 0);
  expect(groups.assistants).toEqual([tile("claude", true), tile("cursor")]);
  expect(groups.calendars).toEqual([tile("google-calendar")]);
  expect(groups.exports).toEqual([tile("obsidian")]);
  expect(groups.cloud).toEqual([tile("chatgpt-dots")]);
  expect(groups.existing).toEqual([]);
});

it("keeps legacy accounts and configured servers manageable without duplication", () => {
  const existing = [tile("skills", true), tile("gmail", true), tile("custom-mcp")];
  const groups = desktopConnectionGroups([...existing, tile("apple-calendar", true)], 1);
  expect(groups.existing).toEqual(existing);
  expect(groups.calendars).toEqual([tile("apple-calendar", true)]);
});
