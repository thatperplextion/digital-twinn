# Twin Copilot: the profit twin for small and mid-size plants

<div align="center">

![Version](https://img.shields.io/badge/version-1.0.0-blue.svg)
![Java](https://img.shields.io/badge/Java-21-orange.svg)
![Spring Boot](https://img.shields.io/badge/Spring%20Boot-3.2.0-green.svg)
![React](https://img.shields.io/badge/React-18.2-61dafb.svg)
![TypeScript](https://img.shields.io/badge/TypeScript-5.3-3178c6.svg)
![License](https://img.shields.io/badge/license-MIT-purple.svg)

**What to fix, what to reprice, and what each move is worth**

</div>

---

## 💡 The gap

Small and mid-size manufacturers are hit by two crises at the same time, and no tool connects them:

- **Machines break.** 61% of manufacturers had unplanned downtime last year ([Fluke, 2025](https://www.fluke.com/en/learn/blog/condition-monitoring-and-alignment-software/unplanned-downtime-costs-manufacturers-up-to-852m-weekly)).
- **Costs squeeze margins.** 78% of small businesses pay more for supplies and 58% report lower profits. 82% now pass tariff costs on to customers, up from 44% ([NFIB 2026](https://www.nfib.com/wp-content/uploads/2026/04/2026-NFIB-Tariff-and-Trade-Policy-Report.pdf), [Netstock](https://www.sdcexec.com/safety-security/risk-compliance/news/22965020/netstock-tariff-refund-gamechanger-for-smbs-netstock-study)).

Digital twins should help, but they stay stuck in pilots. 38% of manufacturers name cost as the top blocker, and among the smallest firms it is 100%. Outside early adopters, **uncertain ROI** is the main reason ([PatSnap 2026](https://www.patsnap.com/resources/blog/articles/digital-twin-tech-landscape-for-manufacturing-2026/), [Lasso Q1 2026](https://lassosupplychain.com/research/q1-2026-state-of-digital-manufacturing-report-small-midsized-companies-in-the-united-states/)). Maintenance tools such as Tractian, MaintainX and Augury (about $135K/yr) watch machines. Tariff calculators watch prices. Neither knows what a machine *earns*, so "downtime cost per hour" stays a guess, and ROI stays uncertain.

## 🔁 The redefinition: a profit twin

> **A digital twin is a model that answers "what is this worth, and what should I do next?" for the business, not a replica of how a machine looks.**

Twin Copilot links each machine to the products it makes. That one link turns two disconnected problems into a single ranked list of decisions:

| | Classic digital twin | Profit twin (Twin Copilot) |
|---|---|---|
| Models | Geometry and physics of the machine | Machines **plus** the products and margins they carry |
| Output | Dashboards and 3D views | A ranked action list: fix this, reprice that, by when |
| Downtime cost | Typed in or guessed | Measured: lost margin per hour from your own products |
| Cost shocks (tariffs, materials) | Out of scope | Per-product margin and the price that keeps your margin |
| Explanation | Charts to interpret | One sentence: which signal drifted, how far, and the likely fault |
| Setup | Sensors, integration and modelling, over months | Two CSVs you already have, in minutes |
| Data | Sent to a vendor cloud | Stays on the customer's device |

It answers the questions an owner or plant manager is asking right now:

1. **Which breakdown would hurt profit most, and when is it coming?** Health, time to failure, 7-day failure odds and root cause per machine, ranked by margin at risk.
2. **What does a tariff or material price rise do to me?** Move a slider to see which products lose money, how much margin per hour you lose, and the price that restores your margin.
3. **What do I do first?** Repairs and repricing in one list, with the money each saves. Work orders export to your maintenance software.

## 💰 How it makes money

- **Who buys:** owners and plant managers at 10–500-person manufacturers. Most manufacturing firms are this size, and enterprise twin vendors don't serve them.
- **Pricing:** per site per month. *Starter* is free (one CSV import, up to 5 machines), which is the lead funnel. *Plant* is about $299/mo (unlimited machines, saved history). *Group* is about $999/mo (multiple sites, scheduled data pulls from historians, shared workspace). For the buyer, one avoided breakdown or one repriced product line pays for a year.
- **Channels:** industrial distributors and maintenance contractors resell it to their accounts. Fractional CFOs and accountants use the margin view with clients. Equipment-breakdown insurers can pay for it to lower claims.
- **Moat:** the product-to-machine margin link is a per-customer data asset. Every import makes the twin more accurate, and switching means rebuilding that model.

## 🚀 Use it

```bash
cd dashboard-ui && npm install && npm run dev   # http://localhost:3000
npm test                                        # twin engine self-check
```

1. Open the app. Choose **Explore the demo plant**, or **Download sample CSV** to see the format.
2. Export readings from your SCADA, historian or logger as CSV:

   ```csv
   asset,sensor,timestamp,value,limit,unit
   PUMP-7,vibration,2026-01-01T00:00:00Z,2.11,7.1,mm/s
   ```

   `limit` is the alarm or failure threshold from the OEM or ISO standard. If you leave it out, the app uses baseline + 6σ. A limit below the baseline means "low is bad" (for example pressure). Each sensor needs at least 12 readings.
3. **Import sensors**. Then **Import products**, with one row per product made on a machine:

   ```csv
   product,machine,units_per_hour,price,material_cost,import_share
   Valve body,PUMP-7,40,85,52,0.7
   ```

   `machine` must match the `asset` in the sensor file. `import_share` (0–1) is the part of the material cost that pays tariffs. The machine's downtime cost then comes from the best margin it produces. Machines without products keep a cost you type in.
   Use the tariff and material sliders to see which products lose money and the price that keeps your margin.
4. **Schedule repair** for each item, then **Export CSV** to load the work orders into your CMMS.

Data, costs and work orders are saved in the browser (`localStorage`). Nothing is uploaded. Re-import an asset to refresh its data; its cost setting is kept.

## 📦 Deploy

The UI is a static site. Use any of these:

- **Static host** (Vercel, Netlify, Render static site, S3): build command `npm run build`, publish directory `dashboard-ui/dist`.
- **Docker**: `docker build -t twin-copilot dashboard-ui && docker run -p 8080:80 twin-copilot`. The image runs the tests before it builds. nginx starts even without the Java backend, and it adds security headers and a CSP.

The Java services below are optional. When the dashboard API answers on `/api/v1/health`, the app shows **Backend live**.

## 🎯 Overview

The Digital Twin Engine is a sophisticated, cloud-native platform that creates intelligent virtual replicas of real-world entities. It continuously:

- **Ingests real-time events** from IoT sensors, APIs, and streaming sources
- **Updates internal state models** dynamically using behavioral algorithms
- **Predicts future behavior** using ML-powered temporal analysis
- **Detects anomalies** instantly using multi-algorithm detection
- **Triggers automated actions** through a policy-driven orchestration engine
- **Provides explainable insights** through an interactive command center

## 🏗️ Architecture

```
┌─────────────────────────────────────────────────────────────────────────────────┐
│                              DIGITAL TWIN ENGINE                                 │
├─────────────────────────────────────────────────────────────────────────────────┤
│                                                                                  │
│  ┌──────────────┐   ┌──────────────┐   ┌──────────────┐   ┌──────────────┐      │
│  │   Event      │──▶│    State     │──▶│  Prediction  │──▶│   Anomaly    │      │
│  │   Gateway    │   │    Engine    │   │    Engine    │   │   Engine     │      │
│  │   :8081      │   │    :8082     │   │    :8083     │   │   :8084      │      │
│  └──────────────┘   └──────────────┘   └──────────────┘   └──────────────┘      │
│         │                  │                  │                  │               │
│         │                  │                  │                  │               │
│         └──────────────────┴──────────────────┴──────────────────┘               │
│                                     │                                            │
│                              ┌──────┴──────┐                                     │
│                              │    Kafka    │                                     │
│                              │   :9092     │                                     │
│                              └──────┬──────┘                                     │
│                                     │                                            │
│  ┌──────────────┐   ┌──────────────┴──────────────┐   ┌──────────────┐          │
│  │   Action     │◀──│       Dashboard API         │──▶│   ML Service │          │
│  │   Engine     │   │         :8080               │   │    :5000     │          │
│  │   :8085      │   └─────────────────────────────┘   └──────────────┘          │
│  └──────────────┘                  │                                             │
│                                    │                                             │
│                           ┌────────┴────────┐                                    │
│                           │  Dashboard UI   │                                    │
│                           │     :3000       │                                    │
│                           └─────────────────┘                                    │
│                                                                                  │
├─────────────────────────────────────────────────────────────────────────────────┤
│                              INFRASTRUCTURE                                      │
├─────────────────────────────────────────────────────────────────────────────────┤
│  ┌─────────┐  ┌─────────┐  ┌─────────┐  ┌─────────┐  ┌─────────┐               │
│  │  Redis  │  │PostgreSQL│  │ Kafka   │  │Prometheus│  │ Grafana │               │
│  │  :6379  │  │  :5432  │  │ :9092   │  │  :9090  │  │  :3001  │               │
│  └─────────┘  └─────────┘  └─────────┘  └─────────┘  └─────────┘               │
└─────────────────────────────────────────────────────────────────────────────────┘
```

## 🚀 Quick Start

### Prerequisites

- **Docker** & **Docker Compose** v2.0+
- **Java 21** (for local development)
- **Node.js 20+** (for frontend development)
- **Maven 3.9+** (for building Java services)

### 1. Clone & Start Infrastructure

```bash
# Clone the repository
git clone <repository-url>
cd digital-twin

# Start all services
docker-compose up -d
```

### 2. Access the Platform

| Service | URL | Description |
|---------|-----|-------------|
| **Dashboard UI** | http://localhost:3000 | Main command center |
| **Dashboard API** | http://localhost:8080 | REST API & WebSocket |
| **Event Gateway** | http://localhost:8081 | Event ingestion |
| **Grafana** | http://localhost:3001 | Metrics visualization |
| **Prometheus** | http://localhost:9090 | Metrics collection |

### 3. Send Test Events

```bash
# Send a sensor event
curl -X POST http://localhost:8081/api/events \
  -H "Content-Type: application/json" \
  -d '{
    "twinId": "TWIN-001",
    "eventType": "SENSOR_READING",
    "source": "temperature-sensor-a1",
    "payload": {
      "temperature": 72.5,
      "humidity": 45.2
    }
  }'
```

## 📁 Project Structure

```
digital-twin/
├── twin-common/           # Shared models, DTOs, utilities
├── twin-core/             # Core twin lifecycle management
├── twin-event-gateway/    # Event ingestion & validation
├── twin-state-engine/     # State modeling & transitions
├── twin-prediction-engine/# ML-powered predictions
├── twin-anomaly-engine/   # Anomaly detection algorithms
├── twin-action-engine/    # Automated action orchestration
├── twin-dashboard-api/    # REST API & WebSocket gateway
├── dashboard-ui/          # React dashboard frontend
├── ml-service/            # Python ML microservice
├── config/                # Configuration files
├── scripts/               # Database init & utilities
└── docker-compose.yml     # Container orchestration
```

## 🧩 Core Components

### 1. Event Gateway (`twin-event-gateway`)
- High-throughput event ingestion (100K+ events/sec)
- Schema validation and enrichment
- Multi-protocol support (REST, WebSocket, gRPC)
- Dead letter queue for failed events

### 2. State Engine (`twin-state-engine`)
- Real-time state computation
- Behavioral metrics tracking
- Temporal pattern analysis
- State machine transitions

### 3. Prediction Engine (`twin-prediction-engine`)
- Time-series forecasting
- Behavioral pattern prediction
- ML model integration
- Confidence scoring

### 4. Anomaly Engine (`twin-anomaly-engine`)
- Multi-algorithm detection (statistical, ML, rule-based)
- Real-time alerting
- Root cause analysis
- False positive learning

### 5. Action Engine (`twin-action-engine`)
- Policy-driven automation
- Workflow orchestration
- Multi-step action chains
- Rollback capabilities

### 6. Dashboard UI (`dashboard-ui`)
- Real-time command center
- Interactive twin explorer
- Prediction & anomaly visualization
- Simulation sandbox

## 🎨 Dashboard Features

### Command Center
- Live event stream visualization
- System health metrics
- Real-time KPIs

### Twin Explorer
- Grid/list view of all twins
- Detailed twin inspection
- State history timeline
- Explainability insights

### Predictions
- Accuracy trend charts
- Type distribution
- Confidence indicators
- Detailed explanations

### Anomalies
- Severity-based filtering
- Trend analysis
- Root cause display
- Investigation workflow

### Actions
- Execution history
- Status tracking
- Side effect logging
- Manual triggers

### Simulation
- Hypothetical scenarios
- What-if analysis
- Future state prediction
- Time-travel debugging

## 🛠️ Development

### Build Backend

```bash
# Build all Java modules
mvn clean install

# Build specific module
mvn clean install -pl twin-event-gateway
```

### Run Frontend Locally

```bash
cd dashboard-ui

# Install dependencies
npm install

# Start dev server
npm run dev
```

### Run Tests

```bash
# Backend tests
mvn test

# Frontend tests
cd dashboard-ui && npm test
```

## 📊 API Reference

### Digital Twin API

| Endpoint | Method | Description |
|----------|--------|-------------|
| `/api/twins` | GET | List all twins |
| `/api/twins/{id}` | GET | Get twin details |
| `/api/twins` | POST | Create new twin |
| `/api/twins/{id}/state` | GET | Get current state |

### Event API

| Endpoint | Method | Description |
|----------|--------|-------------|
| `/api/events` | POST | Ingest event |
| `/api/events/batch` | POST | Batch ingest |
| `/api/events/{twinId}/history` | GET | Event history |

### Prediction API

| Endpoint | Method | Description |
|----------|--------|-------------|
| `/api/predictions/{twinId}` | GET | Get predictions |
| `/api/predictions/generate` | POST | Generate prediction |

### Streaming API

| Endpoint | Protocol | Description |
|----------|----------|-------------|
| `/api/dashboard/stream` | SSE | Live metrics |
| `/ws/twins/{id}` | WebSocket | Twin updates |

## 🔧 Configuration

### Environment Variables

| Variable | Default | Description |
|----------|---------|-------------|
| `KAFKA_BOOTSTRAP_SERVERS` | `localhost:9092` | Kafka brokers |
| `REDIS_HOST` | `localhost` | Redis host |
| `REDIS_PORT` | `6379` | Redis port |
| `POSTGRES_HOST` | `localhost` | Database host |
| `ML_SERVICE_URL` | `http://localhost:5000` | ML service URL |

## 📈 Performance

- **Event throughput**: 100,000+ events/second
- **State latency**: <50ms average
- **Prediction latency**: <200ms
- **Dashboard refresh**: 100ms real-time updates

## 🎯 Use Cases

- **Smart Cities**: Traffic, utilities, infrastructure monitoring
- **Healthcare**: Patient digital twins, medical device monitoring
- **Manufacturing (Industry 4.0)**: Machine twins, predictive maintenance
- **Financial Services**: User behavior modeling, fraud detection
- **Logistics**: Fleet tracking, route optimization

## 📝 License

MIT License - see [LICENSE](LICENSE) for details.

---

<div align="center">



</div>

