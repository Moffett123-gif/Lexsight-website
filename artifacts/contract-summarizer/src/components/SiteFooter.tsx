import { Link } from "wouter";

export function SiteFooter() {
  return (
    <footer className="mt-auto border-t border-border/80 bg-card/40 px-8 py-6">
      <div className="max-w-5xl mx-auto flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 text-xs text-muted-foreground">
        <div className="flex flex-col gap-2">
          <p>
            <span className="font-semibold text-foreground">LexSight AI</span>
            <span className="mx-1.5 text-border">·</span>
            <a
              href="https://www.lexsight.net"
              className="hover:text-primary transition-colors"
              target="_blank"
              rel="noopener noreferrer"
            >
              LexSight.net
            </a>
          </p>
          <p className="flex flex-wrap gap-x-3 gap-y-1">
            <Link href="/privacy" className="hover:text-primary transition-colors">
              Privacy Policy
            </Link>
            <Link href="/delete-account" className="hover:text-primary transition-colors">
              Delete account
            </Link>
          </p>
        </div>
        <p className="max-w-md leading-relaxed">
          For informational purposes only. Not legal advice. Always consult a qualified attorney for binding decisions.
        </p>
      </div>
    </footer>
  );
}
