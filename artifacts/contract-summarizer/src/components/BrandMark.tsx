import { ShieldCheck } from "lucide-react";
import { cn } from "@/lib/utils";

export function BrandMark({ compact = false, className }: { compact?: boolean; className?: string }) {
  return (
    <div className={cn("flex items-center gap-2.5 min-w-0", className)}>
      <div className="w-8 h-8 rounded-lg bg-sidebar-primary flex items-center justify-center shrink-0 shadow-sm">
        <ShieldCheck className="w-4 h-4 text-sidebar-primary-foreground" />
      </div>
      {!compact && (
        <div className="leading-tight min-w-0">
          <span className="font-bold text-[15px] text-white tracking-tight">LexSight</span>
          <span className="font-bold text-[15px] tracking-tight text-sidebar-primary"> AI</span>
        </div>
      )}
    </div>
  );
}
