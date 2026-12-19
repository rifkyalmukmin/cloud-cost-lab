// Empty base uses the Next.js rewrite, so the browser stays on the same origin.
const API_BASE = (process.env.NEXT_PUBLIC_API_URL || "").replace(/\/$/, "");

export interface CostSummary {
  current_month_cost: number;
  previous_month_cost: number;
  mom_change_percent: number;
  average_daily_cost: number;
  projected_month_cost: number;
  month_length: number;
  potential_savings: number;
  currency: string;
  data_freshness: string;
  freshness_status: string;
  snapshot_label: string;
}

export interface DailyCost {
  date: string;
  cost: number;
  net_cost: number;
}

export interface CostTrendResponse {
  daily_costs: DailyCost[];
  period_start: string;
  period_end: string;
  total_cost: number;
}

export interface CostByDimension {
  dimension: string;
  value: string;
  total_cost: number;
  net_cost: number;
  percentage: number;
}

export interface CostBreakdownResponse {
  breakdown: CostByDimension[];
  total_cost: number;
  period_start: string;
  period_end: string;
}

export interface CostExplorerFilters {
  service: string | null;
  project: string | null;
  environment: string | null;
}

export interface CostExplorerOptions {
  services: string[];
  projects: string[];
  environments: string[];
}

export interface CostExplorerResponse {
  reference_date: string;
  snapshot_label: string;
  period_start: string;
  period_end: string;
  previous_period_start: string;
  previous_period_end: string;
  day_count: number;
  days_with_data: number;
  previous_days_with_data: number;
  total_cost: number;
  previous_period_cost: number;
  change_amount: number | null;
  change_percent: number | null;
  average_daily_cost: number | null;
  previous_average_daily_cost: number | null;
  currency: string;
  filters: CostExplorerFilters;
  options: CostExplorerOptions;
  daily_costs: DailyCost[];
  by_service: CostBreakdownResponse;
  by_project: CostBreakdownResponse;
  by_environment: CostBreakdownResponse;
}

export interface CostExplorerQuery {
  start_date?: string;
  end_date?: string;
  service?: string;
  project?: string;
  environment?: string;
}

export class ApiError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
    this.name = "ApiError";
  }
}

async function fetchApi<T>(path: string, signal?: AbortSignal): Promise<T> {
  const res = await fetch(`${API_BASE}${path}`, {
    cache: "no-store",
    signal,
  });

  if (!res.ok) {
    throw new ApiError(res.status, `API error: ${res.status} ${res.statusText}`);
  }

  return res.json();
}

export interface CostQueryParams {
  start_date?: string;
  end_date?: string;
  reference_date?: string;
}

function costQueryString(params?: CostQueryParams): string {
  if (!params) {
    return "";
  }
  const searchParams = new URLSearchParams();
  if (params.start_date) {
    searchParams.set("start_date", params.start_date);
  }
  if (params.end_date) {
    searchParams.set("end_date", params.end_date);
  }
  if (params.reference_date) {
    searchParams.set("reference_date", params.reference_date);
  }
  const qs = searchParams.toString();
  return qs ? `?${qs}` : "";
}

export async function getCostSummary(
  params?: Pick<CostQueryParams, "reference_date">,
): Promise<CostSummary> {
  return fetchApi<CostSummary>(`/api/cost${costQueryString(params)}`);
}

export async function getCostTrend(
  params?: Pick<CostQueryParams, "start_date" | "end_date">,
): Promise<CostTrendResponse> {
  return fetchApi<CostTrendResponse>(`/api/cost/trend${costQueryString(params)}`);
}

export async function getCostByService(
  params?: Pick<CostQueryParams, "start_date" | "end_date">,
): Promise<CostBreakdownResponse> {
  return fetchApi<CostBreakdownResponse>(`/api/cost/by-service${costQueryString(params)}`);
}

