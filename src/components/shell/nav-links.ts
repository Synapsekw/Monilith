import {
  BarChart3,
  Clock,
  FileText,
  FolderKanban,
  Gauge,
  ListTodo,
  Target,
  Trash2,
} from "lucide-react";
import type { ComponentType } from "react";
import { AskAiMark } from "@/components/brand/ask-ai-mark";

/**
 * The app's top-level pages, in sidebar order. The sidebar and the command
 * palette both read this list, so a page added here is reachable from both.
 */
export type NavLink = {
  label: string;
  href: string;
  icon: ComponentType<{ className?: string }>;
  /** Still offered to an org guest. Opt-in: a new link is hidden from guests
   *  until someone decides it is safe to show them. */
  guestVisible?: boolean;
};

export const TOP: NavLink[] = [
  { label: "My Work", href: "/my-work", icon: ListTodo },
  { label: "Ask", href: "/ask", icon: AskAiMark },
];
export const PLANNING: NavLink[] = [
  // The folder gallery. It is the ONLY surface that lists unfiled dashboards,
  // and deleting `DashboardsNav` left it reachable from nowhere but ⌘K — which
  // mobile has no equivalent of at all.
  {
    label: "Folders",
    href: "/dashboards",
    icon: FolderKanban,
    guestVisible: true,
  },
  { label: "Goals", href: "/goals", icon: Target },
  { label: "Portfolios", href: "/portfolios", icon: BarChart3 },
  { label: "Reports", href: "/reports", icon: FileText },
  { label: "Workload", href: "/workload", icon: Gauge },
];
export const FOOTER: NavLink[] = [
  { label: "My Time", href: "/time", icon: Clock },
  { label: "Trash", href: "/boards#archived", icon: Trash2 },
];
