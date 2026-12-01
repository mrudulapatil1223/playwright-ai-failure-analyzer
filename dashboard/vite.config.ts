import { defineConfig } from "vite";
import { origin } from "../utils/config";
export default defineConfig({ server: { proxy: { "/api": origin } } });
