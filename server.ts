import { spawn, type ChildProcess } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import path from 'path';
import { fileURLToPath } from 'url';
import dotenv from 'dotenv';
import express from 'express';
import { createServer as createViteServer } from 'vite';
import {
  DEPARTMENT_NAMES,
  computeDashboardState,
  createDefaultControlsState,
  createInitialMixpanelEvents,
} from './src/data/spendEngine.ts';
import { DOMAIN_IDS, getDomainPreset } from './src/data/domainPresets.ts';
import { runPredictiveSuite } from './src/ml/predictiveModels.ts';
import { buildCfoSnapshotFromDashboard } from './src/utils/cfoSnapshotMapper.ts';
import { buildCfoExecutiveHtml } from './src/utils/exportCfoDashboardHtml.ts';
import { buildFullDashboardHtml } from './src/utils/exportFullDashboardHtml.ts';
import { buildGlassBoxPrototypeHtml } from './src/utils/exportGlassBoxPrototypeHtml.ts';
import {
  DEFAULT_UI_SETTINGS,
  TAB_ORDER,
  normalizeSnapshotBootState,
} from './src/utils/captureLiveHtml.ts';
import type {
  BillingPeriod,
  DepartmentFilter,
  DepartmentKey,
  DomainId,
  ErpLedgerRecord,
  ErpProvider,
  SnapshotChartData,
  SnapshotUiSettings,
  StandaloneBootState,
  TabId,
} from './src/types/governance.ts';
import { redisService } from './server/infra/redisClient.ts';
import { kafkaStream } from './server/infra/kafkaStream.ts';
import { awsConnector } from './server/infra/awsConnector.ts';
import { renderBackendExecutiveBriefHtml } from './server/templates/ReactExecutiveBrief.ts';

dotenv.config();

const require = createRequire(import.meta.url);
const archiver = require('archiver');

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
const PORT = Number(process.env.PORT) || 3000;
const PYTHON_PORT = Number(process.env.PYTHON_BACKEND_PORT) || 8000;
const EXTERNAL_PYTHON_URL = process.env.PYTHON_BACKEND_URL?.trim() || '';
const PYTHON_BASE_URL = (EXTERNAL_PYTHON_URL || `http://127.0.0.1:${PYTHON_PORT}`).replace(/\/+$/, '');
let pythonChild: ChildProcess | null = null;

if (process.env.TRUST_PROXY !== 'false') {
  app.set('trust proxy', 1);
}

app.use((_req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
  next();
});

app.use(express.json({ limit: '10mb' }));
app.use(express.urlencoded({ extended: true, limit: '10mb' }));

function startPythonBackendIfNeeded(): void {
  if (EXTERNAL_PYTHON_URL) return;
  const child = spawn(
    'python3',
    ['-m', 'backend_py.server', '--host', '127.0.0.1', '--port', String(PYTHON_PORT)],
    {
      cwd: __dirname,
      env: { ...process.env, PYTHONUNBUFFERED: '1' },
      stdio: 'inherit',
      shell: false,
    }
  );
  pythonChild = child;
  child.on('exit', (code, signal) => {
    if (pythonChild === child) {
      pythonChild = null;
      if (signal !== 'SIGTERM' && signal !== 'SIGINT') {
        console.warn(`Python backend exited (code=${code}, signal=${signal}); restarting in 2s...`);
        setTimeout(() => startPythonBackendIfNeeded(), 2000).unref();
      }
    }
  });
}

async function waitForPythonBackend(timeoutMs = 5000): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    try {
      const r = await fetch(`${PYTHON_BASE_URL}/healthz`, {
        signal: AbortSignal.timeout(500),
      });
      if (r.ok) return;
    } catch {
      // Retry until Python HTTP server is bound
    }
    await new Promise((resolve) => setTimeout(resolve, 120));
  }
}

async function proxyToPythonBackend(
  req: express.Request,
  res: express.Response,
  targetPath?: string
): Promise<void> {
  const url = `${PYTHON_BASE_URL}${targetPath ?? req.originalUrl}`;
  const headers: Record<string, string> = {
    Accept: req.headers.accept || 'application/json, text/plain;q=0.9',
    'X-Forwarded-For': req.ip || req.socket.remoteAddress || '127.0.0.1',
  };
  let body: string | undefined;
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    headers['Content-Type'] = 'application/json';
    body = JSON.stringify(req.body ?? {});
  }

  try {
    const upstream = await fetch(url, {
      method: req.method,
      headers,
      body,
      signal: AbortSignal.timeout(12000),
    });
    const contentType = upstream.headers.get('content-type') || 'application/json; charset=utf-8';
    const text = await upstream.text();
    res.setHeader('Content-Type', contentType);
    res.setHeader('Cache-Control', 'no-store');
    res.status(upstream.status).send(text);
  } catch (err) {
    console.error(`Python backend proxy error for ${req.method} ${url}:`, err);
    res.status(503).json({
      ok: false,
      error: 'Python backend service is temporarily starting or unreachable.',
    });
  }
}

export interface CalendarDetailItem {
  id: string;
  title: string;
  time: string;
  category: string;
  notes: string;
  status: string;
  amountUsd?: number;
}

const ERP_PROVIDER_LABELS: Record<ErpProvider, string> = {
  netsuite: 'Oracle NetSuite',
  sap: 'SAP S/4HANA',
  workday: 'Workday Financials',
  quickbooks: 'QuickBooks Enterprise',
  custom: 'Custom ERP REST API',
};