export async function getCostByProject(
  params?: Pick<CostQueryParams, "start_date" | "end_date">,
): Promise<CostBreakdownResponse> {
  return fetchApi<CostBreakdownResponse>(`/api/cost/by-project${costQueryString(params)}`);
}

export async function getCostByEnvironment(
  params?: Pick<CostQueryParams, "start_date" | "end_date">,
): Promise<CostBreakdownResponse> {
  return fetchApi<CostBreakdownResponse>(
    `/api/cost/by-environment${costQueryString(params)}`,
  );
}

export interface FinOpsDimension {
  key: string;
  name: string;
  score: number;
  basis: string;
}

export interface FinOpsScore {
  label: string;
  score: number;
  dimensions: FinOpsDimension[];
  evaluated_at: string;
}

export async function getFinOpsScore(): Promise<FinOpsScore> {
  return fetchApi<FinOpsScore>("/api/finops-score");
}

export async function getCostExplorer(
  query: CostExplorerQuery = {},
  signal?: AbortSignal,
): Promise<CostExplorerResponse> {
  const search = new URLSearchParams();
  if (query.start_date) search.set("start_date", query.start_date);
  if (query.end_date) search.set("end_date", query.end_date);
  if (query.service) search.set("service", query.service);
  if (query.project) search.set("project", query.project);
  if (query.environment) search.set("environment", query.environment);
  const qs = search.toString();
  return fetchApi<CostExplorerResponse>(`/api/cost/explore${qs ? `?${qs}` : ""}`, signal);
}

// Resources

export interface ResourceListItem {
  resource_id: string;
  name: string;
  type: string;
  project: string;
  service: string;
  region: string;
  zone: string | null;
  environment: string;
  status: string;
  owner: string;
  team: string;
  application: string;
  monthly_cost: number;
  cpu_utilization: number | null;
  memory_utilization: number | null;
  potential_saving: number;
}

export interface ResourceListResponse {
  data: ResourceListItem[];
  total: number;
  page: number;
  page_size: number;
  total_pages: number;
}

export interface UtilizationRecord {
  date: string;
  cpu_utilization: number | null;
  memory_utilization: number | null;
  disk_utilization: number | null;
  network_in_mb: number;
  network_out_mb: number;
}

export interface CostHistoryRecord {
  date: string;
  cost: number;
}

export interface ResourceDetail {
  resource_id: string;
  name: string;
  type: string;
  project: string;
  service: string;
  service_id: string;
  region: string;
  zone: string | null;
  environment: string;
  status: string;
  owner: string;
  team: string;
  application: string;
  labels: Record<string, string>;
  created_at: string;
  last_seen: string;
  monthly_cost: number;
  potential_saving: number;
  utilization: {
    cpu_avg: number | null;
    memory_avg: number | null;
    disk_avg: number | null;
  };
  utilization_history: UtilizationRecord[];
  cost_history: CostHistoryRecord[];
}

export async function getResources(
  params?: {
    page?: number;
    page_size?: number;
    environment?: string;
    project?: string;
    service?: string;
    owner?: string;
  },
  signal?: AbortSignal,
): Promise<ResourceListResponse> {
  const searchParams = new URLSearchParams();
  if (params?.page) searchParams.set("page", String(params.page));
  if (params?.page_size) searchParams.set("page_size", String(params.page_size));
  if (params?.environment) searchParams.set("environment", params.environment);
  if (params?.project) searchParams.set("project", params.project);
  if (params?.service) searchParams.set("service", params.service);
  if (params?.owner) searchParams.set("owner", params.owner);
  const qs = searchParams.toString();
  return fetchApi<ResourceListResponse>(`/api/resources${qs ? `?${qs}` : ""}`, signal);
}

export async function getResource(resourceId: string): Promise<ResourceDetail> {
  return fetchApi<ResourceDetail>(`/api/resources/${encodeURIComponent(resourceId)}`);
}

// Utilization

export interface UtilizationStats {
  avg: number | null;
  min: number | null;
  max: number | null;
  p95: number | null;
}

