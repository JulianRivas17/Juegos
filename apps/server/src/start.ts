/** Entry point of `pnpm start`: production rules apply whatever the environment file says. */
process.env["NODE_ENV"] = "production";
await import("./main.js");