const ERP_SAMPLE_BATCHES: Array<{
  glAccount: string;
  department: DepartmentKey;
  tool: string;
  amount: number;
  approved: boolean;
}> = [
  { glAccount: '6240 · Cloud AI APIs', department: 'Engineering', tool: 'Claude API Gateway', amount: 420, approved: true },
  { glAccount: '6295 · Unapproved Card Expense', department: 'Finance', tool: 'PDF-Summarizer.ai', amount: 190, approved: false },
  { glAccount: '6295 · Unapproved Card Expense', department: 'Marketing', tool: 'Midjourney Card', amount: 240, approved: false },
  { glAccount: '6240 · Enterprise SaaS Seats', department: 'Product', tool: 'ChatGPT Enterprise', amount: 300, approved: true },
  { glAccount: '6295 · Browser Extension Charge', department: 'Sales', tool: 'Sales AI Extension', amount: 165, approved: false },
  { glAccount: '6240 · Enterprise SaaS Seats', department: 'HR', tool: 'ChatGPT Enterprise', amount: 180, approved: true },
];

interface ServerErpState {
  connected: boolean;
  provider: ErpProvider;
  companyCode: string;
  endpointUrl: string;
  apiToken: string;
  autoSync: boolean;
  syncIntervalSec: number;
  lastSyncAt: string | null;
  syncedCount: number;
  totalSyncedUsd: number;
  cursor: number;
  records: ErpLedgerRecord[];
  pendingWebhookQueue: ErpLedgerRecord[];
}

const INITIAL_ERP_RECORDS: ErpLedgerRecord[] = ERP_SAMPLE_BATCHES.map((item, idx) => ({
  id: `erp-init-${idx + 1}`,
  invoiceId: `NS-${4801 + idx}`,
  glAccount: item.glAccount,
  provider: 'netsuite',
  department: item.department,
  tool: item.tool,
  amount: item.amount,
  approved: item.approved,
  postedAt: 'Synced live',
  source: 'erp_pull',
}));

const erpState: ServerErpState = {
  connected: true,
  provider: 'netsuite',
  companyCode: 'CORP-US-01',
  endpointUrl: '',
  apiToken: '',
  autoSync: true,
  syncIntervalSec: 15,
  lastSyncAt: new Date().toLocaleTimeString(),
  syncedCount: INITIAL_ERP_RECORDS.length,
  totalSyncedUsd: INITIAL_ERP_RECORDS.reduce((s, r) => s + r.amount, 0),
  cursor: 0,
  records: INITIAL_ERP_RECORDS,
  pendingWebhookQueue: [],
};

function maskToken(token: string): string | null {
  if (!token) return null;
  if (token.length <= 4) return '••••';
  return `••••${token.slice(-4)}`;
}

function getSafeErpStatus() {
  return {
    connected: erpState.connected,
    provider: erpState.provider,
    providerLabel: ERP_PROVIDER_LABELS[erpState.provider],
    companyCode: erpState.companyCode,
    endpointUrl: erpState.endpointUrl,
    autoSync: erpState.autoSync,
    syncIntervalSec: erpState.syncIntervalSec,
    hasApiToken: Boolean(erpState.apiToken),
    tokenMask: maskToken(erpState.apiToken),
    lastSyncAt: erpState.lastSyncAt,
    syncedCount: erpState.syncedCount,
    totalSyncedUsd: erpState.totalSyncedUsd,
    records: erpState.records.slice(0, 25),
  };
}

function normalizeDomain(raw: unknown): DomainId {
  if (typeof raw === 'string' && (DOMAIN_IDS as string[]).includes(raw)) {
    return raw as DomainId;
  }
  return 'tech_saas';
}

function parseDashboardParams(query: Record<string, unknown>) {
  const validDomain = normalizeDomain(query.domain);
  const controls = createDefaultControlsState(validDomain);
  const rawDept = typeof query.dept === 'string' ? query.dept : 'all';
  const validDept: DepartmentFilter =
    rawDept === 'all' || (DEPARTMENT_NAMES as string[]).includes(rawDept)
      ? (rawDept as DepartmentFilter)
      : 'all';
  const rawPeriod = typeof query.period === 'string' ? query.period : '30d';
  const validPeriod: BillingPeriod =
    rawPeriod === '30d' || rawPeriod === '90d' || rawPeriod === 'qtd' ? rawPeriod : '30d';

  controls.dept = validDept;
  controls.period = validPeriod;
  return { controls, validDept, validPeriod, validDomain };
}

const VALID_TABS: TabId[] = TAB_ORDER;

function normalizeTabId(raw: unknown, rawIndex?: unknown): TabId {
  if (typeof raw === 'string' && (VALID_TABS as string[]).includes(raw)) {
    return raw as TabId;
  }
  if (typeof rawIndex === 'number' && Number.isInteger(rawIndex) && VALID_TABS[rawIndex]) {
    return VALID_TABS[rawIndex];
  }
  return 'overview';
}

function buildServerChartData(
  controls: ReturnType<typeof createDefaultControlsState>,
  computed = computeDashboardState(controls)
): SnapshotChartData {
  const predictiveSuite = runPredictiveSuite(computed, controls);
  return {
    forecastSeries: computed.forecastSeries,
    histogramBins: computed.histogramBins,
    deptMatrix: computed.deptMatrix,
    driftSeries: computed.driftSeries,
    dailyTrajectory: predictiveSuite.dailyTrajectory,
    ensembleProjectedEom: predictiveSuite.ensembleProjectedEom,
    ensembleAccuracyPct: predictiveSuite.ensembleAccuracyPct,
  };
}

