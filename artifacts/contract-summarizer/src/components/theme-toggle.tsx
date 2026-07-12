import { Moon, Sun, Monitor, Check } from "lucide-react";
import { useTheme } from "next-themes";

import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";

const OPTIONS = [
  { value: "light", label: "Light", icon: Sun },
  { value: "dark", label: "Dark", icon: Moon },
  { value: "system", label: "System", icon: Monitor },
] as const;

export function ThemeToggle({ expanded = false }: { expanded?: boolean }) {
  // `theme` is the selected preference (light/dark/system); default to system
  // until the provider hydrates so the control never shows an undefined state.
  const { theme = "system", setTheme } = useTheme();

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          variant="ghost"
          size={expanded ? "sm" : "icon"}
          className={`text-sidebar-foreground/70 hover:text-sidebar-foreground ${
            expanded ? "w-full justify-start gap-3 px-3" : ""
          }`}
          aria-label="Toggle theme"
          data-testid="button-theme-toggle"
        >
          <span className="relative inline-flex h-4 w-4 shrink-0 items-center justify-center">
            <Sun className="h-4 w-4 rotate-0 scale-100 transition-all dark:-rotate-90 dark:scale-0" />
            <Moon className="absolute h-4 w-4 rotate-90 scale-0 transition-all dark:rotate-0 dark:scale-100" />
          </span>
          {expanded && <span className="whitespace-nowrap">Theme</span>}
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align={expanded ? "start" : "end"} side="top">
        {OPTIONS.map(({ value, label, icon: Icon }) => (
          <DropdownMenuItem
            key={value}
            onClick={() => setTheme(value)}
            data-testid={`theme-option-${value}`}
          >
            <Icon className="mr-2 h-4 w-4" />
            <span>{label}</span>
            {theme === value && <Check className="ml-auto h-4 w-4" />}
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