export interface UtilizationPattern {
  status: "low" | "high" | "unstable" | "normal" | "missing";
  evidence: string;
}

export interface ResourceUtilization {
  resource_id: string;
  name: string;
  service: string;
  environment: string;
  monthly_cost: number;
  cpu: UtilizationStats;
  memory: UtilizationStats;
  disk: UtilizationStats;
  cpu_pattern: UtilizationPattern;
  memory_pattern: UtilizationPattern;
}

export interface UtilizationSummaryResponse {
  period_start: string;
  period_end: string;
  total_resources: number;
  low_utilization_count: number;
  high_utilization_count: number;
  unstable_count: number;
  missing_metrics_count: number;
  resources: ResourceUtilization[];
}

export interface CostVsUtilData {
  resource_id: string;
  name: string;
  service: string;
  environment: string;
  cost: number;
  cpu_avg: number | null;
  memory_avg: number | null;
}

export interface CostVsUtilResponse {
  period_start: string;
  period_end: string;
  data: CostVsUtilData[];
}

export async function getUtilizationSummary(): Promise<UtilizationSummaryResponse> {
  return fetchApi<UtilizationSummaryResponse>("/api/utilization");
}

export async function getCostVsUtilization(): Promise<CostVsUtilResponse> {
  return fetchApi<CostVsUtilResponse>("/api/utilization/cost-vs-utilization/data");
}

// Recommendations

export interface Recommendation {
  id: string;
  title: string;
  resource_id: string;
  resource_name: string;
  service: string;
  environment: string;
  problem: string;
  evidence: string;
  recommendation: string;
  current_cost: number;
  potential_cost: number;
  potential_savings: number;
  savings_percentage: number;
  risk: "LOW" | "MEDIUM" | "HIGH";
  confidence: "LOW" | "MEDIUM" | "HIGH";
  effort: "LOW" | "MEDIUM" | "HIGH";
  priority: number;
  status: "OPEN" | "APPROVED" | "REJECTED" | "IMPLEMENTED" | "VERIFIED";
  approval_required: boolean;
  cost_before?: number | null;
  cost_after?: number | null;
  realized_savings?: number | null;
}

export interface RecommendationsResponse {
  recommendations: Recommendation[];
  total: number;
}

export async function getRecommendations(): Promise<RecommendationsResponse> {
  return fetchApi<RecommendationsResponse>("/api/recommendations");
}

export async function getRecommendation(id: string): Promise<Recommendation> {
  return fetchApi<Recommendation>(`/api/recommendations/${encodeURIComponent(id)}`);
}

export interface BudgetAlert {
  severity: string;
  message: string;
  recommendation: string;
}

export interface BudgetStatus {
  budget: {
    id: string;
    name: string;
    scope: string;
    period: string;
    limit: number;
    warning_threshold: number;
    critical_threshold: number;
    currency: string;
  };
  current: {
    spend: number;
    utilization_pct: number;
    remaining: number;
    status: string;
  };
  projected: {
    spend: number;
    utilization_pct: number;
    status: string;
  };
  alerts: BudgetAlert[];
}

export interface ForecastPoint {
  date: string;
  expected: number;
  lower_bound: number;
  upper_bound: number;
  confidence: string;
}

export interface ForecastResponse {
  period_start?: string;
  period_end?: string;
  method?: string;
  forecast_days?: number;
  daily_forecast?: ForecastPoint[];
  monthly_summary?: {
    expected: number;
    lower_bound: number;
    upper_bound: number;
    range_description: string;
  };
  error?: string;
}

export async function getBudget(): Promise<BudgetStatus> {
  return fetchApi<BudgetStatus>("/api/budget");
}

export interface BudgetUpdate {
  limit: number;
  warning_threshold: number;
  critical_threshold: number;
}