function normalizeUiSettings(raw: unknown): SnapshotUiSettings {
  const obj = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
  const validExecQ =
    obj.executiveQuestion === 'driver' ||
    obj.executiveQuestion === 'waste' ||
    obj.executiveQuestion === 'budget'
      ? obj.executiveQuestion
      : DEFAULT_UI_SETTINGS.executiveQuestion;
  const validStudio =
    obj.studioSection === 'forecasting' ||
    obj.studioSection === 'actions' ||
    obj.studioSection === 'architecture'
      ? obj.studioSection
      : DEFAULT_UI_SETTINGS.studioSection;
  const validMetric =
    obj.mixpanelMetric === 'events_volume' ||
    obj.mixpanelMetric === 'active_users' ||
    obj.mixpanelMetric === 'spend_velocity' ||
    obj.mixpanelMetric === 'shadow_events'
      ? obj.mixpanelMetric
      : DEFAULT_UI_SETTINGS.mixpanelMetric;

  return {
    previewReclaim:
      typeof obj.previewReclaim === 'boolean'
        ? obj.previewReclaim
        : DEFAULT_UI_SETTINGS.previewReclaim,
    browserAlertsEnabled:
      typeof obj.browserAlertsEnabled === 'boolean'
        ? obj.browserAlertsEnabled
        : DEFAULT_UI_SETTINGS.browserAlertsEnabled,
    liveTickCount:
      typeof obj.liveTickCount === 'number' && Number.isFinite(obj.liveTickCount)
        ? Math.max(0, Math.round(obj.liveTickCount))
        : DEFAULT_UI_SETTINGS.liveTickCount,
    executiveQuestion: validExecQ,
    executiveCappedIds: Array.isArray(obj.executiveCappedIds)
      ? obj.executiveCappedIds.filter((id): id is string => typeof id === 'string')
      : DEFAULT_UI_SETTINGS.executiveCappedIds,
    studioSection: validStudio,
    mixpanelMetric: validMetric,
    mixpanelStreaming:
      typeof obj.mixpanelStreaming === 'boolean'
        ? obj.mixpanelStreaming
        : DEFAULT_UI_SETTINGS.mixpanelStreaming,
  };
}

interface StandaloneAssetsCache {
  css: string;
  js: string;
}

let cachedProdAssets: StandaloneAssetsCache | null = null;

function getStandaloneAssets(): StandaloneAssetsCache | null {
  if (process.env.NODE_ENV === 'production' && cachedProdAssets) {
    return cachedProdAssets;
  }
  const assetsDir = path.resolve(__dirname, 'dist', 'assets');
  if (!fs.existsSync(assetsDir)) return null;
  const files = fs.readdirSync(assetsDir);
  const jsFile = files.find((f) => f.endsWith('.js'));
  const cssFile = files.find((f) => f.endsWith('.css'));
  if (!jsFile) return null;

  const js = fs.readFileSync(path.join(assetsDir, jsFile), 'utf8');
  const css = cssFile ? fs.readFileSync(path.join(assetsDir, cssFile), 'utf8') : '';
  const result = { css, js };
  if (process.env.NODE_ENV === 'production') {
    cachedProdAssets = result;
  }
  return result;
}

function buildLiveStandaloneAppHtml(boot: StandaloneBootState): string | null {
  const assets = getStandaloneAssets();
  if (!assets) return null;

  const normalizedBoot = normalizeSnapshotBootState(boot);
  const safeBootJson = JSON.stringify(normalizedBoot)
    .replace(/</g, '\\u003c')
    .replace(/>/g, '\\u003e')
    .replace(/&/g, '\\u0026');
  const safeCss = assets.css.replace(/<\/style/gi, '<\\/style');
  const safeJs = assets.js.replace(/<\/script/gi, '<\\/script');

  return `<!doctype html>
<html lang="en" class="dark">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>ClearSpend · Live Interactive Snapshot</title>
    <style data-clearspend-css="true">${safeCss}</style>
  </head>
  <body class="bg-[#0B101B] text-slate-100 antialiased selection:bg-emerald-500 selection:text-white">
    <div id="root"></div>
    <script id="__clearspend-snapshot-state__" type="application/json">${safeBootJson}</script>
    <script>window.__CLEARSPEND_BOOT_STATE__ = ${safeBootJson};</script>
    <script type="module" data-clearspend-bundle="true">${safeJs}</script>
  </body>
</html>`;
}

interface ReportSnapshotRecord {
  activeTab: TabId;
  activeTabIndex: number;
  controls: ReturnType<typeof createDefaultControlsState>;
  mixpanelEvents: ReturnType<typeof createInitialMixpanelEvents>;
  erpStatus: ReturnType<typeof getSafeErpStatus> | null;
  uiSettings: SnapshotUiSettings;
  chartData?: SnapshotChartData;
  rawHtml?: string;
  createdAt: string;
}

const reportSnapshotsMemory = new Map<string, ReportSnapshotRecord>();

