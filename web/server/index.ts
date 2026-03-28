import { createServer } from "node:http";

import { createApp } from "./app.js";

const port = Number(process.env.PORT ?? 4174);
const server = createServer(createApp());

server.listen(port, () => {
  console.log(`Agent Forge API listening on http://localhost:${port}`);
});
