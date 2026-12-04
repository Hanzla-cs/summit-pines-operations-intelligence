# Summit Pines · Holiday Operations Intelligence

Summit Pines is an academic call-center analytics dashboard. It helps users see when call volume rises, how abandonment varies across time, and where measured waits warrant a closer look.

## Project Attribution

Originally developed for the Fall 2026 IS 2010 Data Analytics Challenge at the University of Utah.

**Hanzla Ali — Project Creator, Developer & Maintainer**

Independently developed and maintained the Summit Pines Holiday Operations Intelligence application, including:

- Application architecture and full-stack development.
- Interactive dashboard and data visualization.
- Data processing, statistical analysis, and analytical verification.
- Demand analysis and staffing decision-support functionality.
- Competition presentation and demonstration.
- Automated testing, security auditing, and release preparation.
- Portfolio sanitization and deployment preparation.

The portfolio edition uses independently generated synthetic data, original graphics, and illustrative staffing scenarios. Restricted competition materials are excluded.

**Developer:** [Hanzla Ali](https://github.com/Hanzla-cs)

AI assistance supported implementation, verification, documentation, and release preparation.

## Explore the dashboard

[Open the live dashboard](https://summit-pines-operations-intelligenc.vercel.app)

1. Choose **Load Synthetic Demo** to generate a fictional October–December 2024 call dataset in the browser.
2. Use **Executive Overview** for the seasonal picture. In **Demand Analysis** and **Wait Time Analysis**, combine month, day type, and shift filters to examine demand, call reasons, and wait distributions.
3. Choose **Change Dataset / Import New File** to validate a CSV or XLSX file up to 80 MiB and 500,000 records. Review the column mappings and time units before activating the file. Use **Clear dataset** to start over.

### Try CSV import with the sample dataset

[Download the fictional sample CSV](https://summit-pines-operations-intelligenc.vercel.app/datasets/SYNTHETIC-DEMO-2024.csv). The application’s deterministic demo generator produces this file for demonstration and import testing.

1. Open the live dashboard. If a dataset is active, choose **Change Dataset / Import New File**.
2. Choose **Choose CSV or Excel** and select `SYNTHETIC-DEMO-2024.csv`.
3. Review the detected columns and choose **Validate & Run Analysis**.

Run `npm run data:sample` to regenerate the sample. `npm test` checks that the committed file matches the generator byte-for-byte.

| Fictional demo metric | Verified result |
| --- | ---: |
| Calls | 36,540 |
| Abandoned calls | 4,415 |
| Abandonment rate | 12.08% |
| Observed date-hour groups | 2,208 |
| October / November / December calls | 9,039 / 11,958 / 15,543 |

[Desktop overview](docs/screenshots/synthetic-overview-desktop.png) · [Mobile overview](docs/screenshots/synthetic-overview-mobile.png)

## Architecture and privacy

Next.js and React render the dashboard, with TypeScript for data contracts and Recharts for charting. A browser Web Worker generates or parses the input, checks mappings and duplicate identifiers, aggregates date-hour observations, and recalculates analytical results when filters change.

Uploads stay in browser memory and clear on reload or when the dataset is cleared. The application uses no upload API or database. AI Use Log entries persist in browser storage for the current site and device. The log supports JSON and HTML export, and exported files contain the entries you record.

## Methodology and limits

Abandonment is total abandoned calls divided by total received within the selection. Answered-call waits and waits before abandonment are measured separately. Missing measurements are excluded from wait statistics. The heatmap distinguishes unobserved hours, observed zeros, and hours outside a selected shift.

Months use `YYYY-MM`. The portfolio shift windows use source-local time. Day runs 08:00–16:00, Evening runs 16:00–00:00, and Midnight runs 00:00–08:00. Unmapped day types use weekdays and weekends. A mapped source can supply its own peak-day and holiday labels.

Staffing and cost pages use fictional headcounts, hours, and rates for one planning window. Those inputs are independent of the demo and any uploaded dataset. The example estimates labor cost only. Real staffing decisions, service levels, and savings require separate evidence.

## Run locally

Use Node.js 24.x and npm.

```sh
npm ci
npm run typecheck
npm test
npm run build
npm start
```

Open [localhost port 3000](http://127.0.0.1:3000). With Microsoft Edge installed and the production build running, use a second terminal to run `npm exec -- playwright test`.

## Verified checks

The public sample dataset release passed **53 distinct tests**. All **39 analytical and import tests** passed, and all **14 Playwright tests** passed locally and in production.

- The downloadable fictional CSV contains **36,540 unique call records** and matches the deterministic generator byte-for-byte.
- Signed-out desktop and emulated mobile browser tests verified downloading and reimporting the published CSV.
- Desktop browser tests reconciled **80 filter combinations and 13,440 heatmap cells** against the generated records.

### December 1, 2026 baseline

The December 1, 2026 production build passed TypeScript checks, **38 analytical and import tests**, and **12 Playwright tests**, with zero failures or skips in either suite. Desktop Edge reconciled **80 filter combinations and 13,440 heatmap cells** against the generated records. Desktop and mobile tests covered demo activation, import and replacement, validation, clearing, and browser-local AI Use Log export. The locked dependency audit reported zero vulnerabilities.
