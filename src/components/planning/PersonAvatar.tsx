import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import {
  memberLabel,
  memberLabelInitials,
  UNKNOWN_MEMBER,
} from "@/lib/ui/member-label";
import { cn } from "@/lib/utils";

export type PlanningPerson = {
  fullName: string | null;
  email?: string | null;
  avatarUrl: string | null;
};

/** A person as a 24px avatar, with their name beside it when `named`. */
export function PersonAvatar({
  person,
  named = false,
  className,
}: {
  person: PlanningPerson | null;
  named?: boolean;
  className?: string;
}) {
  const name = person ? memberLabel(person) : UNKNOWN_MEMBER;
  return (
    <span className={cn("inline-flex min-w-0 items-center gap-2", className)}>
      <Avatar
        className="border-border size-6 border"
        {...(named
          ? { "aria-hidden": true }
          : { role: "img", "aria-label": name, title: name })}
      >
        {person?.avatarUrl ? (
          <AvatarImage src={person.avatarUrl} alt="" />
        ) : null}
        <AvatarFallback className="bg-surface-muted text-muted-foreground text-3xs font-semibold">
          {person ? memberLabelInitials(person) : "?"}
        </AvatarFallback>
      </Avatar>
      {named ? (
        <span className="text-muted-foreground truncate text-xs">{name}</span>
      ) : null}
    </span>
  );
}
