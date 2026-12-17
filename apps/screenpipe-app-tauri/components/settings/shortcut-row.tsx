// screenpipe — AI that knows everything you've seen, said, or heard
// https://screenpipe.com
import React, { useEffect, useState } from "react";
import { Settings, Shortcut, useSettings } from "@/lib/hooks/use-settings";
import { parseKeyboardShortcut } from "@/lib/utils";
import { Switch } from "@/components/ui/switch";
import { toast } from "@/components/ui/use-toast";
import { cn } from "@/lib/utils";
import { Pencil, X } from "lucide-react";
import { commands } from "@/lib/utils/tauri";
import hotkeys from "hotkeys-js";
import { useManagedPolicy } from "@/lib/hooks/use-managed-policy";
import { useGT } from "gt-react";


interface ShortcutRowProps {
  shortcut: string;
  title: string;
  description: string;
  type: "global";
  value?: string;
}

enum ShortcutState {
  ENABLED = "enabled",
  DISABLED = "disabled",
  UNASSIGNED = "unassigned",
}

const ShortcutRow = ({
  shortcut,
  title,
  description,
  type,
  value,
}: ShortcutRowProps) => {

  const ui = useGT();
  const { isSectionHidden } = useManagedPolicy();
  const blocked = isSectionHidden("hotkey:" + shortcut);
  const reminderShortcutKeys = new Set([
    "showScreenpipeShortcut",
    "showChatShortcut",
    "searchShortcut",
  ]);
  const [isRecording, setIsRecording] = useState(false);
  const { settings, updateSettings } = useSettings();

  useEffect(() => {
    if (!isRecording) return;

    // Suspend all global shortcuts so they don't fire while recording
    // (e.g., pressing Ctrl+Cmd+K to assign it shouldn't open the overlay)
    commands.suspendGlobalShortcuts().catch(() => {});

    const handleKeyDown = (event: KeyboardEvent) => {
      event.preventDefault();

      if (event.key === "Escape") {
        setIsRecording(false);
        return;
      }

      const MODIFIER_KEYS = ["SUPER", "CTRL", "ALT", "SHIFT"] as const;
      const KEY_CODE_MAP: Record<number, string> = {
        91: "SUPER",
        93: "SUPER",
        16: "SHIFT",
        17: "CTRL",
        18: "ALT",
      };

      const pressedKeys = hotkeys
        .getPressedKeyCodes()
        .map((code) => KEY_CODE_MAP[code] || String.fromCharCode(code))
        .filter((value, index, self) => self.indexOf(value) === index);

      const modifiers = pressedKeys.filter((k) =>
        MODIFIER_KEYS.includes(k as any)
      );
      const normalKeys = pressedKeys.filter(
        (k) => !MODIFIER_KEYS.includes(k as any)
      );
      const finalKeys = [...modifiers, ...normalKeys];

      if (normalKeys.length > 0) {
        handleEnableShortcut(finalKeys.join("+"));
        setIsRecording(false);
      }
    };

    // Cancel recording when clicking outside this row's button
    const handleClickOutside = (event: MouseEvent) => {
      const target = event.target as HTMLElement;
      if (!target.closest("[data-shortcut-recording]")) {
        setIsRecording(false);
      }
    };

    document.addEventListener("mousedown", handleClickOutside);
    hotkeys.filter = () => true;
    hotkeys("*", handleKeyDown);

    return () => {
      document.removeEventListener("mousedown", handleClickOutside);
      // Re-register all global shortcuts after recording
      commands.resumeGlobalShortcuts().catch(() => {});
      hotkeys.unbind("*");
      hotkeys.filter = (event) => {
        const target = (event.target || event.srcElement) as any;
        return !(
          target.isContentEditable ||
          target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA"
        );
      };
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isRecording]);

  const syncShortcuts = async (updatedShortcuts: {
    showScreenpipeShortcut: string;
    startRecordingShortcut: string;
    stopRecordingShortcut: string;
    startAudioShortcut: string;
    stopAudioShortcut: string;
    showChatShortcut: string;
    searchShortcut: string;
    lockVaultShortcut?: string;
    starSessionShortcut?: string;
  }) => {
    console.log("syncing shortcuts:", {
      showShortcut: updatedShortcuts.showScreenpipeShortcut,
      startShortcut: updatedShortcuts.startRecordingShortcut,
      stopShortcut: updatedShortcuts.stopRecordingShortcut,
      startAudioShortcut: updatedShortcuts.startAudioShortcut,
      stopAudioShortcut: updatedShortcuts.stopAudioShortcut,
      showChatShortcut: updatedShortcuts.showChatShortcut,
      searchShortcut: updatedShortcuts.searchShortcut,
    });
    // wait 1 second for settings to persist
    await new Promise((resolve) => setTimeout(resolve, 1000));
    // updateGlobalShortcuts re-reads all shortcuts from store including showChatShortcut
    await commands.updateGlobalShortcuts(
      updatedShortcuts.showScreenpipeShortcut,
      updatedShortcuts.startRecordingShortcut,
      updatedShortcuts.stopRecordingShortcut,
      updatedShortcuts.startAudioShortcut,
      updatedShortcuts.stopAudioShortcut,
    {}
    );

    return true;
  };

  const handleEnableShortcut = async (keys: string) => {
    try {
      // Check for conflicts with other shortcuts
      const normalizedKeys = keys.toLowerCase();
      const allShortcuts: Record<string, string> = {
        showScreenpipeShortcut: settings.showScreenpipeShortcut,
        startRecordingShortcut: settings.startRecordingShortcut,
        stopRecordingShortcut: settings.stopRecordingShortcut,
        startAudioShortcut: settings.startAudioShortcut,
        stopAudioShortcut: settings.stopAudioShortcut,
        showChatShortcut: settings.showChatShortcut,
        searchShortcut: settings.searchShortcut,
        lockVaultShortcut: settings.lockVaultShortcut || "",
        starSessionShortcut: settings.starSessionShortcut || "",
      };
      const conflict = Object.entries(allShortcuts).find(
        ([key, value]) =>
          key !== shortcut &&
          value &&
          value.toLowerCase() === normalizedKeys &&
          !settings.disabledShortcuts.includes(key as Shortcut)
      );
      if (conflict) {
        toast({
          title: ui("Shortcut conflict"),
          description: ui("This shortcut is already used by \"{value1}\". choose a different combination.", { value1: conflict[0].replace(/([A-Z])/g, " $1").trim().toLowerCase() }),
          variant: "destructive",
        });
        return;
      }

      toast({
        title: ui("Shortcut enabled"),
        description: ui("{value1} enabled", { value1: shortcut.replace(/_/g, " ") }),
      });

      // Remove from disabled shortcuts and set the key value in a single update
      // to avoid race condition (both updates do read-modify-write)
      switch (type) {
        case "global":
          await updateSettings({
            disabledShortcuts: settings.disabledShortcuts.filter(
              (s) => s !== shortcut
            ),
            [shortcut]: keys,
          });
          // Build updated shortcuts with the NEW value for the changed shortcut
          const updatedShortcuts = {
            showScreenpipeShortcut: shortcut === "showScreenpipeShortcut" ? keys : settings.showScreenpipeShortcut,
            startRecordingShortcut: shortcut === "startRecordingShortcut" ? keys : settings.startRecordingShortcut,
            stopRecordingShortcut: shortcut === "stopRecordingShortcut" ? keys : settings.stopRecordingShortcut,
            startAudioShortcut: shortcut === "startAudioShortcut" ? keys : settings.startAudioShortcut,
            stopAudioShortcut: shortcut === "stopAudioShortcut" ? keys : settings.stopAudioShortcut,
            showChatShortcut: shortcut === "showChatShortcut" ? keys : settings.showChatShortcut,
            searchShortcut: shortcut === "searchShortcut" ? keys : settings.searchShortcut,
            starSessionShortcut: shortcut === "starSessionShortcut" ? keys : (settings.starSessionShortcut || ""),
            lockVaultShortcut: shortcut === "lockVaultShortcut" ? keys : (settings.lockVaultShortcut || ""),
          };
          await syncShortcuts(updatedShortcuts);

          if (reminderShortcutKeys.has(shortcut)) {
            try {
              await commands.refreshTrayMenu();
            } catch (e) {
              // Tray may not exist in some environments, that's ok.
            }
          }

          // Keep the visible reminder in sync when one of its displayed shortcuts changes.
          if (reminderShortcutKeys.has(shortcut)) {
            try {
              await commands.showShortcutReminder(updatedShortcuts.showScreenpipeShortcut);
            } catch (e) {
              // Window may not exist, that's ok
            }
          }
          break;
        default:
          throw new Error(`Invalid shortcut type: ${type}`);
      }
    } catch (error) {
      console.error("error updating shortcut", error);
      toast({
        title: ui("Error updating shortcut"),
        description:
          ui("Failed to register shortcut. Please try a different combination."),
        variant: "destructive",
      });
    }
  };

  const handleDisableShortcut = async () => {
    toast({
      title: ui("Shortcut disabled"),
      description: ui("{value1} disabled", { value1: shortcut.replace(/_/g, " ") }),
    });
    await updateSettings({
      disabledShortcuts: Array.from(
        new Set([...settings.disabledShortcuts, shortcut as Shortcut])
      ),
    });

    await syncShortcuts({
      showScreenpipeShortcut: settings.showScreenpipeShortcut,
      startRecordingShortcut: settings.startRecordingShortcut,
      stopRecordingShortcut: settings.stopRecordingShortcut,
      startAudioShortcut: settings.startAudioShortcut,
      stopAudioShortcut: settings.stopAudioShortcut,
      showChatShortcut: settings.showChatShortcut,
      searchShortcut: settings.searchShortcut,
      lockVaultShortcut: settings.lockVaultShortcut || "",
    });

    if (reminderShortcutKeys.has(shortcut)) {
      try {
        await commands.refreshTrayMenu();
      } catch (e) {
        // Tray may not exist in some environments, that's ok.
      }
    }

    if (reminderShortcutKeys.has(shortcut)) {
      try {
        await commands.showShortcutReminder(settings.showScreenpipeShortcut);
      } catch (e) {
        // Window may not exist, that's ok
      }
    }
  };

  const isValueEmpty = (v: string | undefined): boolean =>
    !v || v.trim() === "";

  const currentKeys = isValueEmpty(value)
    ? ["Unassigned"]
    : parseKeyboardShortcut(value || "").split("+");

  useEffect(() => {
    if (blocked) setIsRecording(false);
  }, [blocked]);

  const getShortcutState = (): ShortcutState => {
    if (blocked) return ShortcutState.DISABLED;
    if (isValueEmpty(value)) return ShortcutState.UNASSIGNED;
    return settings.disabledShortcuts.includes(shortcut as Shortcut)
      ? ShortcutState.DISABLED
      : ShortcutState.ENABLED;
  };

  return (
    <div className="flex items-center justify-between">
      <div className="space-y-1">
        <h4 className="font-medium">{title}</h4>
        <p className="text-sm text-muted-foreground">{description}</p>
        {blocked && <p className="text-sm text-muted-foreground">{ui("Disabled by your organization")}</p>}
      </div>
      <div className="flex items-center gap-4">
        <button
          disabled={blocked}
          data-shortcut-recording={isRecording ? "true" : undefined}
          onClick={() => {
            if (getShortcutState() === ShortcutState.DISABLED) return;
            setIsRecording(true);
          }}
          className={cn(
            "relative min-w-[140px] rounded-md border px-3 py-2 text-sm",
            "bg-muted/50 hover:bg-muted/70 transition-colors",
            "focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-ring",
            isRecording && "border-primary",
            (!value || getShortcutState() === ShortcutState.DISABLED) && "text-muted-foreground",
            getShortcutState() === ShortcutState.DISABLED && "opacity-50 cursor-not-allowed"
          )}
        >
          {isRecording ? (
            <span className="flex items-center justify-between gap-2 w-full">
              <span className="animate-pulse">Press keys...</span>
              <span
                role="button"
                onClick={(e) => { e.stopPropagation(); setIsRecording(false); }}
                className="text-muted-foreground hover:text-foreground transition-colors"
                title={ui("Cancel")}
              >
                <X className="h-3 w-3" />
              </span>
            </span>
          ) : getShortcutState() === ShortcutState.DISABLED ? (
            <span>Disabled</span>
          ) : (
            <span className="flex items-center justify-between gap-2">
              {currentKeys.map((key, i) => (
                <kbd
                  key={i}
                  className={cn(
                    "px-1 rounded",
                    value ? "bg-background/50" : "bg-transparent"
                  )}
                >
                  {key}
                </kbd>
              ))}
              <Pencil className="h-3 w-3 opacity-50" />
            </span>
          )}
        </button>

        <Switch
          checked={getShortcutState() === ShortcutState.ENABLED}
          disabled={blocked || getShortcutState() === ShortcutState.UNASSIGNED}
          onCheckedChange={async (checked) => {
            if (isRecording) setIsRecording(false);
            if (checked && value) {
              console.log("re-enabling shortcut", value);
              await handleEnableShortcut(value);
            } else {
              console.log("disabling shortcut", shortcut);
              await handleDisableShortcut();
            }
          }}
        />
      </div>
    </div>
  );
};

export default ShortcutRow;
