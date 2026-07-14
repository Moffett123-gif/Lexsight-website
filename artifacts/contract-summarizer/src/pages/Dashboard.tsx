import { useLocation } from "wouter";
import { motion } from "framer-motion";
import { FileText, AlertTriangle, ShieldCheck, TrendingUp, ChevronRight } from "lucide-react";
import { useGetContractStats } from "@workspace/api-client-react";
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  ResponsiveContainer,
  Cell,
} from "recharts";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";

const RISK_COLORS: Record<string, string> = {
  low: "#22c55e",
  medium: "#f59e0b",
  high: "#f97316",
  critical: "#dc2626",
};

const RISK_BADGE: Record<string, string> = {
  low: "bg-emerald-100 text-emerald-800 border-emerald-200",
  medium: "bg-amber-100 text-amber-800 border-amber-200",
  high: "bg-orange-100 text-orange-800 border-orange-200",
  critical: "bg-red-100 text-red-800 border-red-200",
};

function StatCard({ label, value, icon: Icon, sub }: { label: string; value: string | number; icon: React.ElementType; sub?: string }) {
  return (
    <div className="card-elevated rounded-xl p-5 flex items-start gap-4 hover:shadow-md transition-shadow">
      <div className="w-11 h-11 rounded-lg bg-primary/10 flex items-center justify-center shrink-0">
        <Icon className="w-5 h-5 text-primary" />
      </div>
      <div>
        <p className="text-2xl font-bold text-foreground" data-testid={`stat-${label.toLowerCase().replace(/ /g, "-")}`}>{value}</p>
        <p className="text-sm text-muted-foreground">{label}</p>
        {sub && <p className="text-xs text-muted-foreground mt-0.5">{sub}</p>}
      </div>
    </div>
  );
}