function normalizeReportSnapshot(raw: unknown): ReportSnapshotRecord {
  const obj = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
  const rawControls =
    obj.controls && typeof obj.controls === 'object'
      ? (obj.controls as Partial<ReturnType<typeof createDefaultControlsState>>)
      : {};
  const validDomain = normalizeDomain(rawControls.domain);
  const defaults = createDefaultControlsState(validDomain);
  const controls = {
    ...defaults,
    ...rawControls,
    domain: validDomain,
    tokenOpts: {
      ...defaults.tokenOpts,
      ...(rawControls.tokenOpts ?? {}),
    },
    liveAddedByDept: {
      ...defaults.liveAddedByDept,
      ...(rawControls.liveAddedByDept ?? {}),
    },
    liveDayAdditions: {
      ...defaults.liveDayAdditions,
      ...(rawControls.liveDayAdditions ?? {}),
    },
    calEvents: {
      ...defaults.calEvents,
      ...(rawControls.calEvents ?? {}),
    },
  };
  const mixpanelEvents = Array.isArray(obj.mixpanelEvents)
    ? (obj.mixpanelEvents as ReturnType<typeof createInitialMixpanelEvents>)
    : createInitialMixpanelEvents(validDomain);
  const erpStatus =
    obj.erpStatus && typeof obj.erpStatus === 'object'
      ? (obj.erpStatus as ReturnType<typeof getSafeErpStatus>)
      : getSafeErpStatus();
  const activeTab = normalizeTabId(obj.activeTab, obj.activeTabIndex);
  const activeTabIndex = Math.max(0, VALID_TABS.indexOf(activeTab));
  const uiSettings = normalizeUiSettings(obj.uiSettings);
  const chartData =
    obj.chartData && typeof obj.chartData === 'object'
      ? (obj.chartData as SnapshotChartData)
      : undefined;
  const rawHtml =
    typeof obj.rawHtml === 'string' &&
    /^\s*(<!doctype\s+html|<html)/i.test(obj.rawHtml)
      ? obj.rawHtml
      : undefined;
  return {
    activeTab,
    activeTabIndex,
    controls,
    mixpanelEvents,
    erpStatus,
    uiSettings,
    ...(chartData ? { chartData } : {}),
    ...(rawHtml ? { rawHtml } : {}),
    createdAt: typeof obj.capturedAt === 'string' && obj.capturedAt ? obj.capturedAt : new Date().toISOString(),
  };
}

async function saveReportSnapshot(raw: unknown): Promise<string> {
  const token = crypto.randomBytes(10).toString('hex');
  const record = normalizeReportSnapshot(raw);
  if (reportSnapshotsMemory.size >= 250) {
    const firstKey = reportSnapshotsMemory.keys().next().value;
    if (firstKey) reportSnapshotsMemory.delete(firstKey);
  }
  reportSnapshotsMemory.set(token, record);
  await redisService.cacheSet(`report:snapshot:${token}`, JSON.stringify(record), 900);
  return token;
}

async function loadReportSnapshot(token: string): Promise<ReportSnapshotRecord | null> {
  const mem = reportSnapshotsMemory.get(token);
  if (mem) return mem;
  const cached = await redisService.cacheGet(`report:snapshot:${token}`);
  if (!cached) return null;
  try {
    const parsed = JSON.parse(cached) as ReportSnapshotRecord;
    reportSnapshotsMemory.set(token, parsed);
    return parsed;
  } catch {
    return null;
  }
}

async function buildReportFromRequest(req: express.Request) {
  const token = typeof req.query.token === 'string' ? req.query.token.trim() : '';
  if (token) {
    const snap = await loadReportSnapshot(token);
    if (snap) {
      const computed = computeDashboardState(snap.controls);
      const chartData = snap.chartData ?? buildServerChartData(snap.controls, computed);
      const liveHtml = buildLiveStandaloneAppHtml({
        activeTab: snap.activeTab,
        activeTabIndex: snap.activeTabIndex ?? Math.max(0, VALID_TABS.indexOf(snap.activeTab)),
        controls: snap.controls,
        mixpanelEvents: snap.mixpanelEvents,
        erpStatus: snap.erpStatus,
        uiSettings: snap.uiSettings ?? DEFAULT_UI_SETTINGS,
        chartData,
        capturedAt: snap.createdAt,
      });
      const html =
        liveHtml ||
        snap.rawHtml ||
        buildFullDashboardHtml({
          computed,
          controls: snap.controls,
          mixpanelEvents: snap.mixpanelEvents,
          erpStatus: snap.erpStatus,
        });
      const slug = snap.controls.dept === 'all' ? 'all_depts' : snap.controls.dept.toLowerCase();
      return { html, slug, computed, validDept: snap.controls.dept, isSnapshot: true };
    }
  }
  const { controls, validDept, validDomain } = parseDashboardParams(req.query as Record<string, unknown>);
  const requestedTab = normalizeTabId(req.query.tab);
  const requestedTabIndex = Math.max(0, VALID_TABS.indexOf(requestedTab));
  const computed = computeDashboardState(controls);
  const mixpanelEvents = createInitialMixpanelEvents(validDomain);
  const erpStatus = getSafeErpStatus();
  const liveHtml = buildLiveStandaloneAppHtml({
    activeTab: requestedTab,
    activeTabIndex: requestedTabIndex,
    controls,
    mixpanelEvents,
    erpStatus,
    uiSettings: DEFAULT_UI_SETTINGS,
    chartData: buildServerChartData(controls, computed),
    capturedAt: new Date().toISOString(),
  });
  const html =
    liveHtml ||
    buildFullDashboardHtml({
      computed,
      controls,
      mixpanelEvents,
      erpStatus,
    });
  const slug = validDept === 'all' ? 'all_depts' : validDept.toLowerCase();
  return { html, slug, computed, validDept, isSnapshot: false };
}

// Kubernetes & Cloud Run liveness + Python Backend Proxy Routes
app.get('/healthz', (_req, res) => {
  res.status(200).json({
    ok: true,
    service: 'clearspend-gateway',
    pythonBackendUrl: PYTHON_BASE_URL,
    pythonManaged: !EXTERNAL_PYTHON_URL,
    uptimeSec: Math.round(process.uptime()),
  });
});

app.get('/readyz', (req, res) => {
  void proxyToPythonBackend(req, res, '/readyz');
});

app.get('/metrics', (req, res) => {
  void proxyToPythonBackend(req, res, '/metrics');
});

app.get('/api/standalone-bundle', (_req, res) => {
  const assets = getStandaloneAssets();
  if (!assets) {
    res.status(404).json({ ok: false, error: 'Standalone bundle not yet built.' });
    return;
  }
  res.setHeader('Cache-Control', 'no-store');
  res.json({ ok: true, ...assets });
});

