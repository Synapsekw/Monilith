"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Plus } from "lucide-react";
import { toast } from "sonner";
import { attempt } from "@/lib/actions/attempt";
import { createPortfolio } from "@/lib/portfolios/actions";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { useFieldStatus } from "@/components/ui/field-status";
import { useRestoreFocusAfterPending } from "@/lib/hooks/use-restore-focus-after-pending";
import { BoardPicker, boardNames } from "./BoardPicker";
import { PortfolioFields } from "./PortfolioFields";

export function NewPortfolioDialog({
  boards,
  orgName,
}: {
  /** Boards of the organization the portfolio is created in. */
  boards: { id: string; name: string }[];
  /** Named only when the person belongs to several organizations. */
  orgName?: string;
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [chosen, setChosen] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();
  const nameStatus = useFieldStatus(error);
  // Only the failure path keeps this dialog mounted — which is exactly when
  // the submit button needs to reclaim the focus its own `disabled` dropped.
  const submitRef = useRestoreFocusAfterPending<HTMLButtonElement>(isPending);

  function onOpenChange(next: boolean) {
    if (isPending) return;
    setOpen(next);
    if (next) return;
    setName("");
    setDescription("");
    setChosen([]);
    setError(null);
  }

  function submit() {
    if (!name.trim()) {
      setError("Give the portfolio a name.");
      document.getElementById("new-portfolio-name")?.focus();
      return;
    }
    setError(null);
    startTransition(async () => {
      const res = await attempt(
        createPortfolio({
          name,
          description,
          boardIds: chosen,
        }),
      );
      if (!res.ok) {
        setError(res.error);
        return;
      }
      const { portfolio, notAdded, descriptionLost } = res.data;
      setOpen(false);
      const lost = [
        notAdded.length > 0
          ? `Not added: ${boardNames(
              notAdded.map((f) => f.boardId),
              boards,
            )}.`
          : null,
        descriptionLost ? "The description was not saved." : null,
      ].filter(Boolean);
      if (lost.length > 0)
        toast.error(`Created "${portfolio.name}". ${lost.join(" ")}`);
      // push only: createPortfolio's revalidatePath already invalidated the
      // client's cached routes; the push fetches the new portfolio fresh.
      router.push(`/portfolios/${portfolio.id}`);
    });
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogTrigger asChild>
        <Button type="button" size="sm">
          <Plus className="size-4" aria-hidden />
          New portfolio
        </Button>
      </DialogTrigger>
      <DialogContent className="max-h-[calc(100dvh-2rem)] overflow-y-auto sm:max-w-md">
        <DialogHeader>
          <DialogTitle>New portfolio</DialogTitle>
          <DialogDescription>
            Name it, then pick boards. You can add more later.
            {orgName ? ` It is created in ${orgName}.` : ""}
          </DialogDescription>
        </DialogHeader>
        <form
          noValidate
          className="flex min-w-0 flex-col gap-4"
          onSubmit={(e) => {
            e.preventDefault();
            submit();
          }}
        >
          <PortfolioFields
            prefix="new-portfolio"
            name={name}
            description={description}
            onName={setName}
            onDescription={setDescription}
            nameStatus={nameStatus}
          />
          {boards.length > 0 ? (
            <BoardPicker boards={boards} chosen={chosen} onChange={setChosen} />
          ) : null}
          <DialogFooter>
            <Button ref={submitRef} type="submit" disabled={isPending}>
              {isPending ? "Creating…" : "Create portfolio"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
