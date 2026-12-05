import fs from "node:fs/promises";
import path from "node:path";
import dotenv from "dotenv";

dotenv.config({ override: false });

const dataDirectory = process.env.ORDERS_DATA_DIR || path.join(process.cwd(), "data");
const ordersFile = path.join(dataDirectory, "pedidos.json");
const proofsDirectory = path.join(dataDirectory, "comprobantes");
let writeQueue = Promise.resolve();

async function readOrders() {
  try {
    const content = await fs.readFile(ordersFile, "utf8");
    const orders = JSON.parse(content);
    if (!Array.isArray(orders)) {
      throw new Error("El archivo de pedidos debe contener una lista.");
    }
    return orders;
  } catch (error) {
    if (error.code === "ENOENT") return [];
    throw error;
  }
}

async function writeOrders(orders) {
  await fs.mkdir(dataDirectory, { recursive: true });
  const temporaryFile = `${ordersFile}.${process.pid}.tmp`;
  await fs.writeFile(temporaryFile, `${JSON.stringify(orders, null, 2)}\n`, "utf8");
  await fs.rename(temporaryFile, ordersFile);
}

export async function listOrders() {
  return readOrders();
}

export async function insertOrder(order) {
  const next = writeQueue.then(async () => {
    const orders = await readOrders();
    orders.push(order);
    await writeOrders(orders);
    return order;
  });
  writeQueue = next.catch(() => {});
  return next;
}

export async function getOrder(id) {
  const orders = await readOrders();
  return orders.find((order) => order.id === id) || null;
}

export async function updateOrder(id, update) {
  const next = writeQueue.then(async () => {
    const orders = await readOrders();
    const order = orders.find((item) => item.id === id);
    if (!order) return null;
    const result = await update(order);
    if (result?.write === false) return result.value;
    await writeOrders(orders);
    return result?.value ?? order;
  });
  writeQueue = next.catch(() => {});
  return next;
}

export async function saveProofFile(orderId, extension, content) {
  const safeExtension = [".jpg", ".jpeg", ".png", ".webp"].includes(extension)
    ? extension
    : ".bin";
  await fs.mkdir(proofsDirectory, { recursive: true });
  const filename = `${orderId}${safeExtension}`;
  await fs.writeFile(path.join(proofsDirectory, filename), content, { flag: "w" });
  return filename;
}

export async function deleteProofFile(filename) {
  if (!filename || path.basename(filename) !== filename) return;
  await fs.rm(path.join(proofsDirectory, filename), { force: true });
}

export async function readProofFile(filename) {
  if (!filename || path.basename(filename) !== filename) {
    throw new Error("Nombre de comprobante inválido.");
  }
  return fs.readFile(path.join(proofsDirectory, filename));
}
