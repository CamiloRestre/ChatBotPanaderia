import fs from "node:fs/promises";
import path from "node:path";
import dotenv from "dotenv";

dotenv.config({ override: false });

const dataDirectory = process.env.ORDERS_DATA_DIR || path.join(process.cwd(), "data");
const subscriptionsFile = path.join(dataDirectory, "admin-push-subscriptions.json");
let writeQueue = Promise.resolve();

async function readSubscriptions() {
  try {
    const subscriptions = JSON.parse(await fs.readFile(subscriptionsFile, "utf8"));
    if (!Array.isArray(subscriptions)) {
      throw new Error("El archivo de suscripciones push debe contener una lista.");
    }
    return subscriptions;
  } catch (error) {
    if (error.code === "ENOENT") return [];
    throw error;
  }
}

export async function listPushSubscriptions() {
  return readSubscriptions();
}

export async function savePushSubscription(subscription) {
  const next = writeQueue.then(async () => {
    const subscriptions = await readSubscriptions();
    const endpoint = subscription?.endpoint;
    if (!endpoint) throw new Error("La suscripción push no contiene endpoint.");
    const index = subscriptions.findIndex((item) => item.endpoint === endpoint);
    if (index >= 0) subscriptions[index] = subscription;
    else subscriptions.push(subscription);
    await writeSubscriptions(subscriptions);
  });
  writeQueue = next.catch(() => {});
  return next;
}

export async function removePushSubscription(endpoint) {
  const next = writeQueue.then(async () => {
    const subscriptions = await readSubscriptions();
    const filtered = subscriptions.filter((item) => item.endpoint !== endpoint);
    if (filtered.length === subscriptions.length) return;
    await writeSubscriptions(filtered);
  });
  writeQueue = next.catch(() => {});
  return next;
}

async function writeSubscriptions(subscriptions) {
  await fs.mkdir(dataDirectory, { recursive: true });
  const temporaryFile = `${subscriptionsFile}.${process.pid}.tmp`;
  await fs.writeFile(temporaryFile, `${JSON.stringify(subscriptions, null, 2)}\n`, "utf8");
  await fs.rename(temporaryFile, subscriptionsFile);
}
