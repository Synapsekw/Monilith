import { PlanningField } from "@/components/planning/fields";
import {
  FieldStatus,
  type FieldStatusState,
} from "@/components/ui/field-status";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";

/** Name and description, shared by the create and edit dialogs. */
export function PortfolioFields({
  prefix,
  name,
  description,
  onName,
  onDescription,
  nameStatus,
}: {
  prefix: string;
  name: string;
  description: string;
  onName: (value: string) => void;
  onDescription: (value: string) => void;
  nameStatus: FieldStatusState;
}) {
  return (
    <>
      <div className="flex flex-col gap-1.5">
        <PlanningField id={`${prefix}-name`} label="Name">
          <Input
            id={`${prefix}-name`}
            className="pointer-coarse:h-11"
            value={name}
            onChange={(e) => onName(e.target.value)}
            placeholder="Customer portal launch"
            maxLength={100}
            autoFocus
            {...nameStatus.controlProps}
          />
        </PlanningField>
        <FieldStatus field={nameStatus} />
      </div>
      <PlanningField id={`${prefix}-description`} label="Description">
        <Textarea
          id={`${prefix}-description`}
          rows={2}
          value={description}
          onChange={(e) => onDescription(e.target.value)}
          placeholder="Optional. What belongs in here?"
          maxLength={500}
        />
      </PlanningField>
    </>
  );
}