function budgetErrorMessage(status: number, payload: unknown): string {
  const detail =
    payload && typeof payload === "object" && "detail" in payload
      ? (payload as { detail: unknown }).detail
      : null;
  if (typeof detail === "string") {
    if (status === 401 && detail === "API principal is not configured") {
      return "The web server has no API token. Set API_TOKEN in apps/web/.env.local so it matches the API.";
    }
    if (status === 401) {
      return "The API rejected the token. API_TOKEN on the web server must match the API.";
    }
    return detail;
  }
  if (Array.isArray(detail)) {
    const first = detail.find(
      (item): item is { msg: string } =>
        typeof item === "object" && item !== null && "msg" in item && typeof item.msg === "string",
    );
    if (first) {
      return first.msg.replace(/^Value error, /, "");
    }
  }
  return `The API returned ${status}.`;
}

export async function updateBudget(input: BudgetUpdate): Promise<BudgetStatus> {
  let response: Response;
  try {
    response = await fetch("/api/budget", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(input),
    });
  } catch {
    throw new ApiError(0, "The API is not reachable.");
  }
  const payload: unknown = await response.json().catch(() => null);
  if (!response.ok) {
    throw new ApiError(response.status, budgetErrorMessage(response.status, payload));
  }
  return payload as BudgetStatus;
}

export async function getForecast(): Promise<ForecastResponse> {
  return fetchApi<ForecastResponse>("/api/forecast");
}

export interface SavingsBucket {
  count: number;
  total_savings?: number;
  label?: string;
}

export interface SavingsSummary {
  potential: SavingsBucket;
  approved: SavingsBucket;
  implemented: SavingsBucket;
  verified: SavingsBucket;
  rejected: { count: number };
  total_realized_savings: number;
  total_potential_savings: number;
}

export interface AuditEntry {
  timestamp: string;
  action: string;
  recommendation_id: string;
  recommendation_title?: string;
  resource_name?: string;
  actor: string;
  reason?: string;
  cost_before?: number;
  cost_after?: number;
  realized_savings?: number;
}

export interface AuditLogResponse {
  audit_log: AuditEntry[];
  total: number;
}

export async function getSavingsSummary(): Promise<SavingsSummary> {
  return fetchApi<SavingsSummary>("/api/savings");
}

export async function getAuditLog(): Promise<AuditLogResponse> {
  return fetchApi<AuditLogResponse>("/api/savings/audit-log");
}

export interface AdvisorAnswer {
  summary: string;
  evidence: string | null;
  likely_cause: string | null;
  recommendation: string | null;
  potential_savings: number | null;
  risk: string | null;
  confidence: string | null;
  safety_note?: string;
}

export interface HealthStatus {
  status: string;
  version: string;
  environment: string;
  demo_mode: boolean;
}

export interface ReadyStatus {
  status: string;
  provider: string;
  data_loaded: boolean;
}

export async function getHealth(): Promise<HealthStatus> {
  return fetchApi<HealthStatus>("/health");
}

export async function getReady(): Promise<ReadyStatus> {
  return fetchApi<ReadyStatus>("/ready");
}

export interface DataFreshness {
  last_updated: string | null;
  data_age_hours: number | null;
  status: string;
}

export interface SliStatus {
  current: number;
  target: number;
  unit: string;
  status: string;
}

export interface SloTarget {
  target: number;
  unit: string;
  description: string;
}

export interface SloStatus {
  overall_status: string;
  slis: Record<string, SliStatus>;
  slo_targets: Record<string, SloTarget>;
  evaluated_at: string;
}

export async function getDataFreshness(): Promise<DataFreshness> {
  return fetchApi<DataFreshness>("/data-freshness");
}

export async function getSlo(): Promise<SloStatus> {
  return fetchApi<SloStatus>("/api/observability/slo");
}

export interface WeeklyServiceCost {
  value: string;
  net_cost: number;
  percentage: number;
}

export interface WeeklyPeakDay {
  date: string;
  net_cost: number;
}

export interface WeeklyAnomaly {
  date: string;
  actual: number;
  expected: number;
  percentage_change: number;
  z_score: number;
  severity: string;
  top_service: string;
}

