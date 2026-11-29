import "dotenv/config";

import { ensureResendAutomationInfrastructure } from "../lib/email/resend-automation";

async function main() {
  const overwrite = process.argv.includes("--overwrite-templates");
  const result = await ensureResendAutomationInfrastructure({ overwriteTemplates: overwrite });
  console.log(JSON.stringify(result, null, 2));

  const failed = [...result.events, ...result.templates, ...result.automations].filter(
    (entry) => entry.status === "failed",
  );
  if (failed.length) process.exitCode = 1;
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : String(error));
  process.exit(1);
});
