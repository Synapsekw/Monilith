"use client";

import { useState } from "react";
import type { UseFormRegisterReturn } from "react-hook-form";
import { Eye, EyeOff } from "lucide-react";
import { FieldStatus, useFieldStatus } from "@/components/ui/field-status";
import { Label } from "@/components/ui/label";
import {
  InputGroup,
  InputGroupAddon,
  InputGroupButton,
  InputGroupInput,
} from "@/components/ui/input-group";

/**
 * A password input with its own reveal/hide toggle. Each instance owns its
 * visibility, so revealing one field never exposes another. The icon button is
 * labelled per field (`Show/Hide <label>`) for screen readers.
 */
export function PasswordField({
  id,
  label,
  placeholder,
  autoComplete = "new-password",
  registration,
  error,
}: {
  id: string;
  label: string;
  placeholder?: string;
  /** Sign-in passes "current-password". */
  autoComplete?: string;
  registration: UseFormRegisterReturn;
  error?: string;
}) {
  const [visible, setVisible] = useState(false);
  // Ties the validation message to this field's input as its accessible
  // description — the reveal toggle beside it is a separate control and must
  // not inherit the error.
  const status = useFieldStatus(error);
  return (
    <div className="space-y-1.5">
      <Label htmlFor={id}>{label}</Label>
      <InputGroup>
        <InputGroupInput
          id={id}
          type={visible ? "text" : "password"}
          autoComplete={autoComplete}
          placeholder={placeholder}
          {...status.controlProps}
          {...registration}
        />
        <InputGroupAddon align="inline-end">
          <InputGroupButton
            type="button"
            size="icon-xs"
            aria-pressed={visible}
            onClick={() => setVisible((v) => !v)}
          >
            {visible ? <EyeOff /> : <Eye />}
            {/* Text, not aria-label: "Password" must find the field alone. */}
            <span className="sr-only">
              {visible ? `Hide ${label}` : `Show ${label}`}
            </span>
          </InputGroupButton>
        </InputGroupAddon>
      </InputGroup>
      <FieldStatus field={status} />
    </div>
  );
}
