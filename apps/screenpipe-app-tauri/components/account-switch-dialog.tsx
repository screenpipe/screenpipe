// screenpipe — AI that knows everything you've seen, said, or heard
// https://screenpipe.com

"use client";

import { useRef, useState } from "react";
import { emit } from "@tauri-apps/api/event";
import { Loader2 } from "lucide-react";
import { useGT } from "gt-react";
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { useToast } from "@/components/ui/use-toast";
import { accountLabel, type AccountSwitchRequest } from "@/lib/auth-deeplink";
import { useSettings } from "@/lib/hooks/use-settings";

interface AccountSwitchDialogProps {
  /** A switch waiting for the user's answer, or null when nothing is. */
  request: AccountSwitchRequest | null;
  /** Called once the request is confirmed, declined or failed. */
  onResolve: () => void;
}

/**
 * Asks before a sign-in deep link replaces the account that is signed in.
 * Nothing is signed in or out until the user chooses; declining, Escape and
 * the close button all leave the current account untouched.
 */
export function AccountSwitchDialog({
  request,
  onResolve,
}: AccountSwitchDialogProps) {
  const ui = useGT();
  const { toast } = useToast();
  const { settings, updateSettings, loadUser } = useSettings();
  const [switching, setSwitching] = useState(false);
  const switchingRef = useRef(false);

  const handleSwitch = async () => {
    if (!request || switchingRef.current) return;
    switchingRef.current = true;
    const { token, incoming } = request;
    setSwitching(true);
    const previousUser = settings.user;
    try {
      // loadUser only persists a token that matches the signed-in one, so
      // sign the current account out first, as the Logout button does.
      await updateSettings({ user: null as any });
      await loadUser(token);
      toast({
        title: ui("Switched account"),
        description: ui("Signed in as {value1}", {
          value1: accountLabel(incoming) ?? "",
        }),
      });
      // Same hand-off as the login callback: restart Pi with the new token
      // so it picks up the new account immediately.
      try {
        await emit("pi-reauth", { apiKey: token });
      } catch (e) {
        console.log("[account-switch] pi-reauth emit skipped:", e);
      }
    } catch (error) {
      const msg = error instanceof Error ? error.message : String(error);
      console.error("failed to switch account:", msg);
      if (previousUser) {
        try {
          await updateSettings({ user: previousUser });
        } catch (rollbackError) {
          console.error("failed to rollback user session:", rollbackError);
        }
      }
      toast({
        title: ui("Couldn't switch account"),
        description: msg || ui("Unknown error"),
        variant: "destructive",
      });
    } finally {
      switchingRef.current = false;
      setSwitching(false);
      onResolve();
    }
  };

  return (
    <AlertDialog
      open={!!request}
      onOpenChange={(open) => !open && !switching && onResolve()}
    >
      <AlertDialogContent
        className="max-w-lg"
        onEscapeKeyDown={(e) => switching && e.preventDefault()}
      >
        <AlertDialogHeader>
          <AlertDialogTitle className="text-sm">
            {ui("Switch screenpipe account?")}
          </AlertDialogTitle>
          <AlertDialogDescription className="text-xs">
            {ui(
              "A sign-in link wants to sign in with a different account. Switching signs the current account out on this device.",
            )}
          </AlertDialogDescription>
        </AlertDialogHeader>

        <dl className="my-2 grid grid-cols-[auto_1fr] gap-x-3 gap-y-1.5 text-xs">
          <dt className="text-muted-foreground">{ui("Signed in now")}</dt>
          <dd className="break-all">
            {(request && accountLabel(request.current)) || ui("Unknown account")}
          </dd>
          <dt className="text-muted-foreground">{ui("Sign-in link")}</dt>
          <dd className="break-all font-medium">
            {(request && accountLabel(request.incoming)) ||
              ui("Unknown account")}
          </dd>
        </dl>

        <AlertDialogFooter>
          <AlertDialogCancel className="text-xs" disabled={switching}>
            {ui("Keep current account")}
          </AlertDialogCancel>
          <Button
            type="button"
            className="text-xs"
            onClick={handleSwitch}
            disabled={switching}
          >
            {switching ? (
              <>
                <Loader2 className="h-3 w-3 animate-spin mr-1" />
                {ui("Switching...")}
              </>
            ) : (
              ui("Switch account")
            )}
          </Button>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