export default function Dashboard() {
  const [, navigate] = useLocation();
  const { data: stats, isLoading } = useGetContractStats();

  const chartData = stats
    ? [
        { name: "Low", value: stats.riskDistribution.low, color: RISK_COLORS.low },
        { name: "Medium", value: stats.riskDistribution.medium, color: RISK_COLORS.medium },
        { name: "High", value: stats.riskDistribution.high, color: RISK_COLORS.high },
        { name: "Critical", value: stats.riskDistribution.critical, color: RISK_COLORS.critical },
      ]
    : [];

  if (isLoading) {
    return (
      <div className="flex-1 p-8 space-y-6 max-w-5xl mx-auto w-full">
        <Skeleton className="h-8 w-48" />
        <div className="grid grid-cols-3 gap-4">
          {[1, 2, 3].map((i) => <Skeleton key={i} className="h-24 rounded-lg" />)}
        </div>
        <div className="grid grid-cols-2 gap-6">
          <Skeleton className="h-64 rounded-lg" />
          <Skeleton className="h-64 rounded-lg" />
        </div>
      </div>
    );
  }

  if (!stats) return null;

  const avgRisk = Math.round(stats.averageRiskScore);
  const riskLevelFromScore = avgRisk >= 76 ? "critical" : avgRisk >= 51 ? "high" : avgRisk >= 26 ? "medium" : "low";

  return (
    <div className="flex-1 px-6 sm:px-8 py-10 sm:py-12 max-w-5xl mx-auto w-full">
      <motion.div initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.35 }}>
        <div className="mb-8">
          <h1 className="text-3xl font-bold text-foreground tracking-tight" data-testid="heading-dashboard">Dashboard</h1>
          <p className="text-muted-foreground text-base mt-2">Overview of contracts analyzed through LexSight AI.</p>
        </div>

        {/* Stats row */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 mb-8">
          <StatCard
            label="Contracts Analyzed"
            value={stats.totalContracts}
            icon={FileText}
          />
          <StatCard
            label="Average Risk Score"
            value={avgRisk > 0 ? `${avgRisk}/100` : "—"}
            icon={TrendingUp}
            sub={avgRisk > 0 ? `Overall ${riskLevelFromScore} risk` : "No contracts yet"}
          />
          <StatCard
            label="Total Red Flags"
            value={stats.totalRedFlags}
            icon={AlertTriangle}
            sub={stats.totalContracts > 0 ? `${(stats.totalRedFlags / stats.totalContracts).toFixed(1)} avg per contract` : undefined}
          />
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 mb-8">
          {/* Risk Distribution Chart */}
          <div className="card-elevated rounded-xl p-6" data-testid="chart-risk-distribution">
            <h2 className="text-sm font-semibold text-foreground mb-1">Risk Distribution</h2>
            <p className="text-xs text-muted-foreground mb-5">Contracts by risk level</p>
            {stats.totalContracts === 0 ? (
              <div className="flex flex-col items-center justify-center h-40 text-muted-foreground">
                <ShieldCheck className="w-8 h-8 mb-2 opacity-40" />
                <p className="text-sm">No data yet</p>
              </div>
            ) : (
              <ResponsiveContainer width="100%" height={180}>
                <BarChart data={chartData} barSize={32}>
                  <XAxis dataKey="name" axisLine={false} tickLine={false} tick={{ fontSize: 12, fill: "hsl(var(--muted-foreground))" }} />
                  <YAxis axisLine={false} tickLine={false} tick={{ fontSize: 12, fill: "hsl(var(--muted-foreground))" }} allowDecimals={false} />
                  <Tooltip
                    contentStyle={{
                      background: "hsl(var(--card))",
                      border: "1px solid hsl(var(--border))",
                      borderRadius: "6px",
                      fontSize: 13,
                      color: "hsl(var(--foreground))",
                    }}
                    cursor={{ fill: "hsl(var(--accent))" }}
                    formatter={(value: number) => [value, "Contracts"]}
                  />
                  <Bar dataKey="value" radius={[4, 4, 0, 0]}>
                    {chartData.map((entry) => (
                      <Cell key={entry.name} fill={entry.color} />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            )}
          </div>

          {/* Risk breakdown numbers */}
          <div className="card-elevated rounded-xl p-6">
            <h2 className="text-sm font-semibold text-foreground mb-1">By Risk Level</h2>
            <p className="text-xs text-muted-foreground mb-5">Count and proportion of each risk tier</p>
            <div className="space-y-3">
              {(["critical", "high", "medium", "low"] as const).map((level) => {
                const count = stats.riskDistribution[level];
                const pct = stats.totalContracts > 0 ? Math.round((count / stats.totalContracts) * 100) : 0;
                return (
                  <div key={level} className="flex items-center gap-3" data-testid={`risk-row-${level}`}>
                    <div className="w-2 h-2 rounded-full shrink-0" style={{ background: RISK_COLORS[level] }} />
                    <span className="text-sm text-muted-foreground capitalize w-16">{level}</span>
                    <div className="flex-1 h-1.5 bg-muted rounded-full overflow-hidden">
                      <motion.div
                        initial={{ width: 0 }}
                        animate={{ width: `${pct}%` }}
                        transition={{ duration: 0.6, delay: 0.2 }}
                        className="h-full rounded-full"
                        style={{ background: RISK_COLORS[level] }}
                      />
                    </div>
                    <span className="text-sm font-medium text-foreground w-8 text-right">{count}</span>
                  </div>
                );
              })}
            </div>
          </div>
        </div>

        {/* Recent contracts */}
        {stats.recentContracts.length > 0 && (
          <div>
            <h2 className="text-sm font-semibold text-muted-foreground uppercase tracking-wider mb-3">Recent Contracts</h2>
            <div className="card-elevated rounded-xl overflow-hidden">
              {stats.recentContracts.map((contract, idx) => (
                <motion.div
                  key={contract.id}
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  transition={{ delay: idx * 0.06 }}
                  className={`flex items-center gap-4 px-5 py-4 cursor-pointer hover:bg-accent/40 transition-colors ${idx > 0 ? "border-t border-border" : ""}`}
                  onClick={() => navigate(`/contracts/${contract.id}`)}
                  data-testid={`row-contract-${contract.id}`}
                >
                  <FileText className="w-4 h-4 text-muted-foreground shrink-0" />
                  <div className="flex-1 min-w-0">
                    <p className="text-sm font-medium text-foreground truncate">{contract.filename}</p>
                    <p className="text-xs text-muted-foreground">{new Date(contract.uploadedAt).toLocaleDateString()}</p>
                  </div>
                  <div className="flex items-center gap-3 shrink-0">
                    {contract.riskScore !== null && (
                      <span className="text-sm font-mono font-medium text-muted-foreground">{contract.riskScore}/100</span>
                    )}
                    {contract.riskLevel && (
                      <Badge className={`text-xs capitalize border ${RISK_BADGE[contract.riskLevel]}`}>
                        {contract.riskLevel}
                      </Badge>
                    )}
                    <span className="text-xs text-muted-foreground">{contract.redFlags.length} flags</span>
                    <ChevronRight className="w-4 h-4 text-muted-foreground" />
                  </div>
                </motion.div>
              ))}
            </div>
          </div>
        )}

        {stats.totalContracts === 0 && (
          <div className="text-center py-16 card-elevated rounded-xl">
            <ShieldCheck className="w-12 h-12 text-primary/40 mx-auto mb-4" />
            <p className="text-foreground font-medium">No contracts analyzed yet</p>
            <p className="text-muted-foreground text-sm mt-1 max-w-sm mx-auto">
              Upload your first agreement to see risk scores, red flags, and key dates.
            </p>
            <Button className="mt-5" onClick={() => navigate("/")} data-testid="button-go-upload">
              Upload a contract
            </Button>
          </div>
        )}
      </motion.div>
    </div>
  );
}
