import { Button } from "@www/ui/components/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@www/ui/components/dropdown-menu";
import { MoreHorizontal } from "lucide-react";
import type { ReactNode } from "react";

export interface MoreMenuItem {
  label: string;
  icon: ReactNode;
  disabled?: boolean;
  onSelect: () => void;
}

/** Less common actions on a record, behind a ⋯ button. */
export const MoreMenu = ({
  label,
  items,
  size = "icon-lg",
}: {
  /** What the actions are for, for the button's accessible name. */
  label: string;
  items: MoreMenuItem[];
  size?: "icon" | "icon-lg";
}) => (
  <DropdownMenu>
    <DropdownMenuTrigger
      render={
        <Button
          variant="ghost"
          size={size}
          aria-label={`More for ${label}`}
          className="text-muted-foreground"
        />
      }
    >
      <MoreHorizontal />
    </DropdownMenuTrigger>
    <DropdownMenuContent align="end" className="w-44">
      {items.map((item) => (
        <DropdownMenuItem
          key={item.label}
          disabled={item.disabled}
          onClick={() => {
            item.onSelect();
          }}
        >
          {item.icon} {item.label}
        </DropdownMenuItem>
      ))}
    </DropdownMenuContent>
  </DropdownMenu>
);
