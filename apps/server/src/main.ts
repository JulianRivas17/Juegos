import { buildServer } from "./app.js";
import { loadConfig } from "./config.js";
import { describeError } from "./domain/errors.js";

async function main(): Promise<void> {
  const config = loadConfig(process.env);
  const server = await buildServer({ config });
  let stopping = false;
  const stop = () => {
    if (stopping) return;
    stopping = true;
    server.close().then(
      () => process.exit(0),
      (error) => {
        server.app.log.error({ error: describeError(error) }, "Shutdown failed");
        process.exit(1);
      },
    );
  };
  process.on("SIGINT", stop);
  process.on("SIGTERM", stop);
  await server.listen();
}

main().catch((error: unknown) => {
  // Configuration messages name variables only, so they are safe to print.
  const safe =
    error instanceof Error && error.message.startsWith("Invalid configuration.")
      ? error.message
      : describeError(error);
  console.error("The server could not start.", safe);
  process.exit(1);
});
