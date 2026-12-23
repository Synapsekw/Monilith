"use client";

import { useId, useState, useTransition } from "react";
import { useForm } from "react-hook-form";
import { UserPlus } from "lucide-react";
import { PasswordField } from "@/components/auth/password-field";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type { ApprovalStatus } from "@/lib/platform/queries";
import {
  createUserAction,
  setUserPasswordAction,
} from "@/lib/platform/search-action";
import { showMutationSuccess } from "@/lib/ui/mutation-toast";

export function CreateUserDialog() {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button onClick={() => setOpen(true)}>
        <UserPlus />
        Create user
      </Button>
      {open && <TemporaryPasswordDialog onClose={() => setOpen(false)} />}
    </>
  );
}

type Target = { userId: string; email: string; approvalStatus: ApprovalStatus };

/** Mounted only while open so neither credentials nor reveal state survive dismissal. */
export function TemporaryPasswordDialog({
  target,
  onClose,
}: {
  target?: Target;
  onClose: () => void;
}) {
  const id = useId();
  const [pending, start] = useTransition();
  const [verified, setVerified] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const form = useForm<{ email: string; password: string }>();
  const submit = form.handleSubmit(({ email, password }) => {
    setError(null);
    // Match the sign-in form. Next dev logs plain Server Action arguments.
    const data = new FormData();
    data.set("password", password);
    if (!target) data.set("email", email);
    else if (verified) data.set("verifiedEmail", target.email);
    start(async () => {
      try {
        const result = target
          ? await setUserPasswordAction(target.userId, data)
          : await createUserAction(data);
        if (!result.ok) {
          setError(result.error);
          return;
        }
        onClose();
        showMutationSuccess(
          target ? "Temporary password set." : "User created and approved.",
          target && target.approvalStatus !== "approved"
            ? "Approve the account separately before the user can enter a workspace."
            : "Share the temporary password privately with the user.",
        );
      } catch {
        setError(
          "Couldn't confirm the result. Check the account in Users before trying again.",
        );
      }
    });
  });

  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open && !pending) onClose();
      }}
    >
      <DialogContent
        showCloseButton={!pending}
        className="max-h-[90dvh] overflow-y-auto sm:max-w-md"
      >
        <DialogHeader>
          <DialogTitle>
            {target ? "Set temporary password" : "Create user"}
          </DialogTitle>
          <DialogDescription className="wrap-anywhere">
            {target ? (
              <>
                This replaces the password for <strong>{target.email}</strong>.{" "}
                {target.approvalStatus !== "approved" &&
                  "Approve this account separately. "}
              </>
            ) : (
              "This approves the account without sending a confirmation email. "
            )}
            The user must change their password at first sign-in.
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={submit} className="space-y-4">
          <fieldset disabled={pending} className="min-w-0 space-y-4">
            {!target && (
              <div className="space-y-1.5">
                <Label htmlFor={id}>Email</Label>
                <Input
                  id={id}
                  type="email"
                  required
                  autoComplete="off"
                  placeholder="name@company.com"
                  {...form.register("email", {
                    onChange: () => setVerified(false),
                  })}
                />
              </div>
            )}
            <PasswordField
              id={id + "-password"}
              label="Temporary password"
              placeholder="At least 8 characters"
              registration={form.register("password", {
                required: "Enter a temporary password.",
                minLength: {
                  value: 8,
                  message: "Password must be at least 8 characters.",
                },
              })}
              error={form.formState.errors.password?.message}
            />
            {(!target || target.email) && (
              <label className="flex items-start gap-2 text-sm pointer-coarse:min-h-11">
                <input
                  type="checkbox"
                  className="accent-primary mt-0.5 size-4 shrink-0"
                  checked={verified}
                  required={!target}
                  onChange={(event) => setVerified(event.target.checked)}
                />
                {target
                  ? "I verified this address with the user. Confirm it if needed."
                  : "I verified this email address with the user."}
              </label>
            )}
          </fieldset>
          {error && (
            <p role="alert" className="text-destructive text-sm">
              {error}
            </p>
          )}
          <DialogFooter>
            <Button
              type="button"
              variant="ghost"
              disabled={pending}
              onClick={onClose}
            >
              Cancel
            </Button>
            <Button type="submit" disabled={pending || (!target && !verified)}>
              {pending ? "Saving…" : target ? "Set password" : "Create user"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
