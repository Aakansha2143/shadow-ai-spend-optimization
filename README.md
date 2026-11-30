ClearSpend — AI Spend Governance & Optimization Platform

An AI-powered platform for monitoring, analyzing, forecasting, and optimizing enterprise AI and SaaS spending.

ClearSpend is designed to help organizations understand where their AI and cloud budgets are going, identify unapproved or underutilized tools, detect unusual spending patterns, manage budget risks, and make better cost-related decisions.

The platform brings financial visibility, AI usage monitoring, predictive analytics, risk assessment, and executive reporting into one workspace. Its focus is not only on displaying spending data, but also on helping teams identify what needs attention and what action can be taken.

> **Project status:** This repository contains an interactive application and prototype implementations of its analytics, forecasting, AI advisory, and infrastructure integrations. External services require configuration and valid credentials. Sample dashboard data and simulated activity should not be interpreted as verified live company data.

---

## 1. Problem Statement

As organizations adopt AI tools, APIs, cloud services, and SaaS subscriptions, spending becomes distributed across departments, teams, platforms, and individual accounts.

This creates several challenges:

- Limited visibility into total AI and SaaS expenditure.
- Unapproved AI tools and shadow AI usage.
- Duplicate subscriptions and unused paid seats.
- Unexpected API usage and cost spikes.
- Difficulty identifying which departments are driving spending.
- Limited ability to predict month-end expenditure.
- Budget overruns caused by unmanaged usage.
- Difficulty understanding the cost of individual AI workflows.
- Lack of a consolidated view for finance and technology leadership.

ClearSpend addresses these challenges through a centralized spend governance and decision-support experience.

## 2. Project Objectives

The main objectives are to:

1. Provide a consolidated view of enterprise AI and SaaS expenditure.
2. Separate approved spending from unapproved or shadow spending.
3. Identify unusual usage, cost spikes, and potential waste.
4. Analyze spending by department, application, and workflow.
5. Forecast future expenditure and budget utilization.
6. Highlight unused, duplicated, or underutilized subscriptions.
7. Evaluate potential security and data exposure risks.
8. Provide AI-assisted explanations and executive insights.
9. Simulate cost-saving actions before applying them.
10. Generate reports that support finance and management decisions.

## 3. Key Features

### A. Executive Spend Overview

The main overview gives users a consolidated picture of organizational spending.

It includes:

- Money spent so far.
- Expected monthly expenditure.
- Potential monthly savings.
- Unapproved applications.
- Items requiring attention.
- Paid-seat utilization.
- Daily spending compared with normal patterns.
- Department-level spending visibility.

The overview is designed to help users identify important issues quickly instead of navigating through multiple detailed reports.

### B. CFO Executive Dashboard

The CFO view focuses on financial decision-making and budget control.

It includes:

- Month-to-date expenditure.
- Projected month-end spending.
- Active approved spending.
- Prevented overspending indicators.
- Department spending and daily limit controls.
- Forecast summaries.
- Finance-focused AI assistance.
- Budget outlook and spending-driver insights.

This view is intended to help finance teams understand current spending and take action before budgets are exceeded.

### C. AI Spend Monitoring and Shadow AI Detection

The platform includes a dedicated view for identifying potentially unapproved AI applications and risky usage patterns.

It helps surface:

- Applications accessed through personal accounts.
- Unapproved browser extensions and AI tools.
- Shared API keys without individual user tracking.
- Tools interacting with sensitive company information.
- Potential private-data exposure.
- Unusual application activity.

Each exposure can be reviewed with its department, affected systems, access pattern, risk score, and suggested mitigation.

### D. Budget Forecasting and What-If Analysis

The budget analysis module helps users understand whether current spending patterns are likely to remain within budget.

It includes:

- Budget utilization indicators.
- Projected expenditure.
- Probability-style budget outlook.
- Spending sensitivity controls.
- Card-clearing delay scenarios.
- Unused-seat reduction scenarios.
- Recent spending sensitivity adjustments.
- Interactive what-if simulations.

Users can explore how different cost-control decisions may affect the projected budget.

### E. Predictive Analytics and Anomaly Detection

The application contains a predictive analytics suite for analyzing historical spending and estimating future expenditure.

The TypeScript predictive module includes:

- Holt-Winters time-series forecasting with weekly seasonality.
- A recurrent GRU-style sequence predictor with an MLP projection head.
- Ridge regression-based forecasting.
- An ensemble forecast.
- Forecast error indicators, including MAPE and RMSE.
- Department-level anomaly insights.
- MAD-based anomaly scoring.
- Isolation-style anomaly scores.
- Budget-overrun probability estimates.

These models are implemented in the application code. Their displayed outputs should be validated against representative historical data before being used for actual financial decisions.

### F. AI Usage Analytics and Event Monitoring

The Mixpanel-style analytics view provides visibility into AI activity and usage patterns.

It tracks or represents metrics such as:

- AI actions and event volume.
- Daily active staff.
- Hourly spending velocity.
- Unapproved AI activity.
- Department-wise usage.
- Tool-level activity.
- Event timestamps.
- Associated costs.
- Approved versus unapproved access.

The interface also includes streaming-style activity controls and browser-alert functionality. Actual event streaming depends on the configured data sources and backend services.

### G. Cost Per Result and Workflow Optimization

This module focuses on understanding the cost of completing individual business workflows.

It includes:

- Monthly automated AI spending.
- Estimated spending after selected optimizations.
- Cost per completed result.
- Workflow volume.
- Cost per workflow.
- Reasons for higher costs.
- Interactive savings simulations.

The goal is to help organizations select appropriate models and workflows based on cost and business requirements rather than using expensive AI models for every task.

### H. AI Spend Grouping

The backend includes a spend-grouping service that organizes financial ledger records into meaningful groups.

This can help users review related transactions and identify spending patterns that may need further investigation.

### I. Glass Box Studio

The Glass Box Studio brings forecasting, recommended actions, and architecture-related information into a dedicated workspace.

Its sections include:

- Forecasting.
- Recommended actions.
- Architecture.
- Team spending and pace checks.
- Savings recommendations.
- Privacy-first audit concepts.
- Accounting and forecast synchronization concepts.

The objective is to make analytical outputs easier to understand and connect them with potential actions.

### J. ERP Integration and Ledger Synchronization

The application includes ERP integration workflows and backend routes for managing ERP connection and synchronization.

The interface supports concepts such as:

- ERP connection status.
- Connection configuration.
- Ledger record synchronization.
- Approved and unapproved spend classification.
- Invoice and department information.
- Sync status and totals.
- ERP webhook and manual synchronization workflows.

The frontend includes an offline fallback state. A working connection to a real ERP provider requires a configured provider implementation, credentials, and integration testing.

### K. Executive Reports and Dashboard Export

The application includes report-generation and export functionality.

Related capabilities include:

- Executive report generation.
- Dashboard HTML export.
- CFO dashboard export.
- Glass Box prototype export.
- Report snapshot creation and retrieval.
- Standalone dashboard snapshots.

These features are intended to make analytical results easier to share with finance teams and leadership.

### L. Calendar and Spend Events

The backend also contains calendar-related functionality for retrieving event details, adding events, deleting events, and viewing events within a date range.

This supports the representation of important spending and business events alongside the financial dashboard.

---

## 4. Technology Stack

| Layer | Technologies |
|---|---|
| Frontend | React 19, TypeScript |
| Build tool | Vite |
| Styling | Tailwind CSS |
| UI and icons | Lucide React, Motion |
| Backend | Node.js, Express, TypeScript |
| Python services | Python |
| Predictive analytics | Custom TypeScript models, NumPy, scikit-learn, PyTorch |
| Generative AI | Google GenAI SDK |
| Event streaming | Apache Kafka, KafkaJS |
| Caching | Redis, ioredis |
| Cloud integration | AWS S3, CloudWatch, boto3 |
| Reporting | HTML dashboard and report generation |
| Container orchestration | Docker Compose configuration, Kubernetes manifests |

---

## 5. System Architecture

ClearSpend is organized into a frontend application, a Node.js server, Python backend services, analytics modules, and optional infrastructure integrations.

### Frontend Layer

The React and TypeScript application provides the interactive user interface.

It is responsible for:

- Dashboard navigation.
- Spend visualization.
- Department filtering.
- Forecast and budget views.
- Interactive controls.
- Risk and anomaly presentation.
- Report export.
- ERP integration workflows.

### Node.js Backend

The Express server acts as the main application server.

It provides:

