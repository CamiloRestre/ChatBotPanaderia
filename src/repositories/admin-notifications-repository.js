import * as jsonRepository from "./admin-notifications-json.js";

const repository = process.env.DATA_BACKEND === "supabase"
  ? await import("./admin-notifications-supabase.js")
  : jsonRepository;

export const listPushSubscriptions = (...args) => repository.listPushSubscriptions(...args);
export const savePushSubscription = (...args) => repository.savePushSubscription(...args);
export const removePushSubscription = (...args) => repository.removePushSubscription(...args);
