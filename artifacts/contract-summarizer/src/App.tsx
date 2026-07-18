import { Switch, Route, Router as WouterRouter, Link, useLocation } from "wouter";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { Toaster } from "@/components/ui/toaster";
import { TooltipProvider } from "@/components/ui/tooltip";
import { FileText, LayoutDashboard, ChevronLeft } from "lucide-react";
import { useEffect, useState } from "react";
import NotFound from "@/pages/not-found";
import Home from "@/pages/Home";
import Dashboard from "@/pages/Dashboard";
import ContractView from "@/pages/ContractView";
import Privacy from "@/pages/Privacy";
import { SiteFooter } from "@/components/SiteFooter";
import { BrandMark } from "@/components/BrandMark";

const queryClient = new QueryClient();

function useSidebarExpanded() {
  const [expanded, setExpanded] = useState(false);

  useEffect(() => {
    const mq = window.matchMedia("(min-width: 1024px)");
    setExpanded(mq.matches);
    const onChange = () => setExpanded(mq.matches);
    mq.addEventListener("change", onChange);
    return () => mq.removeEventListener("change", onChange);
  }, []);

  return [expanded, setExpanded] as const;
}

function Layout({ children }: { children: React.ReactNode }) {
  const [location] = useLocation();
  const [expanded, setExpanded] = useSidebarExpanded();

  const navItems = [
    { href: "/", icon: FileText, label: "Upload & Analyze", testId: "link-home" },
    { href: "/dashboard", icon: LayoutDashboard, label: "Dashboard", testId: "link-dashboard" },
  ];

  return (
    <div className="min-h-screen w-full flex bg-background">
      <aside
        className="flex flex-col shrink-0 bg-sidebar border-r border-sidebar-border transition-[width] duration-200 ease-in-out"
        style={{ width: expanded ? 248 : 64 }}
      >
        <div className="h-16 flex items-center border-b border-sidebar-border shrink-0 overflow-hidden px-2">
          <div className={`flex items-center flex-1 min-w-0 ${expanded ? "pl-3" : "justify-center"}`}>
            <BrandMark compact={!expanded} />
          </div>
          <button
            onClick={() => setExpanded((v) => !v)}
            className="flex items-center justify-center shrink-0 w-9 h-9 rounded-md text-sidebar-foreground/60 hover:text-sidebar-foreground hover:bg-sidebar-accent transition-colors"
            aria-label={expanded ? "Collapse sidebar" : "Expand sidebar"}
            data-testid="button-sidebar-toggle"
          >
            <ChevronLeft
              className="w-4 h-4 transition-transform duration-200"
              style={{ transform: expanded ? "rotate(0deg)" : "rotate(180deg)" }}
            />
          </button>
        </div>

        <nav className="flex-1 px-2 py-4 flex flex-col gap-1 overflow-hidden">
          {expanded && (
            <p className="text-[10px] font-semibold uppercase tracking-widest text-sidebar-foreground/45 px-3 mb-2 whitespace-nowrap">
              Menu
            </p>
          )}
          {navItems.map(({ href, icon: Icon, label, testId }) => {
            const active =
              href === "/" ? location === "/" : location === href || location.startsWith(`${href}/`);
            return (
              <Link
                key={href}
                href={href}
                className={`flex items-center rounded-lg text-sm transition-colors ${
                  expanded ? "gap-3 px-3 py-2.5" : "justify-center py-2.5"
                } ${
                  active
                    ? "bg-sidebar-accent text-sidebar-accent-foreground font-medium shadow-sm"
                    : "text-sidebar-foreground/85 hover:bg-sidebar-accent/80 hover:text-sidebar-accent-foreground"
                }`}
                title={!expanded ? label : undefined}
                data-testid={testId}
              >
                <Icon className="w-4 h-4 shrink-0" />
                {expanded && <span className="whitespace-nowrap">{label}</span>}
              </Link>
            );
          })}
        </nav>

        <div className={`border-t border-sidebar-border px-3 py-4 ${expanded ? "" : "flex justify-center"}`}>
          {expanded ? (
            <p className="text-[11px] text-sidebar-foreground/50 leading-relaxed">
              AI contract analysis powered by Claude.
              <br />
              Not a substitute for legal advice.
            </p>
          ) : (
            <div className="w-2 h-2 rounded-full bg-sidebar-primary/80" title="LexSight AI" />
          )}
        </div>
      </aside>

      <main className="flex-1 flex flex-col min-h-screen overflow-y-auto page-surface">
        <div className="flex-1 flex flex-col">{children}</div>
        <SiteFooter />
      </main>
    </div>
  );
}

function Router() {
  return (
    <Layout>
      <Switch>
        <Route path="/" component={Home} />
        <Route path="/dashboard" component={Dashboard} />
        <Route path="/contracts/:id" component={ContractView} />
        <Route path="/privacy" component={Privacy} />
        <Route path="/privacy-policy" component={Privacy} />
        <Route component={NotFound} />
      </Switch>
    </Layout>
  );
}

function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <TooltipProvider>
        <WouterRouter base={import.meta.env.BASE_URL.replace(/\/$/, "")}>
          <Router />
        </WouterRouter>
        <Toaster />
      </TooltipProvider>
    </QueryClientProvider>
  );
}

export default App;
