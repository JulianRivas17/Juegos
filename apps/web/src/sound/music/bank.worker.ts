/**
 * Renders the instrument samples away from the page, so the main thread never stalls while the
 * music prepares. Each finished sample is sent back as a transferred buffer.
 */
import { bankJobs } from "./instruments.js";

for (const [key, make] of bankJobs()) {
  const data = make();
  postMessage({ key, data }, { transfer: [data.buffer] });
}
postMessage({ done: true });
