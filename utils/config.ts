import { config } from "dotenv";
config({ quiet: true });
export const port = Number(process.env.APP_PORT || 4100);
export const origin = "http://127.0.0.1:" + port;
export const dbPath = process.env.INSIGHT_DB || "artifacts/history.sqlite";