export interface WeeklyOpenRecommendation {
  id: string;
  title: string;
  resource_name: string;
  potential_savings: number;
  risk: string;
  confidence: string;
  effort: string;
}

export interface WeeklyReport {
  kind: string;
  period_start: string;
  period_end: string;
  generated_at: string;
  snapshot_label: string;
  currency: string;
  cost: {
    total_cost: number;
    previous_period_start: string;
    previous_period_end: string;
    previous_period_cost: number;
    change_percent: number | null;
    average_daily_cost: number;
    day_count: number;
    days_with_data: number;
    by_service: WeeklyServiceCost[];
    peak_days: WeeklyPeakDay[];
  };
  anomalies: {
    lookback_days: number;
    method: string;
    threshold: string;
    lookback_count: number;
    in_week: WeeklyAnomaly[];
    outside_week: WeeklyAnomaly[];
    error: string | null;
  };
  budget: {
    as_of: string;
    note: string;
    limit: number;
    spend: number;
    utilization_pct: number;
    remaining: number;
    status: string;
    projected_spend: number;
    projected_utilization_pct: number;
    projected_status: string;
    currency: string;
  };
  savings: {
    open_count: number;
    open_potential_savings: number;
    realized_savings: number;
    open_recommendations: WeeklyOpenRecommendation[];
  };
  markdown: string;
}

export async function getWeeklyReport(): Promise<WeeklyReport> {
  return fetchApi<WeeklyReport>("/api/reports/weekly");
}

export type PolicyStatus = "PASS" | "WARNING" | "VIOLATION";

export interface PolicyCheck {
  policy: string;
  status: PolicyStatus;
  message: string;
  recommendation?: string | null;
  estimated_monthly_savings?: number | null;
}

export interface PolicyResourceResult {
  resource_id: string;
  resource_name: string;
  service: string;
  environment: string;
  owner: string;
  monthly_cost: number;
  policy_results: PolicyCheck[];
}

export interface PolicyDefinition {
  name: string;
  description: string;
  passed: number;
  warnings: number;
  violations: number;
}

export interface PolicyEvaluation {
  summary: {
    total_resources: number;
    total_policies: number;
    violations: number;
    warnings: number;
    passed: number;
    estimated_monthly_savings: number;
  };
  policies: PolicyDefinition[];
  results: PolicyResourceResult[];
  inventory_source: string;
  cost_basis: string;
  snapshot_label: string;
}

export async function getPolicies(signal?: AbortSignal): Promise<PolicyEvaluation> {
  return fetchApi<PolicyEvaluation>("/api/policies", signal);
}

export interface CostAnomaly {
  date: string;
  actual: number;
  expected: number;
  difference: number;
  percentage_change: number;
  z_score: number;
  severity: string;
  confidence: string;
  top_service: string;
  top_service_cost: number;
  top_project: string;
  top_project_cost: number;
  top_resource: string;
  top_resource_cost: number;
}

export interface AnomalyResponse {
  error?: string;
  anomalies: CostAnomaly[];
  period_start?: string;
  period_end?: string;
  lookback_days?: number;
  days_with_data?: number;
  snapshot_label?: string;
  method?: string;
  threshold?: string;
  total_anomalies?: number;
}

export async function getAnomalies(
  lookbackDays = 30,
  signal?: AbortSignal,
): Promise<AnomalyResponse> {
  const query = new URLSearchParams({ lookback_days: String(lookbackDays) });
  return fetchApi<AnomalyResponse>(`/api/anomalies?${query}`, signal);
}

export async function askAdvisor(question: string): Promise<AdvisorAnswer> {
  const res = await fetch(`${API_BASE}/api/ai/ask`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ question }),
    cache: "no-store",
  });
  if (!res.ok) {
    throw new ApiError(res.status, `API error: ${res.status} ${res.statusText}`);
  }
  return res.json();
}
