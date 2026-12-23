import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";

/** Only display provider metadata here. Never pass the draft key. */
export function AiKeyConfirmation({
  children,
  provider,
  operation,
  onConfirm,
}: {
  children: React.ReactElement;
  provider: string;
  operation: "save-org" | "remove-org" | "remove-personal";
  onConfirm: () => void;
}) {
  const saving = operation === "save-org";
  const scope = operation === "remove-personal" ? "personal" : "organization";
  return (
    <AlertDialog>
      <AlertDialogTrigger asChild>{children}</AlertDialogTrigger>
      <AlertDialogContent className="[overflow-wrap:anywhere]">
        <AlertDialogHeader>
          <AlertDialogTitle>
            {saving ? "Save" : "Remove"} the {provider} {scope} key?
          </AlertDialogTitle>
          <AlertDialogDescription>
            {saving
              ? `Monolith will send this key to ${provider} for validation and save it for your organization if it works.`
              : operation === "remove-org"
                ? "Anyone using this shared key will lose access to AI until another key or mode is configured."
                : `You’ll need to add a key again to use ${provider} with your account.`}
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>Cancel</AlertDialogCancel>
          <AlertDialogAction
            variant={saving ? "default" : "destructive"}
            onClick={onConfirm}
          >
            {saving ? "Validate & save" : "Remove key"}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
