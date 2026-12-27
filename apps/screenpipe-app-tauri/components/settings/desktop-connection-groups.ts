// screenpipe — AI that knows everything you've seen, said, or heard
// https://screenpipe.com

export function desktopConnectionGroups<T extends { id: string; connected: boolean }>(
  tiles: T[],
  customServers: number,
) {
  const remaining = new Map(tiles.map(tile => [tile.id, tile]));
  const take = (...ids: string[]) => ids.flatMap(id => {
    const tile = remaining.get(id);
    remaining.delete(id);
    return tile ? [tile] : [];
  });

  // Pi tools are always marked ready, even without any user connections.
  remaining.delete("pi-extensions");
  return {
    assistants: take("claude", "codex", "cursor"),
    calendars: take("apple-calendar", "google-calendar"),
    exports: take("obsidian"),
    cloud: take("chatgpt-dots", "claude-duet"),
    existing: [...remaining.values()].filter(tile =>
      tile.connected || (tile.id === "custom-mcp" && customServers > 0)
    ),
  };
}