app.get('/api/infra/status', (req, res) => {
  void proxyToPythonBackend(req, res, '/api/infra/status');
});

app.get('/api/ml/status', (req, res) => {
  void proxyToPythonBackend(req, res, '/api/ml/status');
});

app.post('/api/ml/train', (req, res) => {
  void proxyToPythonBackend(req, res, '/api/ml/train');
});

app.post('/api/genai/analyze', (req, res) => {
  void proxyToPythonBackend(req, res, '/api/genai/analyze');
});

app.post('/api/ml/forecast', (req, res) => {
  void proxyToPythonBackend(req, res, '/api/ml/forecast');
});

app.get('/api/spend-groups', (req, res) => {
  void proxyToPythonBackend(req, res, '/api/spend-groups');
});

// Server-side React Executive Brief Endpoint
app.get('/api/executive-brief', (req, res) => {
  try {
    const { controls, validDept } = parseDashboardParams(req.query as Record<string, unknown>);
    const computed = computeDashboardState(controls);
    const deptLabel = validDept === 'all' ? 'All 6 Departments' : validDept;
    const html = renderBackendExecutiveBriefHtml(computed, deptLabel);
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    res.setHeader('Cache-Control', 'no-store');
    res.status(200).send(html);
  } catch (err) {
    console.error('Executive brief render error:', err);
    res.status(500).send('Failed to render server executive brief.');
  }
});

// Enterprise ERP Connection, Ledger Sync & High-Throughput Ingestion -> Python Backend
app.get('/api/erp/status', (req, res) => {
  void proxyToPythonBackend(req, res, '/api/erp/status');
});

app.post('/api/erp/connect', (req, res) => {
  void proxyToPythonBackend(req, res, '/api/erp/connect');
});

app.post('/api/erp/disconnect', (req, res) => {
  void proxyToPythonBackend(req, res, '/api/erp/disconnect');
});

app.post('/api/erp/webhook', (req, res) => {
  void proxyToPythonBackend(req, res, '/api/erp/webhook');
});

app.post('/api/erp/sync', (req, res) => {
  void proxyToPythonBackend(req, res, '/api/erp/sync');
});

app.post('/api/enterprise/ingest', (req, res) => {
  void proxyToPythonBackend(req, res, '/api/enterprise/ingest');
});

// Live Updated Standalone HTML Snapshot & Report Downloads
app.post('/api/report-snapshots', async (req, res) => {
  try {
    const token = await saveReportSnapshot(req.body);
    res.json({
      ok: true,
      token,
      downloadUrl: `/api/download-report?token=${encodeURIComponent(token)}`,
      previewUrl: `/report.html?token=${encodeURIComponent(token)}`,
    });
  } catch (err) {
    console.error('Failed to save report snapshot:', err);
    res.status(500).json({ error: 'Failed to prepare updated HTML report snapshot.' });
  }
});

app.post('/api/download-report', (req, res) => {
  try {
    const rawBody =
      typeof req.body?.payload === 'string' ? JSON.parse(req.body.payload) : req.body;
    const snap = normalizeReportSnapshot(rawBody);
    const computed = computeDashboardState(snap.controls);
    const chartData = snap.chartData ?? buildServerChartData(snap.controls, computed);
    const liveHtml = buildLiveStandaloneAppHtml({
      activeTab: snap.activeTab,
      activeTabIndex: snap.activeTabIndex,
      controls: snap.controls,
      mixpanelEvents: snap.mixpanelEvents,
      erpStatus: snap.erpStatus,
      uiSettings: snap.uiSettings,
      chartData,
      capturedAt: snap.createdAt,
    });
    const html =
      liveHtml ||
      snap.rawHtml ||
      buildFullDashboardHtml({
        computed,
        controls: snap.controls,
        mixpanelEvents: snap.mixpanelEvents,
        erpStatus: snap.erpStatus,
      });
    const slug = snap.controls.dept === 'all' ? 'all_depts' : snap.controls.dept.toLowerCase();
    const snapKey = `reports/ai_spend_report_${slug}_${Date.now()}.html`;
    void awsConnector.archiveReportSnapshot(snapKey, html);

    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="snapshot.html"');
    res.setHeader('Cache-Control', 'no-store');
    res.status(200).send(html);
  } catch (err) {
    console.error('POST report generation error:', err);
    res.status(500).send('Failed to generate updated downloadable report.');
  }
});