- Frontend serving and Vite integration.
- API endpoints.
- Python backend startup and proxy functionality.
- Health and readiness endpoints.
- Spend-group and executive-analysis endpoints.
- ERP-related endpoints.
- Report generation and snapshot handling.
- Calendar event operations.
- Dashboard HTML export.

### Python Backend

The Python backend contains supporting services for:

- Machine-learning operations.
- Time-series and deep-learning modules.
- GenAI advisory functionality.
- ERP ledger services.
- Redis integration.
- Kafka integration.
- AWS-related services.

### Analytics and Intelligence Layer

The analytics layer combines:

- Spending calculations.
- Forecasting.
- Risk scoring.
- Anomaly detection.
- Spend grouping.
- Executive insight generation.
- Workflow cost analysis.

### Infrastructure Layer

Optional infrastructure components are included for:

- Kafka-based event streaming.
- Redis caching and state storage.
- AWS S3 report archival.
- AWS CloudWatch telemetry.
- Docker Compose orchestration.
- Kubernetes deployment configuration.

These infrastructure components require appropriate environment configuration and operational validation.

---

## 6. Repository Structure

```text
ClearSpend/
│
├── src/
│   ├── components/
│   │   ├── OverviewTab.tsx
│   │   ├── CfoExecutiveTab.tsx
│   │   ├── GlassBoxStudioTab.tsx
│   │   ├── BudgetOddsTab.tsx
│   │   ├── BotCreepTab.tsx
│   │   ├── CostPerResultTab.tsx
│   │   ├── MixpanelTab.tsx
│   │   ├── ForecastChart.tsx
│   │   ├── DepartmentMatrixChart.tsx
│   │   ├── ErpIntegrationModal.tsx
│   │   └── ExportReportModal.tsx
│   │
│   ├── data/
│   │   ├── spendEngine.ts
│   │   └── domainPresets.ts
│   │
│   ├── ml/
│   │   └── predictiveModels.ts
│   │
│   ├── types/
│   │   └── governance.ts
│   │
│   ├── utils/
│   │   ├── riskScoringEngine.ts
│   │   ├── cfoSnapshotMapper.ts
│   │   ├── captureLiveHtml.ts
│   │   ├── exportCfoDashboardHtml.ts
│   │   └── exportGlassBoxPrototypeHtml.ts
│   │
│   ├── App.tsx
│   ├── main.tsx
│   └── index.css
│
├── server/
│   ├── infra/
│   │   ├── awsConnector.ts
│   │   ├── kafkaStream.ts
│   │   └── redisClient.ts
│   │
│   ├── scale/
│   │   └── enterpriseScaleEngine.ts
│   │
│   ├── services/
│   │   ├── genaiAdvisor.ts
│   │   ├── liveModelTrainer.ts
│   │   └── mlGroupingEngine.ts
│   │
│   └── templates/
│       └── ReactExecutiveBrief.ts
│
├── backend_py/
│   ├── ml/
│   │   ├── deep_learning.py
│   │   └── timeseries_ml.py
│   │
│   ├── infra/
│   │   ├── aws_client.py
│   │   ├── kafka_bus.py
│   │   └── redis_store.py
│   │
│   ├── services/
│   │   ├── genai_advisor.py
│   │   └── erp_ledger.py
│   │
│   ├── config.py
│   ├── server.py
│   └── requirements.txt
│
├── public/
│   ├── assets/
│   └── ai-spend-mixpanel-report.html
│
├── scripts/
│   ├── capture_snapshot.py
│   └── deploy-prod.sh
│
├── k8s/
│   └── deployment.yaml
│
├── docker-compose.yml
├── server.ts
├── package.json
├── tsconfig.json
└── .env.example
```

---

## 7. API Overview

The Express application defines the following API routes.

