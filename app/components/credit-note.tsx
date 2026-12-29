import { Link } from "react-router";
import type { Credits } from "~/lib/credits";
import { MESSAGE_FORM, openMessageForm } from "~/lib/support-chat";

const link = "font-medium text-[hsl(var(--foreground))] underline underline-offset-4";

/** One sentence for an account that has 25 credits a month instead of 500, with what to do about it. */
export function CreditNote({ note }: { note: Credits["note"] }) {
  if (!note) return null;

  return (
    <p
      role="status"
      className="rounded-lg border border-[hsl(var(--border))] px-4 py-3 text-sm leading-relaxed text-[hsl(var(--muted-foreground))]"
    >
      {note === "device_used" ? (
        <>
          The 500 free credits of this device are on another account, so this one has 25 a month:{" "}
          <Link to="/sign-in" className={link}>sign in to the other account</Link> to use them, or{" "}
          <a href={MESSAGE_FORM} onClick={openMessageForm} className={link}>send us a message</a>{" "}
          if you do not have one.
        </>
      ) : (
        <>
          You have 25 credits a month for now, because we could not check this device. If you use an
          ad blocker, allow fingerprintiq.com and reload this page to get 500.
        </>
      )}
    </p>
  );
}