app.get('/api/download-report', async (req, res) => {
  try {
    const { html, slug, isSnapshot } = await buildReportFromRequest(req);
    const snapKey = `reports/ai_spend_report_${slug}_${Date.now()}.html`;
    void awsConnector.archiveReportSnapshot(snapKey, html);

    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="${isSnapshot ? 'snapshot.html' : `clearspend_report_${slug}.html`}"`
    );
    res.setHeader('Cache-Control', 'no-store');
    res.status(200).send(html);
  } catch (err) {
    console.error('Report generation error:', err);
    res.status(500).send('Failed to generate downloadable report.');
  }
});

app.get('/api/download-source-zip', (_req, res) => {
  try {
    res.setHeader('Content-Type', 'application/zip');
    res.setHeader('Content-Disposition', 'attachment; filename="clearspend_source.zip"');

    const archive = archiver('zip', { zlib: { level: 9 } });
    archive.on('error', (err: unknown) => {
      console.error('Archive error:', err);
      if (!res.headersSent) {
        res.status(500).send('Failed to generate source zip archive.');
      }
    });

    archive.pipe(res);
    archive.glob('**/*', {
      cwd: __dirname,
      ignore: ['node_modules/**', 'dist/**', '.git/**', '.env', 'build/**', 'backend_py/data/**', '**/__pycache__/**'],
    });
    void archive.finalize();
  } catch (err) {
    console.error('Zip download error:', err);
    if (!res.headersSent) {
      res.status(500).send('Failed to prepare source zip archive.');
    }
  }
});

app.get('/report.html', async (req, res) => {
  try {
    const { html } = await buildReportFromRequest(req);
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    res.setHeader('Cache-Control', 'no-store');
    res.status(200).send(html);
  } catch (err) {
    console.error('Report preview error:', err);
    res.status(500).send('Failed to render report preview.');
  }
});

app.get('/glass-box-prototype.html', (req, res) => {
  try {
    const companyName = typeof req.query.company === 'string' ? req.query.company : 'Acme Enterprise';
    const initialViewMode = req.query.mode === 'tech' ? 'tech' : 'nontech';
    const rawMonth = req.query.month;
    const initialMonth = rawMonth === 'oct' || rawMonth === 'dec' ? rawMonth : 'nov';
    const html = buildGlassBoxPrototypeHtml({ companyName, initialViewMode, initialMonth });
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    res.setHeader('Cache-Control', 'no-store');
    res.status(200).send(html);
  } catch (err) {
    console.error('Glass-box prototype render error:', err);
    res.status(500).send('Failed to render Glass-Box prototype.');
  }
});

app.get('/api/download-glassbox-prototype', (req, res) => {
  try {
    const companyName = typeof req.query.company === 'string' ? req.query.company : 'Acme Enterprise';
    const initialViewMode = req.query.mode === 'tech' ? 'tech' : 'nontech';
    const rawMonth = req.query.month;
    const initialMonth = rawMonth === 'oct' || rawMonth === 'dec' ? rawMonth : 'nov';
    const html = buildGlassBoxPrototypeHtml({ companyName, initialViewMode, initialMonth });
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    res.setHeader(
      'Content-Disposition',
      'attachment; filename="enterprise_ai_spend_glassbox_prototype.html"'
    );
    res.setHeader('Cache-Control', 'no-store');
    res.status(200).send(html);
  } catch (err) {
    console.error('Glass-box prototype download error:', err);
    res.status(500).send('Failed to generate downloadable Glass-Box prototype.');
  }
});

async function buildCfoDashboardFromRequest(req: express.Request): Promise<string> {
  const token = typeof req.query.token === 'string' ? req.query.token.trim() : '';
  if (token) {
    const snap = await loadReportSnapshot(token);
    if (snap) {
      const computed = computeDashboardState(snap.controls);
      const suite = runPredictiveSuite(computed, snap.controls);
      return buildCfoExecutiveHtml(
        buildCfoSnapshotFromDashboard(snap.controls, computed, suite, snap.erpStatus)
      );
    }
  }
  const { controls } = parseDashboardParams(req.query as Record<string, unknown>);
  const computed = computeDashboardState(controls);
  const suite = runPredictiveSuite(computed, controls);
  return buildCfoExecutiveHtml(
    buildCfoSnapshotFromDashboard(controls, computed, suite, getSafeErpStatus())
  );
}

app.get('/cfo-executive-dashboard.html', async (req, res) => {
  try {
    const html = await buildCfoDashboardFromRequest(req);
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    res.setHeader('Cache-Control', 'no-store');
    res.status(200).send(html);
  } catch (err) {
    console.error('Executive dashboard render error:', err);
    res.status(500).send('Failed to render Executive Spend Control.');
  }
});

app.get('/api/download-cfo-dashboard', async (req, res) => {
  try {
    const html = await buildCfoDashboardFromRequest(req);
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    res.setHeader(
      'Content-Disposition',
      'attachment; filename="ceo_executive_spend_dashboard.html"'
    );
    res.setHeader('Cache-Control', 'no-store');
    res.status(200).send(html);
  } catch (err) {
    console.error('Executive dashboard download error:', err);
    res.status(500).send('Failed to generate downloadable Executive Dashboard.');
  }
});

app.post('/api/download-cfo-dashboard', (req, res) => {
  try {
    const rawBody =
      typeof req.body?.payload === 'string' ? JSON.parse(req.body.payload) : req.body;
    const snap = normalizeReportSnapshot(rawBody);
    const computed = computeDashboardState(snap.controls);
    const suite = runPredictiveSuite(computed, snap.controls);
    const html = buildCfoExecutiveHtml(
      buildCfoSnapshotFromDashboard(snap.controls, computed, suite, snap.erpStatus)
    );
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    res.setHeader(
      'Content-Disposition',
      'attachment; filename="ceo_executive_spend_dashboard.html"'
    );
    res.setHeader('Cache-Control', 'no-store');
    res.status(200).send(html);
  } catch (err) {
    console.error('POST Executive dashboard download error:', err);
    res.status(500).send('Failed to generate live downloadable Executive Dashboard.');
  }
});

// Dynamic Spend Calendar Store (Covers All Years & Dates + Live ERP Verification)
const calendarItemsStore = new Map<string, CalendarDetailItem[]>([
  [
    '2026-10-24',
    [
      {
        id: 'seed-oct-24',
        title: 'Marketing Campaign Image Push',
        time: '11:00 AM',
        category: 'Team Spend',
        notes: 'Extra campaign graphics pushed October card spend slightly above normal.',
        status: 'Reviewed',
        amountUsd: 420,
      },
    ],
  ],
  [
    '2026-11-14',
    [
      {
        id: 'seed-nov-14',
        title: 'Engineering Release v2.4',
        time: '03:30 PM',
        category: 'Alert',
        notes: 'Repeated automated test raised daily engineering usage until paused.',
        status: 'Reviewed',
        amountUsd: 1940,
      },
    ],
  ],
  [
    '2026-11-15',
    [
      {
        id: 'seed-nov-15',
        title: 'Finance Monthly Close Prep',
        time: '09:30 AM',
        category: 'Finance',
        notes: 'Staff checked quarterly spreadsheets and matched NetSuite invoices.',
        status: 'Done',
        amountUsd: 680,
      },
    ],
  ],
  [
    '2026-11-27',
    [
      {
        id: 'seed-nov-27-1',
        title: 'Unused Seat Checkup Scheduled',
        time: '02:00 PM',
        category: 'Savings',
        notes: 'Reviewing inactive seats ready to pause before December renewal.',
        status: 'Ready',
        amountUsd: 0,
      },
    ],
  ],
  [
    '2026-12-01',
    [
      {
        id: 'seed-dec-01',
        title: 'December Team Seat Renewal',
        time: '09:00 AM',
        category: 'Billing',
        notes: 'Monthly renewal cycle — pausing unused seats before today lowers this bill.',
        status: 'Upcoming',
        amountUsd: 1640,
      },
    ],
  ],
  [
    '2026-12-10',
    [
      {
        id: 'seed-dec-10',
        title: 'Quarterly Leadership Budget Check',
        time: '01:00 PM',
        category: 'Review',
        notes: 'Compare team spending against December limits using live company books.',
        status: 'Upcoming',
        amountUsd: 0,
      },
    ],
  ],
]);

app.get('/api/calendar/details', (req, res) => {
  try {
    const rawDate = typeof req.query.date === 'string' ? req.query.date.trim() : '2026-11-27';
    const date = /^\d{4}-\d{2}-\d{2}$/.test(rawDate) ? rawDate : '2026-11-27';
    const domain = normalizeDomain(req.query.domain);
    const preset = getDomainPreset(domain);
    const parts = date.split('-').map(Number);
    const dayNum = parts[2] || 15;
    const monthNum = parts[1] || 11;

    const wave = ((dayNum * 19 + monthNum * 37) % 7) * 45;
    const isToday = date === '2026-11-27';
    const isForecast = date > '2026-11-27';
    const dailySpendUsd = isToday ? 1766 : Math.round(1350 + wave);

    const seededItems: CalendarDetailItem[] = [];
    if (erpState.connected && erpState.records.length > 0 && (isToday || dayNum === 15)) {
      const sampleErp = erpState.records[0];
      seededItems.push({
        id: `erp-cal-${date}`,
        title: `${ERP_PROVIDER_LABELS[erpState.provider]}: ${sampleErp.tool} (${sampleErp.invoiceId})`,
        time: '10:30 AM',
        category: 'Company Books',
        notes: `${erpState.syncedCount} ledger invoices verified in ${preset.shortName}.`,
        status: 'Verified',
        amountUsd: sampleErp.amount,
      });
    }

    const customItems = calendarItemsStore.get(date) ?? [];
    const mergedItems = [...seededItems, ...customItems];

    res.json({
      ok: true,
      date,
      dailySpendUsd,
      isForecast,
      isToday,
      erpProvider: ERP_PROVIDER_LABELS[erpState.provider],
      erpSyncedCount: erpState.syncedCount,
      items: mergedItems,
      activeDates: Array.from(
        new Set([
          ...calendarItemsStore.keys(),
          '2026-10-01',
          '2026-10-10',
          '2026-11-01',
          '2026-11-10',
          '2026-11-24',
          '2026-11-27',
          '2026-12-28',
        ])
      ).sort(),
    });
  } catch (err) {
    console.error('Calendar details error:', err);
    res.status(500).json({ error: 'Unable to load date details right now.' });
  }
});

app.post('/api/calendar/events', (req, res) => {
  try {
    const body = (req.body ?? {}) as Record<string, unknown>;
    const rawDate = typeof body.date === 'string' ? body.date.trim() : '';
    if (!/^\d{4}-\d{2}-\d{2}$/.test(rawDate)) {
      res.status(400).json({ error: 'Please provide a valid date (YYYY-MM-DD).' });
      return;
    }
    const title = typeof body.title === 'string' ? body.title.trim().slice(0, 80) : '';
    if (!title) {
      res.status(400).json({ error: 'Please enter a short title.' });
      return;
    }
    const newItem: CalendarDetailItem = {
      id: `cal-${Date.now()}`,
      title,
      time: typeof body.time === 'string' && body.time.trim() ? body.time.trim().slice(0, 24) : '10:00 AM',
      category:
        typeof body.category === 'string' && body.category.trim()
          ? body.category.trim().slice(0, 32)
          : 'Note',
      notes: typeof body.notes === 'string' ? body.notes.trim().slice(0, 240) : '',
      status:
        typeof body.status === 'string' && body.status.trim()
          ? body.status.trim().slice(0, 24)
          : 'Scheduled',
      amountUsd: Number.isFinite(Number(body.amountUsd)) ? Math.max(0, Math.round(Number(body.amountUsd))) : 0,
    };
    const existing = calendarItemsStore.get(rawDate) ?? [];
    calendarItemsStore.set(rawDate, [...existing, newItem]);
    res.json({ ok: true, item: newItem });
  } catch (err) {
    console.error('Add calendar item error:', err);
    res.status(500).json({ error: 'Unable to add calendar item.' });
  }
});

app.patch('/api/calendar/events/:id', (req, res) => {
  try {
    const id = req.params.id;
    const body = (req.body ?? {}) as Record<string, unknown>;
    const rawDate = typeof body.date === 'string' ? body.date.trim() : '';
    const existing = rawDate ? calendarItemsStore.get(rawDate) ?? [] : [];
    const idx = existing.findIndex((x) => x.id === id);

    if (idx === -1) {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(rawDate)) {
        res.status(404).json({ error: 'Calendar item not found.' });
        return;
      }
      const created: CalendarDetailItem = {
        id,
        title: typeof body.title === 'string' && body.title.trim() ? body.title.trim().slice(0, 80) : 'Updated Note',
        time: typeof body.time === 'string' && body.time.trim() ? body.time.trim().slice(0, 24) : '10:00 AM',
        category: typeof body.category === 'string' && body.category.trim() ? body.category.trim().slice(0, 32) : 'Note',
        notes: typeof body.notes === 'string' ? body.notes.trim().slice(0, 240) : '',
        status: typeof body.status === 'string' && body.status.trim() ? body.status.trim().slice(0, 24) : 'Updated',
        amountUsd: Number.isFinite(Number(body.amountUsd)) ? Math.max(0, Math.round(Number(body.amountUsd))) : 0,
      };
      calendarItemsStore.set(rawDate, [...existing, created]);
      res.json({ ok: true, item: created });
      return;
    }

    const curr = existing[idx];
    const updated: CalendarDetailItem = {
      ...curr,
      title: typeof body.title === 'string' && body.title.trim() ? body.title.trim().slice(0, 80) : curr.title,
      time: typeof body.time === 'string' && body.time.trim() ? body.time.trim().slice(0, 24) : curr.time,
      category: typeof body.category === 'string' && body.category.trim() ? body.category.trim().slice(0, 32) : curr.category,
      notes: typeof body.notes === 'string' ? body.notes.trim().slice(0, 240) : curr.notes,
      status: typeof body.status === 'string' && body.status.trim() ? body.status.trim().slice(0, 24) : curr.status,
      amountUsd: Number.isFinite(Number(body.amountUsd)) ? Math.max(0, Math.round(Number(body.amountUsd))) : curr.amountUsd,
    };
    const nextList = [...existing];
    nextList[idx] = updated;
    calendarItemsStore.set(rawDate, nextList);
    res.json({ ok: true, item: updated });
  } catch (err) {
    console.error('Update calendar item error:', err);
    res.status(500).json({ error: 'Unable to update calendar item.' });
  }
});

app.delete('/api/calendar/events/:id', (req, res) => {
  try {
    const id = req.params.id;
    let found = false;
    for (const [date, items] of calendarItemsStore.entries()) {
      const filtered = items.filter((item) => item.id !== id);
      if (filtered.length !== items.length) {
        calendarItemsStore.set(date, filtered);
        found = true;
        break;
      }
    }
    res.json({ ok: true, deleted: found });
  } catch (err) {
    console.error('Delete calendar item error:', err);
    res.status(500).json({ error: 'Unable to delete calendar item.' });
  }
});

app.get('/api/calendar/range', (req, res) => {
  try {
    const startDate = typeof req.query.start_date === 'string' ? req.query.start_date : '2026-11-01';
    const endDate = typeof req.query.end_date === 'string' ? req.query.end_date : '2026-11-30';
    const startDt = new Date(startDate);
    const endDt = new Date(endDate);
    const days: Array<{ date: string; dailySpendUsd: number; hasEvent: boolean; isToday: boolean }> = [];
    const curr = new Date(startDt);
    while (curr <= endDt) {
      const dStr = curr.toISOString().slice(0, 10);
      const dNum = curr.getDate();
      const wave = ((dNum * 19 + curr.getMonth() * 37) % 7) * 45;
      const isToday = dStr === '2026-11-27';
      days.push({
        date: dStr,
        dailySpendUsd: isToday ? 1766 : Math.round(1350 + wave),
        hasEvent: [1, 10, 14, 15, 20, 24, 27].includes(dNum) || calendarItemsStore.has(dStr),
        isToday,
      });
      curr.setDate(curr.getDate() + 1);
    }
    res.json({ ok: true, startDate, endDate, days });
  } catch {
    res.status(500).json({ error: 'Failed to compute calendar range.' });
  }
});

async function startServer() {
  startPythonBackendIfNeeded();
  await waitForPythonBackend(4500);

  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get(/^(?!\/api\/|\/healthz|\/readyz|\/metrics).*/, (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  // Enterprise Zero-Crash Global Express Error Boundary
  app.use((err: unknown, _req: express.Request, res: express.Response, next: express.NextFunction) => {
    if (res.headersSent) {
      next(err);
      return;
    }
    const status =
      typeof err === 'object' && err !== null && 'status' in err && typeof (err as { status: unknown }).status === 'number'
        ? (err as { status: number }).status
        : 500;
    const message =
      status === 400
        ? 'Invalid request format. Please check your input and try again.'
        : 'Temporary service issue. Your dashboard data remains safe.';
    console.error('Express boundary caught error:', err);
    res.status(status).json({ error: message });
  });

  const httpServer = app.listen(PORT, '0.0.0.0', () => {
    console.log(`ClearSpend gateway listening on http://0.0.0.0:${PORT} (Python backend: ${PYTHON_BASE_URL})`);
  });

  const gracefulShutdown = (signal: string) => {
    console.log(`Received ${signal}; closing gateway and Python backend cleanly...`);
    if (pythonChild) {
      pythonChild.kill('SIGTERM');
    }
    httpServer.close(() => {
      void Promise.allSettled([
        kafkaStream.disconnect(),
        redisService.disconnect(),
      ]).finally(() => {
        process.exit(0);
      });
    });
    setTimeout(() => process.exit(0), 10000).unref();
  };

  process.on('SIGTERM', () => gracefulShutdown('SIGTERM'));
  process.on('SIGINT', () => gracefulShutdown('SIGINT'));
}

process.on('unhandledRejection', (reason) => {
  console.error('Unhandled async rejection caught safely:', reason);
});

process.on('uncaughtException', (err) => {
  console.error('Uncaught exception caught safely:', err);
});

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
