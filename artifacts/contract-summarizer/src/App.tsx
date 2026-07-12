import { Switch, Route, Router as WouterRouter, Link, useLocation } from "wouter";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { Toaster } from "@/components/ui/toaster";
import { TooltipProvider } from "@/components/ui/tooltip";
import { ThemeProvider } from "@/components/theme-provider";
import { ThemeToggle } from "@/components/theme-toggle";
import { FileText, LayoutDashboard, ShieldCheck, ChevronRight } from "lucide-react";
import { useState } from "react";
import NotFound from "@/pages/not-found";
import Home from "@/pages/Home";
import Dashboard from "@/pages/Dashboard";
import ContractView from "@/pages/ContractView";

const queryClient = new QueryClient();

function Layout({ children }: { children: React.ReactNode }) {
  const [location] = useLocation();
  const [expanded, setExpanded] = useState(false);

  const navItems = [
    { href: "/", icon: FileText, label: "Upload & Analyze", testId: "link-home" },
    { href: "/dashboard", icon: LayoutDashboard, label: "Dashboard", testId: "link-dashboard" },
  ];

  return (
    <div className="min-h-screen w-full flex bg-background">
      <aside
        className="flex flex-col shrink-0 bg-sidebar border-r border-sidebar-border transition-all duration-200 ease-in-out"
        style={{ width: expanded ? 240 : 56 }}
      >
        {/* Wordmark / toggle row */}
        <div className="h-16 flex items-center border-b border-sidebar-border shrink-0 overflow-hidden">
          {expanded && (
            <div className="flex items-center gap-2.5 pl-5 flex-1 min-w-0">
              <div className="w-7 h-7 rounded-md bg-sidebar-primary flex items-center justify-center shrink-0">
                <ShieldCheck className="w-4 h-4 text-sidebar-primary-foreground" />
              </div>
              <div className="leading-none">
                <span className="font-bold text-[15px] text-white tracking-tight">LexSight</span>
                <span className="font-bold text-[15px] tracking-tight" style={{ color: "hsl(var(--sidebar-primary))" }}> AI</span>
              </div>
            </div>
          )}
          <button
            onClick={() => setExpanded((v) => !v)}
            className="flex items-center justify-center shrink-0 text-sidebar-foreground/60 hover:text-sidebar-foreground transition-colors"
            style={{ width: 56, height: 64 }}
            aria-label={expanded ? "Collapse sidebar" : "Expand sidebar"}
            data-testid="button-sidebar-toggle"
          >
            <ChevronRight
              className="w-4 h-4 transition-transform duration-200"
              style={{ transform: expanded ? "rotate(180deg)" : "rotate(0deg)" }}
            />
          </button>
        </div>

        {/* Nav */}
        <nav className="flex-1 px-2 py-4 flex flex-col gap-0.5 overflow-hidden">
          {expanded && (
            <p className="text-[10px] font-semibold uppercase tracking-widest text-sidebar-foreground/40 px-2 mb-2 whitespace-nowrap">Menu</p>
          )}
          {navItems.map(({ href, icon: Icon, label, testId }) => {
            const active = location === href;
            return (
              <Link
                key={href}
                href={href}
                className={`flex items-center rounded-md text-sm transition-colors ${
                  expanded ? "gap-3 px-3 py-2" : "justify-center py-2"
                } ${
                  active
                    ? "bg-sidebar-accent text-sidebar-accent-foreground font-medium"
                    : "text-sidebar-foreground hover:bg-sidebar-accent hover:text-sidebar-accent-foreground"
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

        {/* Theme switcher */}
        <div
          className={`mt-auto border-t border-sidebar-border py-3 ${
            expanded ? "px-2" : "flex justify-center"
          }`}
        >
          <ThemeToggle expanded={expanded} />
        </div>

        {/* Footer */}
        {expanded && (
          <div className="px-5 py-4 border-t border-sidebar-border">
            <p className="text-[11px] text-sidebar-foreground/40 leading-relaxed whitespace-nowrap">
              Powered by Claude AI.<br />Not a substitute for legal advice.
            </p>
          </div>
        )}
      </aside>

      <main className="flex-1 flex flex-col h-screen overflow-y-auto bg-background">
        {children}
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
        <Route component={NotFound} />
      </Switch>
    </Layout>
  );
}

function App() {
  return (
    <ThemeProvider attribute="class" defaultTheme="system" enableSystem disableTransitionOnChange>
      <QueryClientProvider client={queryClient}>
        <TooltipProvider>
          <WouterRouter base={import.meta.env.BASE_URL.replace(/\/$/, "")}>
            <Router />
          </WouterRouter>
          <Toaster />
        </TooltipProvider>
      </QueryClientProvider>
    </ThemeProvider>
  );
}

export default App;
