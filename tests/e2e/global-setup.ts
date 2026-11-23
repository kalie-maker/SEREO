import { execSync } from "node:child_process";

export default function globalSetup() {
  // Recrea TABLEFLOW DEMO para partir de un estado conocido
  execSync("npx tsx scripts/seed-demo.ts", { stdio: "inherit" });
}
