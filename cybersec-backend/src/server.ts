import "dotenv/config"; // first: the modules below read .env as soon as they load
import { app } from "./app.js";

const port = Number(process.env.PORT) || 3000;

app.listen(port, () => {
  console.log(`API running at http://localhost:${port}/api`);
});
