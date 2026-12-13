"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { switchTeamAction } from "../actions";

type OtherTeam = {
  id: string;
  name: string;
  color: string;
  avatarEmoji: string;
  memberCount: number;
};

/**
 * "Switch team" for a player who joined the wrong team. Shown only while
 * the session is in the lobby; the server refuses the move once the
 * first question has started, so a stale screen can't sneak one in.
 */
export function TeamSwitcher({
  code,
  myTeamName,
  otherTeams,
  maxTeamSize,
  isLastMember,
  isCaptain,
}: {
  code: string;
  myTeamName: string;
  otherTeams: OtherTeam[];
  maxTeamSize: number | null;
  /** Leaving deletes the team: nobody else is in it. */
  isLastMember: boolean;
  isCaptain: boolean;
}) {
  const t = useTranslations("TeamSwitch");
  const tPlay = useTranslations("Play");
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [errorKey, setErrorKey] = useState<string | null>(null);
  const [pendingId, setPendingId] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();
  const busy = isPending || pendingId !== null;

  function switchTo(teamId: string) {
    setErrorKey(null);
    setPendingId(teamId);
    startTransition(async () => {
      const formData = new FormData();
      formData.set("teamId", teamId);
      let result: { errorKey: string } | { ok: true };
      try {
        result = await switchTeamAction(code, formData);
      } catch {
        // Network drop or server crash: say so instead of hanging.
        result = { errorKey: "generic" };
      }
      if ("errorKey" in result) {
        setPendingId(null);
        setErrorKey(result.errorKey);
        // The roster or the game moved on under us: show the fresh state.
        router.refresh();
        return;
      }
      // pendingId stays set ("Moving you…") and the panel stays open: the
      // page keys this component by team, so the refreshed lobby remounts
      // it closed with the new team, instead of flashing the old one.
      router.refresh();
    });
  }

  if (!open) {
    return (
      <Button
        type="button"
        variant="outline"
        className="h-11 w-full"
        onClick={() => {
          setErrorKey(null);
          setOpen(true);
        }}
      >
        {t("open")}
      </Button>
    );
  }

  return (
    <section className="space-y-3 rounded-lg border border-border bg-card p-4">
      <h2 className="font-heading text-lg uppercase tracking-wider">
        {t("title")}
      </h2>

      {otherTeams.length === 0 ? (
        <p className="rounded-md border border-dashed border-border px-4 py-6 text-center text-sm text-muted-foreground">
          {t("noOtherTeams")}
        </p>
      ) : (
        <ul className="space-y-2">
          {otherTeams.map((team) => {
            const isFull =
              maxTeamSize !== null && team.memberCount >= maxTeamSize;
            return (
              <li key={team.id}>
                <button
                  type="button"
                  onClick={() => switchTo(team.id)}
                  disabled={busy || isFull}
                  className="flex w-full items-center gap-3 rounded-md border border-border bg-background px-4 py-3 text-left transition-colors hover:border-foreground/30 hover:bg-muted/50 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  <span
                    aria-hidden
                    className="flex size-10 items-center justify-center rounded-full text-xl"
                    style={{ backgroundColor: team.color + "33" }}
                  >
                    {team.avatarEmoji}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-medium">
                      {team.name}
                    </span>
                    <span className="block text-xs text-muted-foreground">
                      {pendingId === team.id
                        ? t("switching")
                        : maxTeamSize !== null
                          ? tPlay("memberCountWithMax", {
                              count: team.memberCount,
                              max: maxTeamSize,
                            })
                          : tPlay("memberCount", { count: team.memberCount })}
                      {isFull && (
                        <span className="ml-2 rounded-full bg-foreground/10 px-2 py-0.5 text-[10px] uppercase tracking-widest">
                          {tPlay("teamFullBadge")}
                        </span>
                      )}
                    </span>
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      )}

      {otherTeams.length > 0 && isLastMember && (
        <p className="text-xs text-muted-foreground">
          {t("lastMemberHint", { team: myTeamName })}
        </p>
      )}
      {otherTeams.length > 0 && isCaptain && !isLastMember && (
        <p className="text-xs text-muted-foreground">{t("captainHint")}</p>
      )}

      {errorKey && (
        <p
          role="alert"
          className="rounded-md bg-destructive/10 px-3 py-2 text-xs text-destructive"
        >
          {t.has(`errors.${errorKey}`)
            ? t(`errors.${errorKey}` as "errors.generic")
            : t("errors.generic")}
        </p>
      )}

      <Button
        type="button"
        variant="ghost"
        className="w-full"
        disabled={busy}
        onClick={() => setOpen(false)}
      >
        {t("cancel")}
      </Button>
    </section>
  );
}
