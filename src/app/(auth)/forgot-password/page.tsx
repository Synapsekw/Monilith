import Link from "next/link";
import { ForgotPasswordForm } from "@/components/auth/forgot-password-form";

export const metadata = { title: "Reset your password" };

export default function ForgotPasswordPage() {
  return (
    <ForgotPasswordForm
      footer={
        <p className="text-muted-foreground text-center text-sm">
          Remembered it?{" "}
          <Link
            href="/login"
            className="text-foreground inline-flex items-center font-medium underline-offset-4 hover:underline pointer-coarse:min-h-11"
          >
            Back to sign in
          </Link>
        </p>
      }
    />
  );
}
