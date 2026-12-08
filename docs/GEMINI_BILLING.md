# Gemini's real cost from Google's billing export

Google has no API for Gemini spend or for the Prepay balance. What it does have is the Cloud Billing export to
BigQuery: every billed hour lands in a table in the owner's own Google Cloud project. Once the owner connects it, the
admin AI credit card and the profit panel use Google's own figures for Gemini, the same way they already use
Anthropic's report for Claude (backend/src/services/geminiCost.ts, aiCredit.ts). Until then both pages keep the app's
own count and say so.

Every step below is the owner's. Nobody else enters keys, and no key or email ever goes into this repository.

## 1. Turn on the export (Google Cloud console)

1. Billing → the billing account that pays for the Gemini key → **Billing export** → **BigQuery export**.
2. Under **Detailed usage cost** press **Edit settings**.
3. Pick a project and create a dataset for it (for example `billing_export`). Choose the **US** or **EU**
   multi-region, the locations Google recommends for billing data.
4. Save. Google creates the table `gcp_billing_export_resource_v1_<billing account id>` within a few hours. The
   standard table (`gcp_billing_export_v1_…`) works too; the app prefers the detailed one when both exist.

The export starts from the day it is turned on. Earlier months stay on the app's count.

## 2. A read-only service account

In the same project: IAM & Admin → **Service accounts** → **Create service account**.

- Roles: **BigQuery Data Viewer** and **BigQuery Job User**. Nothing else.
- Keys → **Add key** → **JSON**. The file downloads once; keep it out of every folder synced to Git.

## 3. Give the Worker the two secrets

Cloudflare dashboard → Workers → `kraroktunngern` → Settings → **Variables and Secrets** → Add → type **Secret**
(not a build variable, and not a plain-text variable):

| Name | Value |
| --- | --- |
| `GCP_BILLING_SA_JSON` | the whole JSON key file, as it is (base64 of it works too) |
| `GCP_BILLING_DATASET` | `project-id.dataset`, for example `my-project.billing_export` |
| `GCP_BILLING_TABLE` | optional: the table name, only if the app should not look it up |

Or from a terminal on the owner's computer:

```bash
npx wrangler secret put GCP_BILLING_SA_JSON --name kraroktunngern < path/to/key.json
npx wrangler secret put GCP_BILLING_DATASET --name kraroktunngern
```

Each secret makes a new Worker version; no deploy is needed.

## How to tell it works

Admin → เงินและ AI → กำไรและต้นทุน AI, the AI credit card: the Google row says "ค่าใช้จ่ายจริงจาก Google ถึง …" instead of the BigQuery line.
The profit panel shows "ค่า Gemini จริงจาก Google ถึง …". If it says the figure could not be read, check that the
dataset name matches, that both roles are on the service account, and that the export table exists yet.

## What it reads, and what it costs

- Rows whose service is `Gemini API` (or the older `Generative Language API`), cost after credits, converted to US
  dollars with the export's own rate, summed per hour.
- Google's figures count up to where its rows end, less two hours for rows that land late. The app's own count fills
  the hours after, so the total is never missing a day.
- At most one query every 10 minutes, scanning a few megabytes: inside BigQuery's free monthly allowance (1 TB of
  queries, 10 GB of storage).
- The export lags a few hours to a day. Top-ups to the Prepay balance still need to be typed once on the credit card;
  no Google API reports them.
