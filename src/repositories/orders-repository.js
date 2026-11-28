import * as jsonRepository from "./orders-json.js";

const isSupabase = process.env.DATA_BACKEND === "supabase";
const repository = isSupabase
  ? await import("./orders-supabase.js")
  : jsonRepository;

export const listOrders = (...args) => repository.listOrders(...args);
export const insertOrder = (...args) => repository.insertOrder(...args);
export const getOrder = (...args) => repository.getOrder(...args);
export const updateOrder = (...args) => repository.updateOrder(...args);
export const saveProofFile = (...args) => repository.saveProofFile(...args);
export const deleteProofFile = (...args) => repository.deleteProofFile(...args);
export const readProofFile = (...args) => repository.readProofFile(...args);

export function activeOrdersRepository() {
  return isSupabase ? "supabase" : "json";
}