| Method | Endpoint | Purpose |
|---|---|---|
| GET | `/healthz` | Health check |
| GET | `/readyz` | Readiness check |
| GET | `/metrics` | Application metrics |
| GET | `/api/standalone-bundle` | Standalone application bundle |
| GET | `/api/infra/status` | Infrastructure status |
| GET | `/api/ml/status` | ML service status |
| POST | `/api/ml/train` | ML training operation |
| POST | `/api/genai/analyze` | Executive AI analysis |
| POST | `/api/ml/forecast` | Forecast operation |
| GET | `/api/spend-groups` | Spend grouping results |
| GET | `/api/executive-brief` | Executive brief |
| GET | `/api/erp/status` | ERP connection status |
| POST | `/api/erp/connect` | ERP connection workflow |
| POST | `/api/erp/disconnect` | ERP disconnection workflow |
| POST | `/api/erp/webhook` | ERP webhook ingestion |
| POST | `/api/erp/sync` | ERP synchronization |
| POST | `/api/enterprise/ingest` | Enterprise event ingestion |
| POST | `/api/report-snapshots` | Create report snapshot |
| POST | `/api/download-report` | Generate or download report |
| GET | `/api/download-report` | Retrieve report |
| GET | `/api/download-source-zip` | Download source bundle |
| GET | `/report.html` | Report view |
| GET | `/glass-box-prototype.html` | Glass Box prototype |
| GET | `/cfo-executive-dashboard.html` | CFO dashboard |
| GET | `/api/calendar/details` | Calendar event details |
| POST | `/api/calendar/events` | Create calendar event |
| DELETE | `/api/calendar/events/:id` | Delete calendar event |
| GET | `/api/calendar/range` | Calendar events by date range |

**Note:** These routes are defined in the application. The availability and behavior of individual integrations depend on backend configuration and the relevant service implementation.

---

## 8. Industry and Domain Support

The domain preset configuration includes examples for:

- Technology and SaaS.
- Healthcare and clinics.
- Banking and finance.
- Retail and e-commerce.
- Legal and advisory.

The presets provide domain-oriented applications, department baselines, and spending scenarios to demonstrate how AI governance can be applied across different industries.

---

## 9. Local Installation and Setup

### Prerequisites

- Node.js with npm.
- Python 3.11 or later for Python backend services.
- Git.
- Optional: Docker and Docker Compose.
- Optional: Google Gemini API key, Kafka, Redis, and AWS credentials.

### Step 1: Clone the Repository

```bash
git clone https://github.com/Aakansha2143/shadow-ai-spend-optimization.git
cd shadow-ai-spend-optimization
```

### Step 2: Install Node Dependencies

```bash
npm install
```

### Step 3: Configure Environment Variables

Copy the example environment file.

Windows PowerShell:

```powershell
Copy-Item .env.example .env
```

Linux/macOS:

```bash
cp .env.example .env
```

Update the required values in `.env`.

### Step 4: Install Python Dependencies

```bash
python -m venv .venv
```

Activate the environment.

Windows PowerShell:

```powershell
.venv\Scripts\Activate.ps1
```

Linux/macOS:

```bash
source .venv/bin/activate
```

Install dependencies:

```bash
pip install -r backend_py/requirements.txt
```

### Step 5: Start the Application

```bash
npm run dev
```

Open the local URL printed by the development server. The default application port is configured as `3000`.

The Node.js server includes logic for starting or connecting to the Python backend. If the Python service does not start automatically, check the terminal output and the backend configuration.

---

## 10. Environment Configuration

The `.env.example` file documents the supported configuration variables.

| Variable | Purpose |
|---|---|
| `PORT` | Node.js application port |
| `PYTHON_BACKEND_PORT` | Python backend port |
| `PYTHON_BACKEND_URL` | Python backend URL |
| `APP_URL` | Application base URL |
| `TRUST_PROXY` | Proxy trust setting |
| `RATE_LIMIT_MAX_PER_MIN` | Request rate limit setting |
| `GEMINI_API_KEY` | GenAI API authentication |
| `GEMINI_MODEL` | Configured Gemini model |
| `REDIS_URL` | Redis connection |
| `KAFKA_BROKERS` | Kafka broker address |
| `KAFKA_CLIENT_ID` | Kafka client identifier |
| `KAFKA_GROUP_ID` | Kafka consumer group |
| `KAFKA_SSL` | Kafka SSL setting |
| `KAFKA_SASL_USERNAME` | Kafka SASL username |
| `KAFKA_SASL_PASSWORD` | Kafka SASL password |
| `AWS_REGION` | AWS region |
| `AWS_S3_REPORT_BUCKET` | S3 report bucket |
| `AWS_CLOUDWATCH_LOG_GROUP` | CloudWatch log group |
| `AWS_ACCESS_KEY_ID` | AWS access key |
| `AWS_SECRET_ACCESS_KEY` | AWS secret key |

