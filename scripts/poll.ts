// scripts/poll.ts
import { runPoll } from "../lib/poller";

runPoll()
  .then((r) => { console.log(r); process.exit(0); })
  .catch((e) => { console.error(e); process.exit(1); });