Do not commit real API keys, passwords, access tokens, or secret credentials to GitHub.

---

## 11. Deployment and Infrastructure

The repository includes infrastructure configuration for containerized and Kubernetes-based deployments.

### Docker Compose

The `docker-compose.yml` file defines services for:

- Main application.
- Python backend.
- Redis.
- Kafka.

It provides a starting point for running the application and supporting services together.

### Kubernetes

The `k8s/deployment.yaml` file contains Kubernetes resources for the application and Python backend, including configuration, services, gateway, autoscaling, and availability-related resources.

### Deployment Script

The repository includes:

```bash
scripts/deploy-prod.sh
```

The script provides Docker Compose and Kubernetes deployment paths.

**Deployment note:** Validate the container build files, image names, secrets, resource settings, and service health checks in your target environment before deployment. The provided Compose configuration references a Docker build context, so ensure the required Dockerfile and build assets are present.

---

## 12. Separate CEO Executive Dashboard

The repository can also include the standalone HTML dashboard:

`ceo_executive_spend_dashboard.html`

This is a companion executive-facing dashboard prototype focused on cloud and AI expenditure.

It demonstrates:

- Executive cloud and AI spend visibility.
- AWS and Azure cost breakdowns.
- Department budget monitoring.
- ML-based watch indicators.
- Finance AI question-and-answer interface.
- Future budget prediction.
- API key and token monitoring concepts.
- Simulated runaway API key scenarios.
- Spending cap and budget approval interactions.
- Executive dashboard download functionality.

The HTML dashboard is a standalone prototype and should be distinguished from the React application and backend services. Its displayed metrics and simulated interactions are illustrative unless connected to verified live data sources.

---

## 13. Security and Responsible Usage

The platform is designed around enterprise spend governance and risk visibility.

Important implementation considerations include:

- Keep API credentials on the server side.
- Use environment variables for secrets.
- Restrict access to sensitive financial and usage data.
- Validate incoming ERP and event payloads.
- Secure Kafka and Redis connections.
- Apply appropriate AWS IAM permissions.
- Review data-retention and logging policies.
- Validate risk alerts before taking enforcement action.
- Avoid using illustrative data for actual financial decisions.

A production deployment should also undergo security testing, access-control validation, integration testing, and monitoring review.

---

## 14. Current Scope and Limitations

This repository contains a substantial interactive prototype and supporting backend implementation. However, not every integration should be assumed to be connected to a real enterprise environment.

In particular:

- Sample spending and department data are used in the application.
- Some activity and streaming behavior is simulated for demonstration.
- Actual ERP connectivity requires provider-specific configuration and validation.
- GenAI analysis requires a valid API key and supported model configuration.
- Kafka, Redis, and AWS services require accessible infrastructure and credentials.
- Forecast accuracy depends on the quality and volume of historical data.
- Model outputs should be evaluated before being used for business decisions.
- Deployment files require environment-specific validation.

---

## 15. Future Enhancements

Potential next steps include:

1. Integrate real billing and cloud cost APIs.
2. Connect enterprise identity providers and SSO.
3. Add automated discovery of AI tools and SaaS applications.
4. Improve real-time usage ingestion and event processing.
5. Connect ERP systems with production-ready provider adapters.
6. Add role-based access control for finance, IT, and leadership.
7. Improve model evaluation using historical spend data.
8. Add explainability for anomaly and risk scores.
9. Introduce automated budget alerts and approval workflows.
10. Expand reporting, audit trails, and compliance capabilities.
11. Add integration tests and end-to-end deployment validation.
12. Build a verified live-data pipeline for the executive dashboard.

---

## 16. Project Value

ClearSpend brings together financial analytics, AI governance, predictive modeling, and executive decision support.

It aims to move beyond traditional spend dashboards by helping organizations answer practical questions:

- Where is our AI and cloud budget going?
- Which teams or tools are driving the increase?
- Are employees using unapproved AI applications?
- Are we paying for unused or duplicate subscriptions?
- Which workflows are costing more than expected?
- Are we likely to exceed our budget?
- What actions could reduce spending without affecting productivity?

**The central idea is simple: make spending visible, identify what needs attention, and help teams take informed action.**

---

## License

Add the appropriate license before distributing or reusing this project publicly.
